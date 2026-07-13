import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { POST } from "@/app/api/presenter/control/route";
import {
  createPresenterSession,
  PRESENTER_COOKIE_NAME,
  PRESENTER_CSRF_HEADER
} from "@/lib/server/auth";
import { getAudienceStore } from "@/lib/server/store";

describe("presenter control protection", () => {
  it("rejects an unauthenticated control request", async () => {
    const response = await POST(controlRequest("session", "csrf"));
    expect(response.status).toBe(401);
  });

  it("rejects a valid presenter session with the wrong CSRF token", async () => {
    const session = await getAudienceStore().createSession();
    const presenter = createPresenterSession();
    const response = await POST(
      controlRequest(session.id, "wrong-csrf", `${PRESENTER_COOKIE_NAME}=${presenter.token}`)
    );
    expect(response.status).toBe(403);
  });

  it("opens the current session with valid presenter auth and CSRF", async () => {
    const session = await getAudienceStore().createSession();
    const presenter = createPresenterSession();
    const response = await POST(
      controlRequest(
        session.id,
        presenter.session.csrf,
        `${PRESENTER_COOKIE_NAME}=${presenter.token}`
      )
    );
    expect(response.status).toBe(200);
    expect((await getAudienceStore().getSessionById(session.id))?.access).toBe("OPEN");
  });
});

function controlRequest(sessionId: string, csrf: string, cookie?: string) {
  return new NextRequest("http://localhost:3100/api/presenter/control", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "http://localhost:3100",
      [PRESENTER_CSRF_HEADER]: csrf,
      ...(cookie ? { Cookie: cookie } : {})
    },
    body: JSON.stringify({ action: "open", sessionId })
  });
}
