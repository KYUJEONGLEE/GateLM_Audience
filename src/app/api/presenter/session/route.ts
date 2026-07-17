import type { NextRequest } from "next/server";

import {
  requirePresenterCsrf,
  requirePresenterSession
} from "@/lib/server/auth";
import { getPolicyAdapter } from "@/lib/server/policy";
import { assertSameOrigin, jsonResponse, toErrorResponse } from "@/lib/server/http";
import { getAudienceStore, type SessionPatch } from "@/lib/server/store";

export async function GET(request: NextRequest) {
  try {
    requirePresenterSession(request);
    const store = getAudienceStore();
    const session = await store.getCurrentSession();
    return jsonResponse({ session });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const presenter = requirePresenterSession(request);
    requirePresenterCsrf(request, presenter);
    const store = getAudienceStore();
    let session = await store.createSession();
    const policy = await getPolicyAdapter().readState();
    const patch: SessionPatch = {
      access: "OPEN",
      emergencyStopped: false
    };
    if (policy.ok && policy.active !== null) {
      patch.rateLimitActive = policy.active;
    }
    session = (await store.updateSession(session.id, patch)) ?? session;
    return jsonResponse({ session, policy });
  } catch (error) {
    return toErrorResponse(error);
  }
}
