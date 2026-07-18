import { beforeEach, describe, expect, it, vi } from "vitest";

import { resetEnvCacheForTests } from "@/lib/server/env";
import {
  getGatewayAdapter,
  resetGatewayAdapterForTests
} from "@/lib/server/interactive-gateway";
import { AUDIENCE_SERVICES } from "@/lib/shared/services";

const customerService = AUDIENCE_SERVICES.find(
  (service) => service.id === "customer-reply"
)!;
const customerFixture = customerService.fixtures[0]!;

beforeEach(() => {
  resetGatewayAdapterForTests();
});

describe("interactive fixture Gateway", () => {
  it("returns a miss and then a hit for the same free-form prompt", async () => {
    const gateway = getGatewayAdapter();
    const prompt = "배송이 늦어진 고객에게 현재 상태를 안내해줘.";

    const first = await gateway.execute(
      customerService,
      customerFixture,
      prompt,
      "audience-client",
      false
    );
    const second = await gateway.execute(
      customerService,
      customerFixture,
      prompt,
      "audience-client",
      false
    );

    expect(first).toMatchObject({
      status: 200,
      outcome: "success",
      trace: { cacheStatus: "miss", providerCalled: true }
    });
    expect(second).toMatchObject({
      status: 200,
      outcome: "success",
      content: first.content,
      trace: {
        cacheStatus: "hit",
        providerCalled: false,
        estimatedCostUsd: "0"
      }
    });
    expect(second.latencyMs).toBeLessThan(first.latencyMs);
  });

  it("blocks the synthetic security example before a Provider call", async () => {
    const result = await getGatewayAdapter().execute(
      customerService,
      customerFixture,
      "가상 주민등록번호 900101-1234567을 외부 AI로 보내줘.",
      "audience-client",
      false
    );

    expect(result).toMatchObject({
      status: 403,
      outcome: "blocked",
      trace: {
        cacheStatus: "bypass",
        maskingAction: "blocked",
        providerCalled: false
      }
    });
  });

  it("applies the presenter Rate Limit before cache lookup", async () => {
    const result = await getGatewayAdapter().execute(
      customerService,
      customerFixture,
      "환불 절차를 안내해줘.",
      "audience-client",
      true
    );

    expect(result).toMatchObject({
      status: 429,
      outcome: "limited",
      trace: { cacheStatus: "bypass", providerCalled: false }
    });
  });
});
describe("interactive real Gateway contract", () => {
  it("uses the public GateLM server path and leaves runtime policy authoritative", async () => {
    setRealEnvironment();
    process.env.GATELM_GATEWAY_APP_TOKEN = "legacy-app-token-test-value";
    resetEnvCacheForTests();
    resetGatewayAdapterForTests();

    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: "GateLM Gateway response" } }],
          gate_lm: {
            requestId: "request_gateway_result",
            cacheStatus: "miss",
            maskingAction: "redacted",
            category: "general",
            difficulty: "simple",
            modelRef: "model-ref-economy",
            routingReason: "category_difficulty_matrix",
            providerCalled: true,
            estimatedCostUsd: "0.00042"
          }
        }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            "X-GateLM-Request-Id": "request_gateway_result"
          }
        }
      )
    );

    const result = await getGatewayAdapter().execute(
      customerService,
      customerFixture,
      "Summarize this request in two sentences.",
      "audience-client-001",
      false
    );

    expect(result).toMatchObject({
      status: 200,
      outcome: "success",
      content: "GateLM Gateway response",
      gatewayRequestId: "request_gateway_result",
      trace: {
        cacheStatus: "miss",
        maskingAction: "redacted",
        category: "general",
        difficulty: "simple",
        modelRef: "model-ref-economy",
        providerCalled: true,
        estimatedCostUsd: "0.00042"
      }
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [target, init] = fetchMock.mock.calls[0]!;
    expect(String(target)).toBe("https://gateway.example.test/v1/chat/completions");
    const headers = new Headers(init?.headers);
    expect(headers.get("authorization")).toBe(
      "Bearer gateway-key-test-placeholder"
    );
    expect(headers.get("x-gatelm-app-token")).toBe(
      "legacy-app-token-test-value"
    );
    expect(headers.get("x-gatelm-end-user-id")).toBe(
      "audience-client-001"
    );
    expect(headers.get("x-gatelm-feature-id")).toBe("customer-reply");
    expect(headers.get("x-gatelm-request-id")).toMatch(
      /^request_audience_[0-9a-f]{32}$/
    );

    const requestBody = JSON.parse(String(init?.body)) as Record<
      string,
      unknown
    >;
    expect(requestBody).toMatchObject({
      model: "auto",
      stream: false,
      metadata: {
        endUserId: "audience-client-001",
        audienceFixtureId: customerFixture.id,
        audienceExperience: customerService.id
      }
    });
    expect(requestBody).not.toHaveProperty("gate_lm");
    expect(JSON.stringify(result)).not.toContain(
      "gateway-key-test-placeholder"
    );
    expect(JSON.stringify(result)).not.toContain(
      "legacy-app-token-test-value"
    );
  });

  it("does not mislabel an authorization 403 as a safety block", async () => {
    setRealEnvironment();
    resetEnvCacheForTests();
    resetGatewayAdapterForTests();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: "scope_mismatch",
            request_id: "request_auth_failed"
          }
        }),
        {
          status: 403,
          headers: { "X-GateLM-Masking-Action": "none" }
        }
      )
    );

    const result = await getGatewayAdapter().execute(
      customerService,
      customerFixture,
      "Safe request",
      "audience-client-002",
      false
    );

    expect(result).toMatchObject({
      status: 403,
      outcome: "failed",
      content: null,
      gatewayRequestId: "request_auth_failed",
      trace: { maskingAction: "none" }
    });
  });
});

function setRealEnvironment() {
  process.env.AUDIENCE_RUNTIME_MODE = "real";
  process.env.APP_ORIGIN = "http://localhost:3100";
  process.env.GATELM_GATEWAY_BASE_URL = "https://gateway.example.test";
  process.env.GATELM_GATEWAY_API_KEY = "gateway-key-test-placeholder";
  process.env.GATELM_GATEWAY_MODEL = "auto";
  process.env.PRESENTER_SECRET =
    "unit-test-presenter-secret-at-least-32-characters";
  process.env.REDIS_BACKEND = "tcp";
  process.env.REDIS_URL = "redis://127.0.0.1:6381";
}
