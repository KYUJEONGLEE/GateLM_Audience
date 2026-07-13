import "server-only";

import type { NextRequest } from "next/server";

import { getServerEnv } from "@/lib/server/env";

const JSON_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  "Content-Type": "application/json; charset=utf-8"
};

export class HttpInputError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
  }
}

export function jsonResponse(body: unknown, init: ResponseInit = {}) {
  return Response.json(body, {
    ...init,
    headers: { ...JSON_HEADERS, ...init.headers }
  });
}

export async function readJsonBody(request: Request, maxBytes = 4096): Promise<unknown> {
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.startsWith("application/json")) {
    throw new HttpInputError(415, "unsupported_media_type", "JSON 요청만 허용됩니다.");
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new HttpInputError(413, "request_too_large", "요청 본문이 너무 큽니다.");
  }

  const text = await request.text();
  if (Buffer.byteLength(text, "utf8") > maxBytes) {
    throw new HttpInputError(413, "request_too_large", "요청 본문이 너무 큽니다.");
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new HttpInputError(400, "invalid_json", "요청 형식이 올바르지 않습니다.");
  }
}

export function assertSameOrigin(request: NextRequest) {
  const originValue = request.headers.get("origin");
  if (!originValue) {
    throw new HttpInputError(403, "origin_required", "요청 출처를 확인할 수 없습니다.");
  }

  let providedOrigin: string;
  try {
    providedOrigin = new URL(originValue).origin;
  } catch {
    throw new HttpInputError(403, "invalid_origin", "요청 출처가 올바르지 않습니다.");
  }

  const configuredOrigin = getServerEnv().APP_ORIGIN;
  const expectedOrigin = configuredOrigin ? new URL(configuredOrigin).origin : request.nextUrl.origin;
  if (providedOrigin !== expectedOrigin) {
    throw new HttpInputError(403, "origin_mismatch", "허용되지 않은 요청 출처입니다.");
  }
}

export function toErrorResponse(error: unknown) {
  if (error instanceof HttpInputError) {
    return jsonResponse({ error: { code: error.code, message: error.message } }, { status: error.status });
  }

  return jsonResponse(
    { error: { code: "internal_error", message: "요청을 처리할 수 없습니다." } },
    { status: 500 }
  );
}
