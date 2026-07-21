import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/audience/requests/route";
import { AUDIENCE_COOKIE_NAME } from "@/lib/server/audience-cookie";
import {
  setGatewayAdapterForTests,
  type GatewayAdapter
} from "@/lib/server/interactive-gateway";
import { getAudienceStore } from "@/lib/server/store";
import type { GateLMTrace, ServiceId } from "@/lib/shared/types";

const clientId = "957b1580-351a-4adf-8753-eb4e154191ef";
const clientRequestId = "35b1ef79-2d57-491a-aa93-f8d706a0319e";
const defaultPrompt = "배송이 늦어진 고객에게 사과와 현재 상태를 안내해줘.";

const successTrace: GateLMTrace = {
  cacheStatus: "miss",
  maskingAction: "none",
  category: "general",
  difficulty: "simple",
  modelRef: "low-cost",
  routingReason: "category_difficulty_matrix",
  providerCalled: true,
  estimatedCostUsd: "0.00042"
};

describe("audience request route", () => {
  it("maps one user action to one Gateway call and replays an idempotency key", async () => {
    const execute = vi.fn<GatewayAdapter["execute"]>().mockResolvedValue({
      status: 200,
      outcome: "success",
      content: "Gateway success",
      gatewayRequestId: "request-1",
      latencyMs: 12,
      ttftMs: 7,
      trace: successTrace
    });
    setGatewayAdapterForTests({ execute });
    const store = getAudienceStore();
    const session = await store.createSession();
    await store.updateSession(session.id, { access: "OPEN" });

    const first = await POST(requestFor(session.code, clientRequestId));
    const second = await POST(requestFor(session.code, clientRequestId));
    const secondBody = (await second.json()) as { replayed: boolean };
    const stats = await store.getStats(session.id);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(secondBody.replayed).toBe(true);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute).toHaveBeenCalledWith(
      expect.objectContaining({ id: "customer-reply" }),
      expect.objectContaining({ id: "customer-reply-01", workId: "CUSTOMER_REPLY_001" }),
      defaultPrompt,
      {
        dashboardId: "사원01",
        transportId: clientId
      },
      false
    );
    expect(stats.totals).toMatchObject({
      total: 1,
      success: 1,
      limited: 0,
      cacheMiss: 1,
      providerCalled: 1
    });
  });

  it("propagates a Gateway 429 and counts it only as a policy limit", async () => {
    setGatewayAdapterForTests({
      execute: vi.fn().mockResolvedValue({
        status: 429,
        outcome: "limited",
        content: "policy",
        gatewayRequestId: "request-429",
        latencyMs: 8,
        ttftMs: null,
        trace: {
          ...successTrace,
          cacheStatus: "bypass",
          providerCalled: false,
          estimatedCostUsd: "0"
        }
      })
    });
    const store = getAudienceStore();
    const session = await store.createSession();
    await store.updateSession(session.id, { access: "OPEN", rateLimitActive: true });

    const response = await POST(requestFor(session.code, clientRequestId));
    const stats = await store.getStats(session.id);
    expect(response.status).toBe(429);
    expect(stats.totals).toMatchObject({
      total: 1,
      success: 0,
      limited: 1,
      cacheBypass: 1,
      providerCalled: 0
    });
  });

  it.each([
    ["customer-reply", "customer-reply-01"]
  ] as const)(
    "streams Gateway deltas for %s and records the final result once",
    async (serviceId, fixtureId) => {
    const execute = vi.fn<GatewayAdapter["execute"]>();
    let streamedServiceId: ServiceId | null = null;
    const stream: NonNullable<GatewayAdapter["stream"]> = async function* (service) {
      streamedServiceId = service.id;
      yield { type: "delta", content: "GateLM " };
      yield { type: "delta", content: "stream" };
      yield {
        type: "complete",
        execution: {
          status: 200,
          outcome: "success",
          content: "GateLM stream",
          gatewayRequestId: "request-stream-1",
          latencyMs: 18,
          ttftMs: 6,
          trace: successTrace
        }
      };
    };
    setGatewayAdapterForTests({ execute, stream });
    const store = getAudienceStore();
    const session = await store.createSession();
    await store.updateSession(session.id, { access: "OPEN" });

    const response = await POST(
      requestFor(
        session.code,
        clientRequestId,
        fixtureId,
        true,
        serviceId
      )
    );
    const body = await response.text();
    const stats = await store.getStats(session.id);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain(
      "text/event-stream"
    );
    expect(streamedServiceId).toBe(serviceId);
    expect(body).toContain('event: delta\ndata: {"content":"GateLM "}');
    expect(body).toContain('event: delta\ndata: {"content":"stream"}');
    expect(body).toContain("event: complete");
    expect(body).toContain('"gatewayRequestId":"request-stream-1"');
    expect(execute).not.toHaveBeenCalled();
    expect(stats.totals).toMatchObject({
      total: 1,
      success: 1,
      cacheMiss: 1,
      providerCalled: 1
    });
  });

  it("rejects removed audience tool service IDs", async () => {
    const execute = vi.fn<GatewayAdapter["execute"]>();
    setGatewayAdapterForTests({ execute });
    const session = await getAudienceStore().createSession();
    await getAudienceStore().updateSession(session.id, { access: "OPEN" });

    const response = await POST(
      requestFor(
        session.code,
        clientRequestId,
        "meeting-summary-01",
        false,
        "meeting-summary"
      )
    );

    expect(response.status).toBe(400);
    expect(execute).not.toHaveBeenCalled();
  });

  it("does not call Gateway when the session is closed", async () => {
    const execute = vi.fn<GatewayAdapter["execute"]>();
    setGatewayAdapterForTests({ execute });
    const session = await getAudienceStore().createSession();
    const response = await POST(requestFor(session.code, clientRequestId));
    expect(response.status).toBe(423);
    expect(execute).not.toHaveBeenCalled();
  });

  it("rejects a fixture that is not allowlisted for the selected service", async () => {
    const execute = vi.fn<GatewayAdapter["execute"]>();
    setGatewayAdapterForTests({ execute });
    const session = await getAudienceStore().createSession();
    await getAudienceStore().updateSession(session.id, { access: "OPEN" });

    const response = await POST(
      requestFor(session.code, clientRequestId, "email-translation-01")
    );

    expect(response.status).toBe(400);
    expect(execute).not.toHaveBeenCalled();
  });
});

function requestFor(
  sessionCode: string,
  requestId: string,
  fixtureId = "customer-reply-01",
  stream = false,
  serviceId: ServiceId = "customer-reply"
) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Cookie: `${AUDIENCE_COOKIE_NAME}=${clientId}`,
    Origin: "http://localhost:3100"
  };
  if (stream) headers.Accept = "text/event-stream";

  return new NextRequest("http://localhost:3100/api/audience/requests", {
    method: "POST",
    headers,
    body: JSON.stringify({
      clientRequestId: requestId,
      fixtureId,
      prompt: defaultPrompt,
      sessionCode,
      serviceId
    })
  });
}
