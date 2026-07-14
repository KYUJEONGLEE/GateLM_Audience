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
