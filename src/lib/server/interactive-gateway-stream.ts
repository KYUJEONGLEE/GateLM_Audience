import "server-only";

import { randomUUID } from "node:crypto";

import { getServerEnv } from "@/lib/server/env";
import { getGatewayProjectApiKey } from "@/lib/server/gateway-project-key";
import { getAudienceExperience } from "@/lib/shared/experiences";
import type {
  AudienceFixture,
  AudienceService
} from "@/lib/shared/services";
import type { GateLMTrace } from "@/lib/shared/types";
import type {
  GatewayEndUserIdentity,
  GatewayExecution
} from "@/lib/server/interactive-gateway";

const POLICY_LIMIT_MESSAGE =
  "조직의 AI 사용량 정책에 따라 새로운 AI 서비스 요청을 처리할 수 없습니다.";
const SECURITY_BLOCK_MESSAGE =
  "가상의 민감정보가 탐지되어 외부 AI로 전달하기 전에 요청을 차단했습니다.";
const MAX_GATEWAY_RESPONSE_BYTES = 256 * 1024;
const MAX_PUBLIC_CONTENT_LENGTH = 6000;
const GATEWAY_STREAM_TIMEOUT_MS = 90_000;

export type GatewayStreamEvent =
  | { type: "delta"; content: string }
  | { type: "complete"; execution: GatewayExecution };

export async function* executeRealGatewayStream(
  service: AudienceService,
  fixture: AudienceFixture,
  prompt: string,
  identity: GatewayEndUserIdentity,
  signal?: AbortSignal
): AsyncGenerator<GatewayStreamEvent> {
  const env = getServerEnv();
  const endpoint = new URL(
    "/v1/chat/completions",
    ensureTrailingSlash(env.GATELM_GATEWAY_BASE_URL!)
  );
  const startedAt = performance.now();
  const experience = getAudienceExperience(service.id);
  const outgoingRequestId =
    `request_audience_${randomUUID().replaceAll("-", "")}`;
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

  let content = "";
  let trace = unknownTrace();
  let gatewayRequestId: string | null = null;
  let streamModelRef: string | null = null;
  let finishReason: string | null = null;
  let receivedDone = false;
  let firstContentLatencyMs: number | null = null;

  try {
    const timeoutSignal = AbortSignal.timeout(GATEWAY_STREAM_TIMEOUT_MS);
    const response = await fetch(endpoint, {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      signal: signal
        ? AbortSignal.any([signal, timeoutSignal])
        : timeoutSignal,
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
        stream: true,
        metadata: {
          endUserId: identity.dashboardId,
          audienceFixtureId: fixture.id,
          audienceExperience: service.id
        }
      })
    });

    const contentType = response.headers.get("content-type") ?? "";
    if (
      response.status !== 200 ||
      !response.body ||
      !contentType.toLowerCase().includes("text/event-stream")
    ) {
      const payload = await readBoundedJson(response);
      const execution = executionFromJsonResponse(
        response,
        payload,
        startedAt
      );
      if (execution.outcome === "success" && execution.content) {
        yield { type: "delta", content: execution.content };
      }
      yield { type: "complete", execution };
      return;
    }

    trace = readGateLMTrace(null, response.headers);
    gatewayRequestId = readGatewayRequestId(null, response.headers);

    for await (const data of readSseData(response.body)) {
      if (data === "[DONE]") {
        receivedDone = true;
        break;
      }

      const payload = parseJson(data);
      if (!payload) continue;

      gatewayRequestId =
        readGatewayRequestId(payload, response.headers) ?? gatewayRequestId;
      trace = mergeTrace(trace, readGateLMTrace(payload, response.headers));
      streamModelRef =
        readModelRef(payload) ?? streamModelRef;
      finishReason = readFinishReason(payload) ?? finishReason;

      const delta = readDeltaContent(payload);
      if (!delta || content.length >= MAX_PUBLIC_CONTENT_LENGTH) continue;

      const publicDelta = delta.slice(
        0,
        MAX_PUBLIC_CONTENT_LENGTH - content.length
      );
      content += publicDelta;
      if (publicDelta) {
        firstContentLatencyMs ??= elapsed(startedAt);
        yield { type: "delta", content: publicDelta };
      }
    }

    const normalizedContent = content.trim();
    if (!normalizedContent) {
      yield {
        type: "complete",
        execution: failedExecution(
          response.status,
          gatewayRequestId,
          startedAt,
          trace
        )
      };
      return;
    }

    if (!receivedDone && !isTerminalFinishReason(finishReason)) {
      yield {
        type: "complete",
        execution: failedExecution(
          response.status,
          gatewayRequestId,
          startedAt,
          trace,
          normalizedContent,
          firstContentLatencyMs
        )
      };
      return;
    }

    const completedTrace: GateLMTrace = {
      ...trace,
      modelRef: streamModelRef ?? trace.modelRef,
      providerCalled:
        trace.providerCalled ??
        (trace.cacheStatus === "hit"
          ? false
          : trace.cacheStatus === "miss"
            ? true
            : null)
    };
    yield {
      type: "complete",
      execution: {
        status: 200,
        outcome: "success",
        content: normalizedContent,
        gatewayRequestId,
        latencyMs: elapsed(startedAt),
        ttftMs: completedTrace.cacheStatus === "hit" ? 0 : firstContentLatencyMs,
        trace: completedTrace
      }
    };
  } catch {
    const partialContent = content.trim() || null;
    yield {
      type: "complete",
      execution: failedExecution(
        0,
        gatewayRequestId,
        startedAt,
        trace,
        partialContent,
        firstContentLatencyMs
      )
    };
  }
}

