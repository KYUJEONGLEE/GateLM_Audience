import "server-only";

import {
  createHmac,
  createHash,
  randomBytes,
  timingSafeEqual
} from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { requirePresenterSecret } from "@/lib/server/env";
import { HttpInputError } from "@/lib/server/http";

export const PRESENTER_COOKIE_NAME = "gatelm_audience_presenter";
export const PRESENTER_CSRF_HEADER = "x-gatelm-audience-csrf";
export const PRESENTER_SESSION_SECONDS = 4 * 60 * 60;

const sessionSchema = z.object({
  csrf: z.string().length(43),
  exp: z.number().int().positive(),
  nonce: z.string().length(22)
});

export type PresenterSession = z.infer<typeof sessionSchema>;

export function presenterSecretMatches(candidate: string): boolean {
  const expected = secretDigest(requirePresenterSecret());
  const provided = secretDigest(candidate);
  return timingSafeEqual(expected, provided);
}

export function createPresenterSession(now = Date.now()) {
  const session: PresenterSession = {
    csrf: randomBytes(32).toString("base64url"),
    exp: Math.floor(now / 1000) + PRESENTER_SESSION_SECONDS,
    nonce: randomBytes(16).toString("base64url")
  };

  return { session, token: signSession(session) };
}

export function readPresenterSession(request: NextRequest): PresenterSession | null {
  const token = request.cookies.get(PRESENTER_COOKIE_NAME)?.value;
  if (!token) {
    return null;
  }

  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) {
    return null;
  }

  const expectedSignature = sign(encoded);
  const providedBuffer = Buffer.from(signature, "base64url");
  const expectedBuffer = Buffer.from(expectedSignature, "base64url");
  if (
    providedBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(providedBuffer, expectedBuffer)
  ) {
    return null;
  }

  try {
    const parsed = sessionSchema.safeParse(JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")));
    if (!parsed.success || parsed.data.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

export function requirePresenterSession(request: NextRequest): PresenterSession {
  const session = readPresenterSession(request);
  if (!session) {
    throw new HttpInputError(401, "presenter_auth_required", "발표자 인증이 필요합니다.");
  }
  return session;
}

export function requirePresenterCsrf(request: NextRequest, session: PresenterSession) {
  const provided = request.headers.get(PRESENTER_CSRF_HEADER);
  if (!provided || !constantTimeStringEquals(provided, session.csrf)) {
    throw new HttpInputError(403, "csrf_invalid", "요청 검증 토큰이 올바르지 않습니다.");
  }
}

export function presenterCookieOptions() {
  return {
    httpOnly: true,
    maxAge: PRESENTER_SESSION_SECONDS,
    path: "/",
    sameSite: "strict" as const,
    secure: process.env.NODE_ENV === "production"
  };
}

function signSession(session: PresenterSession): string {
  const encoded = Buffer.from(JSON.stringify(session), "utf8").toString("base64url");
  return `${encoded}.${sign(encoded)}`;
}

function sign(value: string) {
  return createHmac("sha256", requirePresenterSecret()).update(value).digest("base64url");
}

function secretDigest(value: string) {
  return createHash("sha256").update(value, "utf8").digest();
}

function constantTimeStringEquals(left: string, right: string) {
  const leftBuffer = secretDigest(left);
  const rightBuffer = secretDigest(right);
  return timingSafeEqual(leftBuffer, rightBuffer);
}
