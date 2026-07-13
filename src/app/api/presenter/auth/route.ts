import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import {
  createPresenterSession,
  PRESENTER_COOKIE_NAME,
  presenterCookieOptions,
  presenterSecretMatches,
  readPresenterSession,
  requirePresenterCsrf,
  requirePresenterSession
} from "@/lib/server/auth";
import { getServerEnv } from "@/lib/server/env";
import {
  assertSameOrigin,
  HttpInputError,
  jsonResponse,
  readJsonBody,
  toErrorResponse
} from "@/lib/server/http";
import { getAudienceStore } from "@/lib/server/store";

const loginSchema = z.object({ secret: z.string().min(1).max(512) }).strict();

export async function GET(request: NextRequest) {
  const session = readPresenterSession(request);
  return jsonResponse({
    authenticated: Boolean(session),
    csrfToken: session?.csrf ?? null,
    runtimeMode: getServerEnv().AUDIENCE_RUNTIME_MODE
  });
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const parsed = loginSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      throw new HttpInputError(400, "invalid_login", "인증 요청이 올바르지 않습니다.");
    }

    const fingerprint = createHash("sha256")
      .update(
        `${request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown"}|${
          request.headers.get("user-agent")?.slice(0, 160) ?? "unknown"
        }`
      )
      .digest("hex");
    const limit = await getAudienceStore().consumeFixedWindow(
      `presenter-login:${fingerprint}`,
      5,
      5 * 60
    );
    if (!limit.allowed) {
      return jsonResponse(
        { error: { code: "login_throttled", message: "잠시 후 다시 시도해 주세요." } },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } }
      );
    }

    if (!presenterSecretMatches(parsed.data.secret)) {
      throw new HttpInputError(401, "invalid_presenter_secret", "발표자 인증에 실패했습니다.");
    }

    const { session, token } = createPresenterSession();
    const response = NextResponse.json(
      {
        authenticated: true,
        csrfToken: session.csrf,
        runtimeMode: getServerEnv().AUDIENCE_RUNTIME_MODE
      },
      { headers: { "Cache-Control": "no-store" } }
    );
    response.cookies.set(PRESENTER_COOKIE_NAME, token, presenterCookieOptions());
    return response;
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const session = requirePresenterSession(request);
    requirePresenterCsrf(request, session);
    const response = jsonResponse({ authenticated: false });
    response.headers.append(
      "Set-Cookie",
      `${PRESENTER_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${
        process.env.NODE_ENV === "production" ? "; Secure" : ""
      }`
    );
    return response;
  } catch (error) {
    return toErrorResponse(error);
  }
}
