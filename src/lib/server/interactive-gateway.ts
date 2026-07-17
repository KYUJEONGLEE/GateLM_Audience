import "server-only";

import { randomUUID } from "node:crypto";

import { getServerEnv } from "@/lib/server/env";
import { getAudienceExperience } from "@/lib/shared/experiences";
import type {
  AudienceFixture,
  AudienceService
} from "@/lib/shared/services";
import type { GateLMTrace } from "@/lib/shared/types";

const POLICY_LIMIT_MESSAGE =
  "조직의 AI 사용량 정책에 따라 새로운 AI 서비스 요청을 처리할 수 없습니다";
const SECURITY_BLOCK_MESSAGE =
  "가상의 민감정보가 탐지되어 외부 AI로 전달하기 전에 요청을 차단했습니다.";
const FIXTURE_SUCCESS_MESSAGE = "요청이 정상적으로 처리되었습니다.";
const MAX_GATEWAY_RESPONSE_BYTES = 256 * 1024;

export type GatewayExecution = {
  status: number;
  outcome: "success" | "limited" | "blocked" | "failed";
  content: string | null;
  gatewayRequestId: string | null;
  latencyMs: number;
  trace: GateLMTrace;
};

export interface GatewayAdapter {
  execute(
    service: AudienceService,
    fixture: AudienceFixture,
    prompt: string,
    endUserId: string,
    fixtureRateLimitActive: boolean
  ): Promise<GatewayExecution>;
}

class FixtureGatewayAdapter implements GatewayAdapter {
  private readonly cache = new Map<string, string>();

  async execute(
    service: AudienceService,
    _fixture: AudienceFixture,
    prompt: string,
    _endUserId: string,
    fixtureRateLimitActive: boolean
  ): Promise<GatewayExecution> {
    const startedAt = performance.now();
    const routing = inferFixtureRouting(service.id, prompt);

    if (fixtureRateLimitActive) {
      await delay(90);
      return {
        status: 429,
        outcome: "limited",
        content: POLICY_LIMIT_MESSAGE,
        gatewayRequestId: `fixture-${randomUUID()}`,
        latencyMs: elapsed(startedAt),
        trace: fixtureTrace(routing, "bypass", "none", false, "0")
      };
    }

    if (containsSyntheticSensitiveData(prompt)) {
      await delay(140);
      return {
        status: 403,
        outcome: "blocked",
        content: SECURITY_BLOCK_MESSAGE,
        gatewayRequestId: `fixture-${randomUUID()}`,
        latencyMs: elapsed(startedAt),
        trace: fixtureTrace(routing, "bypass", "blocked", false, "0")
      };
    }

    const cacheKey = `${service.id}:${normalizePrompt(prompt)}`;
    const cached = this.cache.get(cacheKey);
    if (cached) {
      await delay(45);
      return {
        status: 200,
        outcome: "success",
        content: cached,
        gatewayRequestId: `fixture-${randomUUID()}`,
        latencyMs: elapsed(startedAt),
        trace: fixtureTrace(routing, "hit", "none", false, "0")
      };
    }

    await delay(520);
    const content = FIXTURE_SUCCESS_MESSAGE;
    this.cache.set(cacheKey, content);

    return {
      status: 200,
      outcome: "success",
      content,
      gatewayRequestId: `fixture-${randomUUID()}`,
      latencyMs: elapsed(startedAt),
      trace: fixtureTrace(routing, "miss", "none", true, "0.00042")
    };
  }
}

