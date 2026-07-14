import { describe, expect, it } from "vitest";

import { emptyStatsSnapshot, getOperationalState, type SessionRecord } from "@/lib/shared/types";

const session: SessionRecord = {
  id: "f031a953-6601-4a06-9545-9e66f52d76bd",
  code: "ABC234",
  access: "OPEN",
  challengeActive: true,
  emergencyStopped: false,
  rateLimitActive: false,
  createdAt: "2026-07-13T00:00:00.000Z",
  updatedAt: "2026-07-13T00:00:00.000Z"
};

describe("session state", () => {
  it("derives OPEN, RATE LIMIT ACTIVE, and CLOSED without ambiguous overlap", () => {
    expect(getOperationalState(session)).toBe("OPEN");
    expect(getOperationalState({ ...session, rateLimitActive: true })).toBe("RATE_LIMIT_ACTIVE");
    expect(getOperationalState({ ...session, access: "CLOSED", rateLimitActive: true })).toBe("CLOSED");
    expect(getOperationalState({ ...session, emergencyStopped: true })).toBe("CLOSED");
  });

  it("creates independent zero counters for every service", () => {
    const stats = emptyStatsSnapshot();
    expect(stats.activeAudienceCount).toBe(0);
    stats.byService["customer-reply"].total = 1;
    expect(stats.byService["meeting-summary"].total).toBe(0);
  });
});
