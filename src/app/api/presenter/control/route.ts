import type { NextRequest } from "next/server";
import { z } from "zod";

import {
  requirePresenterCsrf,
  requirePresenterSession
} from "@/lib/server/auth";
import {
  assertSameOrigin,
  HttpInputError,
  jsonResponse,
  readJsonBody,
  toErrorResponse
} from "@/lib/server/http";
import { getPolicyAdapter } from "@/lib/server/policy";
import { getAudienceStore, type SessionPatch } from "@/lib/server/store";

const controlSchema = z.object({
  action: z.enum([
    "open",
    "close",
    "challenge-start",
    "challenge-end",
    "rate-limit-enable",
    "rate-limit-disable",
    "emergency-stop"
  ]),
  sessionId: z.string().uuid()
}).strict();

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const presenter = requirePresenterSession(request);
    requirePresenterCsrf(request, presenter);
    const parsed = controlSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      throw new HttpInputError(400, "invalid_control", "제어 요청이 올바르지 않습니다.");
    }

    const store = getAudienceStore();
    const current = await store.getCurrentSession();
    if (!current || current.id !== parsed.data.sessionId) {
      throw new HttpInputError(409, "session_changed", "현재 참여 세션이 변경되었습니다.");
    }

    let patch: SessionPatch;
    let policy = null;
    switch (parsed.data.action) {
      case "open":
        patch = { access: "OPEN", emergencyStopped: false };
        break;
      case "close":
        patch = { access: "CLOSED" };
        break;
      case "challenge-start":
        patch = { access: "OPEN", challengeActive: true, emergencyStopped: false };
        break;
      case "challenge-end":
        patch = { access: "CLOSED", challengeActive: false };
        break;
      case "emergency-stop":
        patch = { access: "CLOSED", challengeActive: false, emergencyStopped: true };
        break;
      case "rate-limit-enable":
      case "rate-limit-disable": {
        const enabled = parsed.data.action === "rate-limit-enable";
        policy = await getPolicyAdapter().setState(enabled);
        if (!policy.ok || policy.active !== enabled) {
          return jsonResponse(
            {
              error: {
                code: policy.code,
                message: "GateLM Rate Limit 정책을 변경하지 못했습니다."
              },
              policy
            },
            { status: policy.code === "not_configured" ? 503 : 502 }
          );
        }
        patch = { rateLimitActive: enabled };
        break;
      }
    }

    const session = await store.updateSession(current.id, patch);
    return jsonResponse({ session, stats: await store.getStats(current.id), policy });
  } catch (error) {
    return toErrorResponse(error);
  }
}