class RealGatewayAdapter implements GatewayAdapter {
  async execute(
    service: AudienceService,
    fixture: AudienceFixture,
    prompt: string,
    endUserId: string
  ): Promise<GatewayExecution> {
    const env = getServerEnv();
    const endpoint = new URL(
      "/v1/chat/completions",
      ensureTrailingSlash(env.GATELM_GATEWAY_BASE_URL!)
    );
    const startedAt = performance.now();
    const experience = getAudienceExperience(service.id);

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(20_000),
        headers: {
          Authorization: `Bearer ${env.GATELM_GATEWAY_API_KEY!}`,
          "Content-Type": "application/json",
          "X-GateLM-End-User-Id": endUserId,
          "X-GateLM-Feature-Id": service.id
        },
        body: JSON.stringify({
          model: env.GATELM_GATEWAY_MODEL,
          messages: [
            {
              role: "system",
              content:
                experience?.systemPrompt ??
                "Follow the user's request safely and return a concise Korean answer."
            },
            { role: "user", content: prompt }
          ],
          temperature: 0.2,
          max_tokens: 420,
          stream: false,
          metadata: {
            endUserId,
            audienceFixtureId: fixture.id,
            audienceExperience: service.id
          }
        })
      });
      const payload = await readBoundedJson(response);
      const trace = readGateLMTrace(payload, response.headers);
      const gatewayRequestId = readGatewayRequestId(payload, response.headers);

      if (response.status === 200) {
        const content = readAssistantContent(payload);
        if (!content) {
          return failedExecution(response.status, gatewayRequestId, startedAt, trace);
        }
        return {
          status: 200,
          outcome: "success",
          content,
          gatewayRequestId,
          latencyMs: elapsed(startedAt),
          trace
        };
      }

      if (response.status === 429) {
        return {
          status: 429,
          outcome: "limited",
          content: POLICY_LIMIT_MESSAGE,
          gatewayRequestId,
          latencyMs: elapsed(startedAt),
          trace
        };
      }

      if (response.status === 403 || trace.maskingAction === "blocked") {
        return {
          status: 403,
          outcome: "blocked",
          content: SECURITY_BLOCK_MESSAGE,
          gatewayRequestId,
          latencyMs: elapsed(startedAt),
          trace: { ...trace, maskingAction: "blocked", providerCalled: false }
        };
      }

      return failedExecution(response.status, gatewayRequestId, startedAt, trace);
    } catch {
      return failedExecution(0, null, startedAt, unknownTrace());
    }
  }
}

let adapter: GatewayAdapter | undefined;

export function getGatewayAdapter(): GatewayAdapter {
  adapter ??=
    getServerEnv().AUDIENCE_RUNTIME_MODE === "real"
      ? new RealGatewayAdapter()
      : new FixtureGatewayAdapter();
  return adapter;
}

export function resetGatewayAdapterForTests() {
  adapter = undefined;
}

export function setGatewayAdapterForTests(value: GatewayAdapter) {
  adapter = value;
}