async function* readSseData(
  body: ReadableStream<Uint8Array>
): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let receivedBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      receivedBytes += value.byteLength;
      if (receivedBytes > MAX_GATEWAY_RESPONSE_BYTES) {
        throw new Error("Gateway stream exceeded limit.");
      }

      buffer = (buffer + decoder.decode(value, { stream: true })).replaceAll(
        "\r\n",
        "\n"
      );
      let boundary = buffer.indexOf("\n\n");
      while (boundary >= 0) {
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const data = readSseBlock(block);
        if (data) {
          yield data;
          if (data === "[DONE]") return;
        }
        boundary = buffer.indexOf("\n\n");
      }
    }

    buffer = (buffer + decoder.decode()).replaceAll("\r\n", "\n");
    const data = readSseBlock(buffer);
    if (data) yield data;
  } finally {
    reader.releaseLock();
  }
}

function readSseBlock(block: string): string | null {
  const dataLines = block
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trimStart());
  return dataLines.length > 0 ? dataLines.join("\n") : null;
}

function parseJson(value: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(value) as unknown;
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function readDeltaContent(payload: Record<string, unknown>): string | null {
  if (!Array.isArray(payload.choices)) return null;
  const choice = payload.choices[0];
  if (!isRecord(choice) || !isRecord(choice.delta)) return null;
  return typeof choice.delta.content === "string"
    ? choice.delta.content
    : null;
}

function readFinishReason(payload: Record<string, unknown>): string | null {
  if (!Array.isArray(payload.choices)) return null;
  const choice = payload.choices[0];
  if (!isRecord(choice) || typeof choice.finish_reason !== "string") {
    return null;
  }
  const finishReason = choice.finish_reason.trim().toLowerCase();
  return finishReason || null;
}

function isTerminalFinishReason(value: string | null) {
  return value === "stop" || value === "length";
}

function readAssistantContent(payload: unknown): string | null {
  if (!isRecord(payload) || !Array.isArray(payload.choices)) return null;
  const first = payload.choices[0];
  if (
    !isRecord(first) ||
    !isRecord(first.message) ||
    typeof first.message.content !== "string"
  ) {
    return null;
  }
  const content = first.message.content.trim();
  return content ? content.slice(0, MAX_PUBLIC_CONTENT_LENGTH) : null;
}

function readModelRef(payload: Record<string, unknown>): string | null {
  const metadata = isRecord(payload.gate_lm) ? payload.gate_lm : null;
  return readString(metadata, "modelRef") ?? readString(payload, "model");
}

function executionFromJsonResponse(
  response: Response,
  payload: unknown,
  startedAt: number
): GatewayExecution {
  const trace = readGateLMTrace(payload, response.headers);
  const gatewayRequestId = readGatewayRequestId(payload, response.headers);

  if (response.status === 200) {
    const content = readAssistantContent(payload);
    if (content) {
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

  return failedExecution(
    response.status,
    gatewayRequestId,
    startedAt,
    trace
  );
}

async function readBoundedJson(response: Response): Promise<unknown> {
  const declaredLength = Number(response.headers.get("content-length") ?? 0);
  if (
    Number.isFinite(declaredLength) &&
    declaredLength > MAX_GATEWAY_RESPONSE_BYTES
  ) {
    throw new Error("Gateway response exceeded limit.");
  }

  const text = await response.text();
  if (Buffer.byteLength(text, "utf8") > MAX_GATEWAY_RESPONSE_BYTES) {
    throw new Error("Gateway response exceeded limit.");
  }
  return parseJson(text);
}

function readGatewayRequestId(
  payload: unknown,
  headers: Headers
): string | null {
  if (
    isRecord(payload) &&
    isRecord(payload.gate_lm) &&
    typeof payload.gate_lm.requestId === "string"
  ) {
    return payload.gate_lm.requestId.slice(0, 160);
  }
  if (
    isRecord(payload) &&
    isRecord(payload.error) &&
    typeof payload.error.request_id === "string"
  ) {
    return payload.error.request_id.slice(0, 160);
  }
  return headers.get("X-GateLM-Request-Id")?.slice(0, 160) ?? null;
}

function readGateLMTrace(payload: unknown, headers: Headers): GateLMTrace {
  const metadata =
    isRecord(payload) && isRecord(payload.gate_lm)
      ? payload.gate_lm
      : null;
  const cacheStatus = normalizeCacheStatus(
    readString(metadata, "cacheStatus") ??
      headers.get("X-GateLM-Cache-Status")
  );
  const maskingAction = normalizeMaskingAction(
    readString(metadata, "maskingAction") ??
      headers.get("X-GateLM-Masking-Action")
  );
  const providerCalled =
    metadata && typeof metadata.providerCalled === "boolean"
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

function mergeTrace(current: GateLMTrace, next: GateLMTrace): GateLMTrace {
  return {
    cacheStatus:
      next.cacheStatus === "unknown"
        ? current.cacheStatus
        : next.cacheStatus,
    maskingAction:
      next.maskingAction === "unknown"
        ? current.maskingAction
        : next.maskingAction,
    category: next.category ?? current.category,
    difficulty: next.difficulty ?? current.difficulty,
    modelRef: next.modelRef ?? current.modelRef,
    routingReason: next.routingReason ?? current.routingReason,
    providerCalled: next.providerCalled ?? current.providerCalled,
    estimatedCostUsd:
      next.estimatedCostUsd ?? current.estimatedCostUsd
  };
}

function failedExecution(
  status: number,
  gatewayRequestId: string | null,
  startedAt: number,
  trace: GateLMTrace,
  content: string | null = null,
  ttftMs: number | null = null
): GatewayExecution {
  return {
    status,
    outcome: "failed",
    content,
    gatewayRequestId,
    latencyMs: elapsed(startedAt),
    ttftMs,
    trace
  };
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

function normalizeCacheStatus(value: string | null): GateLMTrace["cacheStatus"] {
  return value === "hit" ||
    value === "miss" ||
    value === "bypass" ||
    value === "error"
    ? value
    : "unknown";
}

function normalizeMaskingAction(
  value: string | null
): GateLMTrace["maskingAction"] {
  return value === "none" || value === "redacted" || value === "blocked"
    ? value
    : "unknown";
}

function readString(
  value: Record<string, unknown> | null,
  key: string
): string | null {
  const field = value?.[key];
  return typeof field === "string" && field.trim()
    ? field.trim().slice(0, 160)
    : null;
}

function ensureTrailingSlash(value: string) {
  return value.endsWith("/") ? value : `${value}/`;
}

function elapsed(startedAt: number) {
  return Math.max(0, Math.round(performance.now() - startedAt));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
