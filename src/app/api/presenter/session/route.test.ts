import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it } from "vitest";

import { POST } from "@/app/api/presenter/session/route";
import {
  createPresenterSession,
  PRESENTER_COOKIE_NAME,
  PRESENTER_CSRF_HEADER
} from "@/lib/server/auth";
import { resetPolicyAdapterForTests } from "@/lib/server/policy";
import {
  getAudienceStore,
  resetAudienceStoreForTests
} from "@/lib/server/store";

beforeEach(() => {
  resetAudienceStoreForTests();
  resetPolicyAdapterForTests();
});

describe("QR presenter session", () => {
  it("creates an already-open session without presenter statistics", async () => {
    const presenter = createPresenterSession();
    const response = await POST(
      sessionRequest(
        presenter.session.csrf,
        `${PRESENTER_COOKIE_NAME}=${presenter.token}`
      )
    );

    expect(response.status).toBe(200);
    const payload = (await response.json()) as {
      session?: { id: string; access: string };
      stats?: unknown;
    };
    expect(payload.session?.access).toBe("OPEN");
    expect(payload).not.toHaveProperty("stats");
    expect((await getAudienceStore().getCurrentSession())?.access).toBe("OPEN");
  });
});

function sessionRequest(csrf: string, cookie: string) {
  return new NextRequest("http://localhost:3100/api/presenter/session", {
    method: "POST",
    headers: {
      Origin: "http://localhost:3100",
      [PRESENTER_CSRF_HEADER]: csrf,
      Cookie: cookie
    }
  });
}