async function readBoundedJson(response: Response): Promise<unknown> {
  const declaredLength = Number(response.headers.get("content-length") ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_GATEWAY_RESPONSE_BYTES) {
    throw new Error("Gateway response exceeded limit.");
  }

  const text = await response.text();
  if (Buffer.byteLength(text, "utf8") > MAX_GATEWAY_RESPONSE_BYTES) {
    throw new Error("Gateway response exceeded limit.");
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function readAssistantContent(payload: unknown): string | null {
  if (!isRecord(payload) || !Array.isArray(payload.choices)) return null;
  const first = payload.choices[0];
  if (!isRecord(first) || !isRecord(first.message) || typeof first.message.content !== "string") {
    return null;
  }
  const content = first.message.content.trim();
  return content ? content.slice(0, 6000) : null;
}

function readGatewayRequestId(payload: unknown, headers: Headers): string | null {
  if (isRecord(payload) && isRecord(payload.gate_lm) && typeof payload.gate_lm.requestId === "string") {
    return payload.gate_lm.requestId.slice(0, 160);
  }
  if (isRecord(payload) && isRecord(payload.error) && typeof payload.error.request_id === "string") {
    return payload.error.request_id.slice(0, 160);
  }
  return headers.get("X-GateLM-Request-Id")?.slice(0, 160) ?? null;
}

function readGateLMTrace(payload: unknown, headers: Headers): GateLMTrace {
  const metadata = isRecord(payload) && isRecord(payload.gate_lm) ? payload.gate_lm : null;
  const cacheStatus = normalizeCacheStatus(
    readString(metadata, "cacheStatus") ?? headers.get("X-GateLM-Cache-Status")
  );
  const maskingAction = normalizeMaskingAction(
    readString(metadata, "maskingAction") ?? headers.get("X-GateLM-Masking-Action")
  );
  const providerCalled = metadata && typeof metadata.providerCalled === "boolean"
    ? metadata.providerCalled
    : cacheStatus === "hit" || maskingAction === "blocked"
      ? false
      : null;

  return {
    cacheStatus,
    maskingAction,
    category: readString(metadata, "category"),
    difficulty: readString(metadata, "difficulty"),
    modelRef: readString(metadata, "modelRef"),
    routingReason: readString(metadata, "routingReason"),
    providerCalled,
    estimatedCostUsd:
      readString(metadata, "estimatedCostUsd") ??
      headers.get("X-GateLM-Estimated-Cost-Usd")
  };
}

function failedExecution(
  status: number,
  gatewayRequestId: string | null,
  startedAt: number,
  trace: GateLMTrace
): GatewayExecution {
  return {
    status,
    outcome: "failed",
    content: null,
    gatewayRequestId,
    latencyMs: elapsed(startedAt),
    trace
  };
}

function fixtureTrace(
  routing: { category: string; difficulty: "simple" | "complex"; modelRef: string },
  cacheStatus: GateLMTrace["cacheStatus"],
  maskingAction: GateLMTrace["maskingAction"],
  providerCalled: boolean,
  estimatedCostUsd: string
): GateLMTrace {
  return {
    cacheStatus,
    maskingAction,
    category: routing.category,
    difficulty: routing.difficulty,
    modelRef: routing.modelRef,
    routingReason: "category_difficulty_matrix",
    providerCalled,
    estimatedCostUsd
  };
}

function inferFixtureRouting(serviceId: string, prompt: string) {
  const complexSignals = /장애|원인|분석|코드|redis|database|아키텍처|비교|최적화|async|promise/i;
  const difficulty = serviceId === "smart-completion" || complexSignals.test(prompt)
    ? "complex" as const
    : "simple" as const;
  const category = serviceId === "meeting-summary"
    ? /회의|요약|정리/.test(prompt) ? "summarization" : "general"
    : serviceId === "smart-completion"
      ? "code"
      : "general";
  return {
    category,
    difficulty,
    modelRef: difficulty === "complex" ? "high-quality" : "low-cost"
  };
}

function containsSyntheticSensitiveData(prompt: string) {
  return /\b\d{6}-[1-4]\d{6}\b/.test(prompt) || /(?:sk|ghp)_[A-Za-z0-9_-]{12,}/.test(prompt);
}

function normalizePrompt(prompt: string) {
  return prompt.trim().replace(/\s+/g, " ");
}

function normalizeCacheStatus(value: string | null): GateLMTrace["cacheStatus"] {
  return value === "hit" || value === "miss" || value === "bypass" || value === "error"
    ? value
    : "unknown";
}

function normalizeMaskingAction(value: string | null): GateLMTrace["maskingAction"] {
  return value === "none" || value === "redacted" || value === "blocked"
    ? value
    : "unknown";
}

function readString(value: Record<string, unknown> | null, key: string) {
  const field = value?.[key];
  return typeof field === "string" && field.trim() ? field.trim().slice(0, 160) : null;
}

function unknownTrace(): GateLMTrace {
  return {
    cacheStatus: "unknown",
    maskingAction: "unknown",
    category: null,
    difficulty: null,
    modelRef: null,
    routingReason: null,
    providerCalled: null,
    estimatedCostUsd: null
  };
}

function ensureTrailingSlash(value: string) {
  return value.endsWith("/") ? value : `${value}/`;
}

function elapsed(startedAt: number) {
  return Math.max(0, Math.round(performance.now() - startedAt));
}

function delay(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
