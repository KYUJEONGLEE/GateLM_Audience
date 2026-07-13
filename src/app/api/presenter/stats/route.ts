import type { NextRequest } from "next/server";
import { z } from "zod";

import { requirePresenterSession } from "@/lib/server/auth";
import { HttpInputError, jsonResponse, toErrorResponse } from "@/lib/server/http";
import { getAudienceStore } from "@/lib/server/store";

const idSchema = z.string().uuid();

export async function GET(request: NextRequest) {
  try {
    requirePresenterSession(request);
    const parsed = idSchema.safeParse(request.nextUrl.searchParams.get("sessionId"));
    if (!parsed.success) {
      throw new HttpInputError(400, "invalid_session_id", "세션 ID가 올바르지 않습니다.");
    }
    const store = getAudienceStore();
    const session = await store.getSessionById(parsed.data);
    if (!session) {
      throw new HttpInputError(404, "session_not_found", "참여 세션을 찾을 수 없습니다.");
    }
    return jsonResponse({ session, stats: await store.getStats(session.id) });
  } catch (error) {
    return toErrorResponse(error);
  }
}
