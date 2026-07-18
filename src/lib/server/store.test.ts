import { describe, expect, it } from "vitest";

import { getAudienceStore } from "@/lib/server/store";

describe("audience presence", () => {
  it("counts unique recently active browsers within each session", async () => {
    const store = getAudienceStore();
    const session = await store.createSession();
    const now = Date.now();

    await store.touchAudiencePresence(session.id, "client-a", now - 1_000);
    await store.touchAudiencePresence(session.id, "client-a", now);
    await store.touchAudiencePresence(session.id, "client-b", now - 2_000);
    await store.touchAudiencePresence(session.id, "stale-client", now - 16_000);

    expect((await store.getStats(session.id)).activeAudienceCount).toBe(2);

    const nextSession = await store.createSession();
    expect((await store.getStats(nextSession.id)).activeAudienceCount).toBe(0);
  });
});

describe("audience employee numbering", () => {
  it("keeps one stable number per browser and continues beyond 99 entrants", async () => {
    const store = getAudienceStore();
    const session = await store.createSession();
    const clientIds = Array.from({ length: 125 }, (_, index) =>
      "client-" + String(index + 1)
    );

    const numbers = await Promise.all(
      clientIds.map((clientId) =>
        store.getOrAssignAudienceNumber(session.id, clientId)
      )
    );

    expect(numbers).toEqual(
      Array.from({ length: 125 }, (_, index) => index + 1)
    );
    expect(
      await store.getOrAssignAudienceNumber(session.id, "client-1")
    ).toBe(1);
    expect(
      await store.getOrAssignAudienceNumber(session.id, "client-100")
    ).toBe(100);

    const nextSession = await store.createSession();
    expect(
      await store.getOrAssignAudienceNumber(nextSession.id, "client-1")
    ).toBe(1);
  });
});
