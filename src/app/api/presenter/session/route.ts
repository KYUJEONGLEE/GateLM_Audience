import type { NextRequest } from "next/server";

import {
  requirePresenterCsrf,
  requirePresenterSession
} from "@/lib/server/auth";
import { getPolicyAdapter } from "@/lib/server/policy";
import { assertSameOrigin, jsonResponse, toErrorResponse } from "@/lib/server/http";
import { getAudienceStore } from "@/lib/server/store";

export async function GET(request: NextRequest) {
  try {
    requirePresenterSession(request);
    const store = getAudienceStore();
    const session = await store.getCurrentSession();
    const stats = session ? await store.getStats(session.id) : null;
    return jsonResponse({ session, stats });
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
    if (policy.ok && policy.active !== null) {
      session = (await store.updateSession(session.id, { rateLimitActive: policy.active })) ?? session;
    }
    return jsonResponse({ session, stats: await store.getStats(session.id), policy });
  } catch (error) {
    return toErrorResponse(error);
  }
}
