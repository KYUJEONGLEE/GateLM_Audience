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
const chartService = AUDIENCE_SERVICES.find(
  (service) => service.id === "meeting-summary"
)!;
const chartFixture = chartService.fixtures[0]!;
const scheduleService = AUDIENCE_SERVICES.find(
  (service) => service.id === "email-translation"
)!;
const scheduleFixture = scheduleService.fixtures[0]!;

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
    expect(first.ttftMs).toBe(first.latencyMs);
    expect(second.ttftMs).toBe(0);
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
      {
        dashboardId: "사원01",
        transportId: "audience-client-001"
      },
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
        endUserId: "사원01",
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

  it("uses the chart and schedule Project keys for their own requests", async () => {
    setRealEnvironment();
    resetEnvCacheForTests();
    resetGatewayAdapterForTests();

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            choices: [{ message: { content: "Project response" } }],
            gate_lm: {
              requestId: "request_project_result",
              cacheStatus: "miss",
              maskingAction: "none",
              providerCalled: true
            }
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
    );

    const gateway = getGatewayAdapter();
    await gateway.execute(
      chartService,
      chartFixture,
      "Analyze six months of customer acquisition.",
      "audience-chart",
      false
    );
    await gateway.execute(
      scheduleService,
      scheduleFixture,
      "Draft a client-facing schedule update.",
      "audience-schedule",
      false
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(
      new Headers(fetchMock.mock.calls[0]![1]?.headers).get("authorization")
    ).toBe("Bearer chart-key-test-placeholder");
    expect(
      new Headers(fetchMock.mock.calls[1]![1]?.headers).get("authorization")
    ).toBe("Bearer schedule-key-test-placeholder");
    expect(
      new Headers(fetchMock.mock.calls[0]![1]?.headers).get(
        "x-gatelm-feature-id"
      )
    ).toBe("meeting-summary");
    expect(
      new Headers(fetchMock.mock.calls[1]![1]?.headers).get(
        "x-gatelm-feature-id"
      )
    ).toBe("email-translation");
  });

  it("relays actual Gateway SSE deltas and completes with the routed model", async () => {
    setRealEnvironment();
    resetEnvCacheForTests();
    resetGatewayAdapterForTests();
    const modelRef = "a5e3cd54-bc8b-4f60-9464-738f80b17da3:gpt-5";
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        [
          `data: ${JSON.stringify({
            object: "chat.completion.chunk",
            model: modelRef,
            choices: [{ delta: { role: "assistant" } }]
          })}\n\n`,
          `data: ${JSON.stringify({
            object: "chat.completion.chunk",
            model: modelRef,
            choices: [{ delta: { content: "안녕" } }]
          })}\n\n`,
          `data: ${JSON.stringify({
            object: "chat.completion.chunk",
            model: modelRef,
            choices: [{ delta: { content: "하세요" } }]
          })}\n\n`,
          "data: [DONE]\n\n"
        ].join(""),
        {
          status: 200,
          headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
            "X-GateLM-Request-Id": "request_gateway_stream",
            "X-GateLM-Cache-Status": "miss",
            "X-GateLM-Masking-Action": "none",
            "X-GateLM-Estimated-Cost-Usd": "0.00042"
          }
        }
      )
    );

    const gateway = getGatewayAdapter();
    const stream = gateway.stream!(
      customerService,
      customerFixture,
      "인사말을 작성해줘.",
      {
        dashboardId: "사원02",
        transportId: "audience-client-stream"
      },
      false
    );
    const iterator = stream[Symbol.asyncIterator]();
    const firstEvent = await iterator.next();
    const events = firstEvent.done ? [] : [firstEvent.value];
    await new Promise((resolve) => setTimeout(resolve, 25));
    for (;;) {
      const event = await iterator.next();
      if (event.done) break;
      events.push(event.value);
    }

    expect(events.filter((event) => event.type === "delta")).toEqual([
      { type: "delta", content: "안녕" },
      { type: "delta", content: "하세요" }
    ]);
    expect(events.at(-1)).toMatchObject({
      type: "complete",
      execution: {
        status: 200,
        outcome: "success",
        content: "안녕하세요",
        gatewayRequestId: "request_gateway_stream",
        latencyMs: expect.any(Number),
        ttftMs: expect.any(Number),
        trace: {
          cacheStatus: "miss",
          maskingAction: "none",
          modelRef,
          providerCalled: true
        }
      }
    });

    const completeEvent = events.at(-1);
    if (!completeEvent || completeEvent.type !== "complete") {
      throw new Error("Expected a completed Gateway stream");
    }
    expect(completeEvent.execution.ttftMs).not.toBeNull();
    expect(completeEvent.execution.latencyMs).toBeGreaterThan(
      completeEvent.execution.ttftMs ?? Number.POSITIVE_INFINITY
    );

    const [, init] = fetchMock.mock.calls[0]!;
    const requestBody = JSON.parse(String(init?.body)) as Record<
      string,
      unknown
    >;
    const headers = new Headers(init?.headers);
    expect(headers.get("x-gatelm-end-user-id")).toBe(
      "audience-client-stream"
    );
    expect(requestBody).toMatchObject({
      stream: true,
      metadata: { endUserId: "사원02" }
    });
  });

  it("reports a cached stream with the dashboard TTFT convention", async () => {
    setRealEnvironment();
    resetEnvCacheForTests();
    resetGatewayAdapterForTests();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        [
          `data: ${JSON.stringify({
            object: "chat.completion.chunk",
            model: "gpt-5",
            choices: [{ delta: { content: "cached answer" } }]
          })}\n\n`,
          "data: [DONE]\n\n"
        ].join(""),
        {
          status: 200,
          headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
            "X-GateLM-Cache-Status": "hit"
          }
        }
      )
    );

    const events = [];
    for await (const event of getGatewayAdapter().stream!(
      customerService,
      customerFixture,
      "Repeat this request.",
      "audience-client-cache-hit",
      false
    )) {
      events.push(event);
    }

    expect(events.at(-1)).toMatchObject({
      type: "complete",
      execution: {
        outcome: "success",
        content: "cached answer",
        ttftMs: 0,
        trace: { cacheStatus: "hit", providerCalled: false }
      }
    });
  });

  it("treats a max-token finish as a completed partial answer", async () => {
    setRealEnvironment();
    resetEnvCacheForTests();
    resetGatewayAdapterForTests();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        [
          `data: ${JSON.stringify({
            object: "chat.completion.chunk",
            model: "gpt-5",
            choices: [
              {
                delta: { content: "Allowed token range response" },
                finish_reason: null
              }
            ]
          })}\n\n`,
          `data: ${JSON.stringify({
            object: "chat.completion.chunk",
            model: "gpt-5",
            choices: [{ delta: {}, finish_reason: "length" }]
          })}\n\n`
        ].join(""),
        {
          status: 200,
          headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
            "X-GateLM-Request-Id": "request_gateway_max_tokens",
            "X-GateLM-Cache-Status": "miss"
          }
        }
      )
    );

    const events = [];
    for await (const event of getGatewayAdapter().stream!(
      customerService,
      customerFixture,
      "Write a long answer.",
      "audience-client-max-tokens",
      false
    )) {
      events.push(event);
    }

    expect(events.at(-1)).toMatchObject({
      type: "complete",
      execution: {
        status: 200,
        outcome: "success",
        content: "Allowed token range response",
        gatewayRequestId: "request_gateway_max_tokens"
      }
    });
  });

  it("keeps streamed content when the upstream stream is interrupted", async () => {
    setRealEnvironment();
    resetEnvCacheForTests();
    resetGatewayAdapterForTests();
    const encoder = new TextEncoder();
    let sentDelta = false;
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            if (!sentDelta) {
              sentDelta = true;
              controller.enqueue(
                encoder.encode(
                  `data: ${JSON.stringify({
                    object: "chat.completion.chunk",
                    choices: [
                      { delta: { content: "Answer generated before interruption" } }
                    ]
                  })}\n\n`
                )
              );
              return;
            }
            controller.error(new Error("upstream stream interrupted"));
          }
        }),
        {
          status: 200,
          headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
            "X-GateLM-Request-Id": "request_gateway_interrupted"
          }
        }
      )
    );

    const events = [];
    for await (const event of getGatewayAdapter().stream!(
      customerService,
      customerFixture,
      "Write a long answer.",
      "audience-client-interrupted",
      false
    )) {
      events.push(event);
    }

    expect(events).toContainEqual({
      type: "delta",
      content: "Answer generated before interruption"
    });
    expect(events.at(-1)).toMatchObject({
      type: "complete",
      execution: {
        outcome: "failed",
        content: "Answer generated before interruption"
      }
    });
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
  process.env.GATELM_CHART_GATEWAY_API_KEY = "chart-key-test-placeholder";
  process.env.GATELM_SCHEDULE_GATEWAY_API_KEY =
    "schedule-key-test-placeholder";
  process.env.GATELM_GATEWAY_MODEL = "auto";
  process.env.PRESENTER_SECRET =
    "unit-test-presenter-secret-at-least-32-characters";
  process.env.REDIS_BACKEND = "tcp";
  process.env.REDIS_URL = "redis://127.0.0.1:6381";
}
