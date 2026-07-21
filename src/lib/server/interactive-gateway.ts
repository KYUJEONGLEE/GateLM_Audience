import "server-only";

import { randomUUID } from "node:crypto";

import { getServerEnv } from "@/lib/server/env";
import { getGatewayProjectApiKey } from "@/lib/server/gateway-project-key";
import {
  executeRealGatewayStream,
  type GatewayStreamEvent
} from "@/lib/server/interactive-gateway-stream";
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
  ttftMs: number | null;
  trace: GateLMTrace;
};

export type GatewayEndUserIdentity = {
  dashboardId: string;
  transportId: string;
};

export type GatewayEndUser = string | GatewayEndUserIdentity;
export interface GatewayAdapter {
  execute(
    service: AudienceService,
    fixture: AudienceFixture,
    prompt: string,
    endUser: GatewayEndUser,
    fixtureRateLimitActive: boolean
  ): Promise<GatewayExecution>;
  stream?(
    service: AudienceService,
    fixture: AudienceFixture,
    prompt: string,
    endUser: GatewayEndUser,
    fixtureRateLimitActive: boolean,
    signal?: AbortSignal
  ): AsyncIterable<GatewayStreamEvent>;
}

class FixtureGatewayAdapter implements GatewayAdapter {
  private readonly cache = new Map<string, string>();

  async execute(
    service: AudienceService,
    _fixture: AudienceFixture,
    prompt: string,
    _endUser: GatewayEndUser,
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
        ttftMs: null,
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
        ttftMs: null,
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
        ttftMs: 0,
        trace: fixtureTrace(routing, "hit", "none", false, "0")
      };
    }

    await delay(520);
    const content = buildFixtureResponse(service.id, prompt);
    this.cache.set(cacheKey, content);
    const latencyMs = elapsed(startedAt);

    return {
      status: 200,
      outcome: "success",
      content,
      gatewayRequestId: `fixture-${randomUUID()}`,
      latencyMs,
      ttftMs: latencyMs,
      trace: fixtureTrace(routing, "miss", "none", true, "0.00042")
    };
  }

  async *stream(
    service: AudienceService,
    fixture: AudienceFixture,
    prompt: string,
    endUser: GatewayEndUser,
    fixtureRateLimitActive: boolean,
    signal?: AbortSignal
  ): AsyncGenerator<GatewayStreamEvent> {
    const execution = await this.execute(
      service,
      fixture,
      prompt,
      endUser,
      fixtureRateLimitActive
    );

    if (execution.outcome === "success" && execution.content) {
      const characters = Array.from(execution.content);
      for (let index = 0; index < characters.length; index += 6) {
        if (signal?.aborted) return;
        yield {
          type: "delta",
          content: characters.slice(index, index + 6).join("")
        };
        if (execution.trace.cacheStatus !== "hit") {
          await delay(14);
        }
      }
    }

    if (!signal?.aborted) {
      yield { type: "complete", execution };
    }
  }
}

