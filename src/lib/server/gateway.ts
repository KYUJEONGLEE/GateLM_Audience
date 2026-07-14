import "server-only";

import { getServerEnv } from "@/lib/server/env";
import type {
  AudienceFixture,
  AudienceService
} from "@/lib/shared/services";

const POLICY_LIMIT_MESSAGE =
  "조직의 AI 사용량 정책에 따라 새로운 AI 서비스 요청을 처리할 수 없습니다";
const MAX_GATEWAY_RESPONSE_BYTES = 256 * 1024;

export type GatewayExecution = {
  status: number;
  outcome: "success" | "limited" | "failed";
  content: string | null;
  gatewayRequestId: string | null;
  latencyMs: number;
};

export interface GatewayAdapter {
  execute(
    service: AudienceService,
    fixture: AudienceFixture,
    endUserId: string,
    fixtureRateLimitActive: boolean
  ): Promise<GatewayExecution>;
}

class FixtureGatewayAdapter implements GatewayAdapter {
  async execute(
    service: AudienceService,
    fixture: AudienceFixture,
    _endUserId: string,
    fixtureRateLimitActive: boolean
  ): Promise<GatewayExecution> {
    const startedAt = performance.now();
    await new Promise((resolve) => setTimeout(resolve, 240));
    if (fixtureRateLimitActive) {
      return {
        status: 429,
        outcome: "limited",
        content: POLICY_LIMIT_MESSAGE,
        gatewayRequestId: `fixture-${fixture.id}-limited`,
        latencyMs: elapsed(startedAt)
      };
    }

    return {
      status: 200,
      outcome: "success",
      content: fixture.fixtureResponse,
      gatewayRequestId: `fixture-${fixture.id}-success`,
      latencyMs: elapsed(startedAt)
    };
  }
}

class RealGatewayAdapter implements GatewayAdapter {
  async execute(
    service: AudienceService,
    fixture: AudienceFixture,
    endUserId: string
  ): Promise<GatewayExecution> {
    const env = getServerEnv();
    const endpoint = new URL(
      "/v1/chat/completions",
      ensureTrailingSlash(env.GATELM_GATEWAY_BASE_URL!)
    );
    const startedAt = performance.now();

    try {
      // This is the only outbound Gateway call in the audience request path.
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
                "You are the selected AI service. Follow the approved request exactly. For factual tasks, use only the supplied facts and do not invent dates, amounts, policies, names, or commitments. For creative or recommendation tasks, obey every stated constraint and do not present uncertain claims as facts. Return only the requested result."
            },
            { role: "user", content: fixture.prompt }
          ],
          temperature: 0.2,
          max_tokens: 420,
          stream: false,
          metadata: {
            workFixtureId: fixture.id,
            workId: fixture.workId
          },
          gate_lm: {
            cache: { mode: "bypass" },
            routing: { mode: "auto" },
            responseMetadata: true
          }
        })
      });
      const payload = await readBoundedJson(response);
      const gatewayRequestId = readGatewayRequestId(payload);

      if (response.status === 200) {
        const content = readAssistantContent(payload);
        if (!content) {
          return failedExecution(response.status, gatewayRequestId, startedAt);
        }
        return {
          status: 200,
          outcome: "success",
          content,
          gatewayRequestId,
          latencyMs: elapsed(startedAt)
        };
      }

      if (response.status === 429) {
        return {
          status: 429,
          outcome: "limited",
          content: POLICY_LIMIT_MESSAGE,
          gatewayRequestId,
          latencyMs: elapsed(startedAt)
        };
      }

      return failedExecution(response.status, gatewayRequestId, startedAt);
    } catch {
      return failedExecution(0, null, startedAt);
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

function readGatewayRequestId(payload: unknown): string | null {
  if (!isRecord(payload)) return null;
  if (isRecord(payload.gate_lm) && typeof payload.gate_lm.requestId === "string") {
    return payload.gate_lm.requestId.slice(0, 160);
  }
  if (isRecord(payload.error) && typeof payload.error.request_id === "string") {
    return payload.error.request_id.slice(0, 160);
  }
  return null;
}

function failedExecution(
  status: number,
  gatewayRequestId: string | null,
  startedAt: number
): GatewayExecution {
  return {
    status,
    outcome: "failed",
    content: null,
    gatewayRequestId,
    latencyMs: elapsed(startedAt)
  };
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
