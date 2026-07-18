import type { NextRequest } from "next/server";
import { z } from "zod";

import { readAudienceClientId } from "@/lib/server/audience-cookie";
import { formatAudienceEmployeeId } from "@/lib/server/audience-identity";
import {
  getGatewayAdapter,
  type GatewayExecution
} from "@/lib/server/interactive-gateway";
import type { GatewayStreamEvent } from "@/lib/server/interactive-gateway-stream";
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
import {
  SERVICE_IDS,
  getOperationalState,
  type AudienceRequestResult
} from "@/lib/shared/types";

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
    const wantsStream =
      request.headers
        .get("accept")
        ?.toLowerCase()
        .includes("text/event-stream") ?? false;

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

    const audienceNumber = await store.getOrAssignAudienceNumber(
      session.id,
      clientId
    );
    const gatewayEndUser = {
      dashboardId: formatAudienceEmployeeId(audienceNumber),
      transportId: clientId
    };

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

    const claimed = await store.claimRequest(
      session.id,
      parsed.data.clientRequestId
    );
    if (!claimed) {
      const completed = await store.getRequestResult(
        session.id,
        parsed.data.clientRequestId
      );
      if (completed) {
        return wantsStream
          ? completedStreamResponse(completed, true)
          : resultResponse(completed, true);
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

    const gatewayAdapter = getGatewayAdapter();
    if (wantsStream && gatewayAdapter.stream) {
      const gatewayEvents = gatewayAdapter.stream(
        service,
        fixture,
        parsed.data.prompt,
        gatewayEndUser,
        session.rateLimitActive,
        request.signal
      );
      return gatewayStreamResponse(gatewayEvents, async (execution) => {
        const result: AudienceRequestResult = {
          source: "gateway",
          clientRequestId: parsed.data.clientRequestId,
          serviceId: service.id,
          fixtureId: fixture.id,
          ...execution
        };
        await store.recordRequestResult(session.id, result);
        return result;
      });
    }

    const gateway = await gatewayAdapter.execute(
      service,
      fixture,
      parsed.data.prompt,
      gatewayEndUser,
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

function gatewayStreamResponse(
  events: AsyncIterable<GatewayStreamEvent>,
  complete: (execution: GatewayExecution) => Promise<AudienceRequestResult>
) {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      void pipeGatewayEvents(events, complete, controller, encoder);
    }
  });

  return new Response(body, {
    status: 200,
    headers: streamHeaders()
  });
}

async function pipeGatewayEvents(
  events: AsyncIterable<GatewayStreamEvent>,
  complete: (execution: GatewayExecution) => Promise<AudienceRequestResult>,
  controller: ReadableStreamDefaultController<Uint8Array>,
  encoder: TextEncoder
) {
  let completed = false;
  try {
    for await (const event of events) {
      if (event.type === "delta") {
        if (!safeEnqueue(controller, encodeSseEvent(encoder, "delta", {
          content: event.content
        }))) {
          return;
        }
        continue;
      }

      const result = await complete(event.execution);
      completed = safeEnqueue(
        controller,
        encodeSseEvent(encoder, "complete", { result, replayed: false })
      );
      break;
    }

    if (!completed) {
      safeEnqueue(
        controller,
        encodeSseEvent(encoder, "error", {
          error: {
            code: "stream_incomplete",
            message: "응답 스트림이 완료되기 전에 종료되었습니다."
          }
        })
      );
    }
  } catch {
    safeEnqueue(
      controller,
      encodeSseEvent(encoder, "error", {
        error: {
          code: "stream_failed",
          message: "GateLM 응답 스트림을 처리하지 못했습니다."
        }
      })
    );
  } finally {
    safeClose(controller);
  }
}

function completedStreamResponse(
  result: AudienceRequestResult,
  replayed: boolean
) {
  return new Response(
    `event: complete\ndata: ${JSON.stringify({ result, replayed })}\n\n`,
    { status: 200, headers: streamHeaders() }
  );
}

function encodeSseEvent(
  encoder: TextEncoder,
  event: "delta" | "complete" | "error",
  payload: unknown
) {
  return encoder.encode(
    `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`
  );
}

function safeEnqueue(
  controller: ReadableStreamDefaultController<Uint8Array>,
  value: Uint8Array
) {
  try {
    controller.enqueue(value);
    return true;
  } catch {
    return false;
  }
}

function safeClose(
  controller: ReadableStreamDefaultController<Uint8Array>
) {
  try {
    controller.close();
  } catch {
    // The browser may have already closed the stream.
  }
}

function streamHeaders() {
  return {
    "Cache-Control": "no-cache, no-transform",
    "Content-Type": "text/event-stream; charset=utf-8",
    "X-Accel-Buffering": "no"
  };
}

function resultResponse(result: AudienceRequestResult, replayed: boolean) {
  const publicStatuses = new Set([200, 403, 429]);
  const httpStatus = publicStatuses.has(result.status) ? result.status : 502;
  return jsonResponse({ result, replayed }, { status: httpStatus });
}
