import { describe, expect, it, vi } from "vitest";

import { resetEnvCacheForTests } from "@/lib/server/env";
import { getGatewayAdapter, resetGatewayAdapterForTests } from "@/lib/server/gateway";
import { AUDIENCE_SERVICES } from "@/lib/shared/services";

describe("real Gateway adapter", () => {
  it("performs exactly one outbound request with the GateLM feature and cache bypass contract", async () => {
    process.env.AUDIENCE_RUNTIME_MODE = "real";
    process.env.GATELM_GATEWAY_BASE_URL = "https://gateway.example.test";
    process.env.GATELM_GATEWAY_API_KEY = "gateway-key-test-placeholder";
    process.env.REDIS_URL = "redis://redis.example.test:6379";
    resetEnvCacheForTests();
    resetGatewayAdapterForTests();

    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: "실제 Gateway 응답" } }],
          gate_lm: { requestId: "request-test-1" }
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const result = await getGatewayAdapter().execute(
      AUDIENCE_SERVICES[0],
      AUDIENCE_SERVICES[0].fixtures[0]!,
      "d824d188-07f3-498b-8f43-974b49f94cc4",
      false
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://gateway.example.test/v1/chat/completions");
    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer gateway-key-test-placeholder");
    expect(headers["X-GateLM-Feature-Id"]).toBe("customer-reply");
    expect(headers).not.toHaveProperty("X-GateLM-App-Token");
    const body = JSON.parse(String(init?.body)) as {
      gate_lm: { cache: { mode: string } };
      messages: Array<{ content: string }>;
      metadata: { workFixtureId: string; workId: string };
    };
    expect(body.gate_lm.cache.mode).toBe("bypass");
    expect(body.messages[1]?.content).toBe(AUDIENCE_SERVICES[0].fixtures[0]!.prompt);
    expect(body.metadata).toEqual({
      workFixtureId: "customer-reply-01",
      workId: "CUSTOMER_REPLY_001"
    });
    expect(result).toMatchObject({ status: 200, outcome: "success", content: "실제 Gateway 응답" });
  });

  it("turns a real Gateway 429 into the fixed organization policy message", async () => {
    process.env.AUDIENCE_RUNTIME_MODE = "real";
    process.env.GATELM_GATEWAY_BASE_URL = "https://gateway.example.test";
    process.env.GATELM_GATEWAY_API_KEY = "gateway-key-test-placeholder";
    process.env.REDIS_URL = "redis://redis.example.test:6379";
    resetEnvCacheForTests();
    resetGatewayAdapterForTests();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: { request_id: "request-test-429" } }), { status: 429 })
    );

    const result = await getGatewayAdapter().execute(
      AUDIENCE_SERVICES[1],
      AUDIENCE_SERVICES[1].fixtures[0]!,
      "client",
      false
    );
    expect(result.status).toBe(429);
    expect(result.outcome).toBe("limited");
    expect(result.content).toContain("조직의 AI 사용량 정책");
  });
});
