import { describe, expect, it, vi } from "vitest";

import { resetEnvCacheForTests } from "@/lib/server/env";
import { getPolicyAdapter, resetPolicyAdapterForTests } from "@/lib/server/policy";

const routingPolicy = {
  mode: "auto",
  routes: {
    general: {
      simple: { modelRefs: ["mock:mock-fast"] },
      complex: { modelRefs: ["mock:mock-quality"] }
    },
    code: {
      simple: { modelRefs: ["mock:mock-fast"] },
      complex: { modelRefs: ["mock:mock-quality"] }
    },
    translation: {
      simple: { modelRefs: ["mock:mock-fast"] },
      complex: { modelRefs: ["mock:mock-quality"] }
    },
    summarization: {
      simple: { modelRefs: ["mock:mock-fast"] },
      complex: { modelRefs: ["mock:mock-quality"] }
    },
    reasoning: {
      simple: { modelRefs: ["mock:mock-fast"] },
      complex: { modelRefs: ["mock:mock-quality"] }
    }
  }
} as const;

const activeConfig = {
  schemaVersion: "gatelm.active-runtime-config.v2",
  rateLimit: {
    enabled: false,
    limit: 100,
    algorithm: "fixed_window",
    scope: "application",
    windowSeconds: 60
  },
  budgetPolicy: {
    enabled: true,
    enforcementMode: "warn",
    warningThresholdPercent: 80
  },
  cachePolicy: { enabled: true, ttlSeconds: 300, type: "exact" },
  promptCapturePolicy: { enabled: false, mode: "disabled", maxChars: 1000 },
  responseCapturePolicy: { enabled: false, mode: "disabled", maxChars: 1000 },
  routingPolicy: {
    ...routingPolicy,
    schemaVersion: "gatelm.routing-policy.v2",
    bootstrapState: "mock_bootstrap",
    routingPolicyHash: `sha256:${"a".repeat(64)}`
  },
  safetyPolicy: {
    mode: "enforce",
    detectors: [{ type: "api_key", enabled: true, action: "block", placeholder: "[BLOCKED]" }]
  },
  models: [
    {
      provider: "mock",
      model: "mock-fast",
      displayName: "Mock Fast",
      status: "active",
      contextWindowTokens: 4096,
      supportsStreaming: false,
      supportsJsonMode: false
    }
  ],
  pricingRules: [
    {
      provider: "mock",
      model: "mock-fast",
      pricingVersion: "test-v1",
      promptTokenMicroUsd: 1,
      completionTokenMicroUsd: 2
    }
  ]
} as const;

describe("Control Plane policy adapter", () => {
  it("preserves the active policy and changes only rate limit plus exact cache", async () => {
    process.env.AUDIENCE_RUNTIME_MODE = "real";
    process.env.GATELM_GATEWAY_BASE_URL = "https://gateway.example.test";
    process.env.GATELM_GATEWAY_API_KEY = "gateway-key-test-placeholder";
    process.env.REDIS_URL = "redis://redis.example.test:6379";
    process.env.GATELM_CONTROL_PLANE_BASE_URL = "https://control.example.test";
    process.env.GATELM_CONTROL_PLANE_SESSION_TOKEN = "admin-session-test-placeholder-long";
    process.env.GATELM_APPLICATION_ID = "12272f8a-1202-42b9-9df4-51355f38444e";
    process.env.GATELM_RATE_LIMIT_PER_MINUTE = "20";
    resetEnvCacheForTests();
    resetPolicyAdapterForTests();

    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(activeConfig))
      .mockResolvedValueOnce(jsonResponse({ configVersion: "draft" }))
      .mockResolvedValueOnce(
        jsonResponse({
          ...activeConfig,
          rateLimit: { enabled: true, limit: 20 },
          cachePolicy: { enabled: false, ttlSeconds: 300 }
        })
      );

    const result = await getPolicyAdapter().setState(true);

    expect(result).toEqual({ ok: true, active: true, code: "ok" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const draftInit = fetchMock.mock.calls[1][1];
    const draft = JSON.parse(String(draftInit?.body)) as Record<string, unknown> & {
      rateLimit: { enabled: boolean; limit: number };
      cachePolicy: { enabled: boolean; ttlSeconds: number };
      routingPolicy: typeof activeConfig.routingPolicy;
      models: typeof activeConfig.models;
    };
    expect(draft.rateLimit).toEqual({ enabled: true, limit: 20 });
    expect(draft.cachePolicy).toEqual({ enabled: false, ttlSeconds: 300 });
    expect(draft.routingPolicy).toEqual(routingPolicy);
    expect(draft.models).toEqual(activeConfig.models);
    const headers = draftInit?.headers as Record<string, string>;
    expect(headers.Cookie).toMatch(/^gatelm_session=/);
  });
});

function jsonResponse(value: unknown) {
  return new Response(JSON.stringify(value), {
    status: 200,
    headers: { "Content-Type": "application/json" }
  });
}
