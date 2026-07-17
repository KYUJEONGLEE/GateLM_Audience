import type { NextRequest } from "next/server";
import { z } from "zod";

import { readAudienceClientId } from "@/lib/server/audience-cookie";
import { getGatewayAdapter } from "@/lib/server/interactive-gateway";
import {
  assertSameOrigin,
  HttpInputError,
  jsonResponse,
  readJsonBody,
  toErrorResponse
} from "@/lib/server/http";
import { getAudienceStore } from "@/lib/server/store";
import {
  AUDIENCE_SERVICE_BY_ID,
  getAudienceFixture
} from "@/lib/shared/services";
import { SERVICE_IDS, getOperationalState, type AudienceRequestResult } from "@/lib/shared/types";

const requestSchema = z.object({
  clientRequestId: z.string().uuid(),
  fixtureId: z.string().regex(/^[a-z0-9-]{1,64}$/),
  prompt: z.string().trim().min(2).max(300),
  sessionCode: z.string().regex(/^[2-9A-HJ-NP-Z]{6}$/),
  serviceId: z.enum(SERVICE_IDS)
}).strict();

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const clientId = readAudienceClientId(request);
    if (!clientId) {
      throw new HttpInputError(403, "audience_session_required", "참여 화면을 다시 열어 주세요.");
    }

    const parsed = requestSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      throw new HttpInputError(400, "invalid_request", "허용되지 않은 요청입니다.");
    }

    const service = AUDIENCE_SERVICE_BY_ID.get(parsed.data.serviceId);
    if (!service) {
      throw new HttpInputError(400, "service_not_allowed", "허용되지 않은 AI 서비스입니다.");
    }
    const fixture = getAudienceFixture(service, parsed.data.fixtureId);
    if (!fixture) {
      throw new HttpInputError(400, "fixture_not_allowed", "허용되지 않은 서비스 요청입니다.");
    }

    const store = getAudienceStore();
    const session = await store.getSessionByCode(parsed.data.sessionCode);
    if (!session) {
      throw new HttpInputError(404, "session_not_found", "참여 세션을 찾을 수 없습니다.");
    }
    if (getOperationalState(session) === "CLOSED") {
      throw new HttpInputError(423, "session_closed", "현재 AI 서비스 요청이 닫혀 있습니다.");
    }

    const publicLimit = await store.consumeFixedWindow(
      `audience:${session.id}:${clientId}`,
      12,
      60
    );
    if (!publicLimit.allowed) {
      return jsonResponse(
        {
          error: {
            code: "audience_throttled",
            message: "참여 요청이 너무 빠릅니다. 잠시 후 다시 시도해 주세요.",
            source: "audience"
          }
        },
        {
          status: 429,
          headers: { "Retry-After": String(publicLimit.retryAfterSeconds) }
        }
      );
    }

    const claimed = await store.claimRequest(session.id, parsed.data.clientRequestId);
    if (!claimed) {
      const completed = await store.getRequestResult(session.id, parsed.data.clientRequestId);
      if (completed) {
        return resultResponse(completed, true);
      }
      return jsonResponse(
        {
          error: {
            code: "request_in_progress",
            message: "같은 요청을 처리하고 있습니다."
          }
        },
        { status: 409 }
      );
    }

    const gateway = await getGatewayAdapter().execute(
      service,
      fixture,
      parsed.data.prompt,
      clientId,
      session.rateLimitActive
    );
    const result: AudienceRequestResult = {
      source: "gateway",
      clientRequestId: parsed.data.clientRequestId,
      serviceId: service.id,
      fixtureId: fixture.id,
      ...gateway
    };
    await store.recordRequestResult(session.id, result);
    return resultResponse(result, false);
  } catch (error) {
    return toErrorResponse(error);
  }
}

function resultResponse(result: AudienceRequestResult, replayed: boolean) {
  const publicStatuses = new Set([200, 403, 429]);
  const httpStatus = publicStatuses.has(result.status) ? result.status : 502;
  return jsonResponse({ result, replayed }, { status: httpStatus });
}
