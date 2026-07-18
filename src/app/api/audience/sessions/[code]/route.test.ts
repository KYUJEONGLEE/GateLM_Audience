import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { GET } from "@/app/api/audience/sessions/[code]/route";
import { AUDIENCE_COOKIE_NAME } from "@/lib/server/audience-cookie";
import { getAudienceStore } from "@/lib/server/store";

describe("audience session route", () => {
  it("assigns one stable employee number per browser in entry order", async () => {
    const store = getAudienceStore();
    const session = await store.createSession();

    const firstEntry = await GET(requestFor(session.code), contextFor(session.code));
    const firstClientId = readIssuedClientId(firstEntry);
    await expect(firstEntry.clone().json()).resolves.toMatchObject({
      session: { employeeId: "사원01" }
    });
    expect(
      await store.getOrAssignAudienceNumber(session.id, firstClientId)
    ).toBe(1);

    const refresh = await GET(
      requestFor(session.code, firstClientId),
      contextFor(session.code)
    );
    expect(refresh.headers.get("set-cookie")).toBeNull();
    await expect(refresh.clone().json()).resolves.toMatchObject({
      session: { employeeId: "사원01" }
    });
    expect(
      await store.getOrAssignAudienceNumber(session.id, firstClientId)
    ).toBe(1);

    const secondEntry = await GET(requestFor(session.code), contextFor(session.code));
    const secondClientId = readIssuedClientId(secondEntry);
    await expect(secondEntry.clone().json()).resolves.toMatchObject({
      session: { employeeId: "사원02" }
    });
    expect(secondClientId).not.toBe(firstClientId);
    expect(
      await store.getOrAssignAudienceNumber(session.id, secondClientId)
    ).toBe(2);
  });
});

function requestFor(code: string, clientId?: string) {
  const headers: Record<string, string> = {};
  if (clientId) {
    headers.Cookie = AUDIENCE_COOKIE_NAME + "=" + clientId;
  }
  return new NextRequest(
    "http://localhost:3100/api/audience/sessions/" + code,
    { headers }
  );
}

function contextFor(code: string) {
  return { params: Promise.resolve({ code }) };
}

function readIssuedClientId(response: Response) {
  const setCookie = response.headers.get("set-cookie") ?? "";
  const match = new RegExp(AUDIENCE_COOKIE_NAME + "=([^;]+)").exec(setCookie);
  if (!match?.[1]) throw new Error("Audience client cookie was not issued.");
  return match[1];
}