class RealGatewayAdapter implements GatewayAdapter {
  async execute(
    service: AudienceService,
    fixture: AudienceFixture,
    prompt: string,
    endUser: GatewayEndUser
  ): Promise<GatewayExecution> {
    const identity = normalizeGatewayEndUser(endUser);
    const env = getServerEnv();
    const endpoint = new URL(
      "/v1/chat/completions",
      ensureTrailingSlash(env.GATELM_GATEWAY_BASE_URL!)
    );
    const startedAt = performance.now();
    const experience = getAudienceExperience(service.id);
    const outgoingRequestId = `request_audience_${randomUUID().replaceAll("-", "")}`;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${getGatewayProjectApiKey(service.id, env)}`,
      "Content-Type": "application/json",
      "X-GateLM-End-User-Id": identity.transportId,
      "X-GateLM-Feature-Id": service.id,
      "X-GateLM-Request-Id": outgoingRequestId
    };
    if (env.GATELM_GATEWAY_APP_TOKEN) {
      headers["X-GateLM-App-Token"] = env.GATELM_GATEWAY_APP_TOKEN;
    }

    // The published RuntimeSnapshot remains authoritative for routing, cache
    // and safety, so this request intentionally sends no gate_lm override.

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(20_000),
        headers,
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
          max_tokens: 2048,
          stream: false,
          metadata: {
            endUserId: identity.dashboardId,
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
        const latencyMs = elapsed(startedAt);
        return {
          status: 200,
          outcome: "success",
          content,
          gatewayRequestId,
          latencyMs,
          ttftMs: trace.cacheStatus === "hit" ? 0 : latencyMs,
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
          ttftMs: null,
          trace
        };
      }

      if (trace.maskingAction === "blocked") {
        return {
          status: 403,
          outcome: "blocked",
          content: SECURITY_BLOCK_MESSAGE,
          gatewayRequestId,
          latencyMs: elapsed(startedAt),
          ttftMs: null,
          trace: { ...trace, maskingAction: "blocked", providerCalled: false }
        };
      }

      return failedExecution(response.status, gatewayRequestId, startedAt, trace);
    } catch {
      return failedExecution(0, null, startedAt, unknownTrace());
    }
  }

  stream(
    service: AudienceService,
    fixture: AudienceFixture,
    prompt: string,
    endUser: GatewayEndUser,
    _fixtureRateLimitActive: boolean,
    signal?: AbortSignal
  ): AsyncIterable<GatewayStreamEvent> {
    const identity = normalizeGatewayEndUser(endUser);
    return executeRealGatewayStream(
      service,
      fixture,
      prompt,
      identity,
      signal
    );
  }
}

function normalizeGatewayEndUser(
  endUser: GatewayEndUser
): GatewayEndUserIdentity {
  const identity =
    typeof endUser === "string"
      ? { dashboardId: endUser, transportId: endUser }
      : endUser;

  if (!identity.dashboardId.trim() || identity.dashboardId.length > 160) {
    throw new Error("Gateway dashboard end-user ID is invalid.");
  }
  if (!/^[\x21-\x7E]{1,160}$/.test(identity.transportId)) {
    throw new Error("Gateway transport end-user ID must be printable ASCII.");
  }
  return identity;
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
    ttftMs: null,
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
    ? /차트|데이터|분석/.test(prompt)
      ? "reasoning"
      : /회의|요약|정리/.test(prompt)
        ? "summarization"
        : "general"
    : serviceId === "smart-completion"
      ? "code"
      : "general";
  return {
    category,
    difficulty,
    modelRef: difficulty === "complex" ? "high-quality" : "low-cost"
  };
}

function buildFixtureResponse(serviceId: string, prompt: string) {
  if (
    serviceId === "email-translation" &&
    prompt.includes("정중한 공유 문안")
  ) {
    const scheduleItems = Array.from(
      prompt.matchAll(
        /(\d{1,2}\.\d{1,2}) \| ([^|\n]+) \| (완료|작업 중|예정)/g
      ),
      (match) => ({
        date: match[1]!,
        title: match[2]!.trim(),
        status: match[3]!
      })
    );
    if (scheduleItems.length > 0) {
      const section = (heading: string, status: string) => {
        const matchingItems = scheduleItems.filter(
          (item) => item.status === status
        );
        return [
          heading,
          ...(matchingItems.length > 0
            ? matchingItems.map(
                (item) => "- " + item.date + " · " + item.title
              )
            : ["- 해당 일정 없음"])
        ].join("\n");
      };

      return [
        "안녕하세요. 업무별 진행 현황을 공유드립니다.",
        "",
        section("완료된 업무", "완료"),
        "",
        section("작업 중인 업무", "작업 중"),
        "",
        section("예정된 업무", "예정"),
        "",
        "이후 진행 상태가 변경되면 다시 안내드리겠습니다. 협조해 주셔서 감사합니다."
      ].join("\n");
    }
  }

  if (
    serviceId !== "meeting-summary" ||
    !prompt.includes("신규 회원 수")
  ) {
    return FIXTURE_SUCCESS_MESSAGE;
  }

  const values = Array.from(
    prompt.matchAll(/\d+월\s+(\d{1,3})명/g),
    (match) => Number(match[1])
  ).slice(0, 6);
  if (
    values.length !== 6 ||
    values.some((value) => !Number.isFinite(value))
  ) {
    return FIXTURE_SUCCESS_MESSAGE;
  }

  const first = values[0]!;
  const last = values.at(-1)!;
  const totalChange = last - first;
  const direction =
    totalChange > 0
      ? Math.abs(totalChange) + "명 증가"
      : totalChange < 0
        ? Math.abs(totalChange) + "명 감소"
        : "같은 수준";

  let largestChangeIndex = 1;
  let largestChange = values[1]! - values[0]!;
  for (let index = 2; index < values.length; index += 1) {
    const change = values[index]! - values[index - 1]!;
    if (Math.abs(change) > Math.abs(largestChange)) {
      largestChange = change;
      largestChangeIndex = index;
    }
  }

  const maximum = Math.max(...values);
  const minimum = Math.min(...values);
  const maximumMonth = values.indexOf(maximum) + 1;
  const minimumMonth = values.indexOf(minimum) + 1;
  const largestChangeDescription =
    largestChange === 0
      ? "월별 신규 회원 수가 모두 같아 눈에 띄는 변동이 없습니다."
      : largestChangeIndex +
        "월에서 " +
        (largestChangeIndex + 1) +
        "월 사이에 " +
        Math.abs(largestChange) +
        "명 " +
        (largestChange > 0 ? "증가" : "감소") +
        "해 가장 큰 변화가 나타났습니다.";

  return [
    "1월 " +
      first +
      "명에서 6월 " +
      last +
      "명으로 " +
      direction +
      "했습니다.",
    largestChangeDescription,
    "신규 회원 수가 가장 많았던 달은 " +
      maximumMonth +
      "월(" +
      maximum +
      "명), 가장 적었던 달은 " +
      minimumMonth +
      "월(" +
      minimum +
      "명)입니다.",
    "변화 원인을 확인하려면 해당 월의 가입 경로, 캠페인 집행 내역과 가입 전환율을 함께 살펴보는 것이 좋습니다."
  ].join("\n");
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
