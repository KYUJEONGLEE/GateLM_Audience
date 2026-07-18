import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { ensureAudienceClientCookie } from "@/lib/server/audience-cookie";
import { formatAudienceEmployeeId } from "@/lib/server/audience-identity";
import { getServerEnv } from "@/lib/server/env";
import { getAudienceStore } from "@/lib/server/store";
import { getOperationalState } from "@/lib/shared/types";

const codeSchema = z.string().regex(/^[2-9A-HJ-NP-Z]{6}$/);

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { code: rawCode } = await context.params;
  const parsed = codeSchema.safeParse(rawCode.toUpperCase());
  if (!parsed.success) {
    return NextResponse.json(
      { error: { code: "invalid_session_code", message: "참여 코드가 올바르지 않습니다." } },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const store = getAudienceStore();
  const session = await store.getSessionByCode(parsed.data);
  if (!session) {
    return NextResponse.json(
      { error: { code: "session_not_found", message: "참여 세션을 찾을 수 없습니다." } },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  const cookieCarrier = new NextResponse(null);
  const clientId = ensureAudienceClientCookie(request, cookieCarrier);
  const [audienceNumber] = await Promise.all([
    store.getOrAssignAudienceNumber(session.id, clientId),
    store.touchAudiencePresence(session.id, clientId)
  ]);

  const response = NextResponse.json(
    {
      session: {
        code: session.code,
        operationalState: getOperationalState(session),
        runtimeMode: getServerEnv().AUDIENCE_RUNTIME_MODE,
        challengeActive: session.challengeActive,
        employeeId: formatAudienceEmployeeId(audienceNumber)
      }
    },
    { headers: { "Cache-Control": "no-store, max-age=0" } }
  );
  const issuedCookie = cookieCarrier.headers.get("set-cookie");
  if (issuedCookie) response.headers.set("set-cookie", issuedCookie);
  return response;
}
