import "server-only";

import { randomUUID } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

export const AUDIENCE_COOKIE_NAME = "gatelm_audience_client";
const clientIdSchema = z.string().uuid();

export function readAudienceClientId(request: NextRequest): string | null {
  const value = request.cookies.get(AUDIENCE_COOKIE_NAME)?.value;
  const parsed = clientIdSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function ensureAudienceClientCookie(request: NextRequest, response: NextResponse) {
  const existing = readAudienceClientId(request);
  if (existing) return existing;
  const clientId = randomUUID();
  response.cookies.set(AUDIENCE_COOKIE_NAME, clientId, {
    httpOnly: true,
    maxAge: 8 * 60 * 60,
    path: "/",
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production"
  });
  return clientId;
}
