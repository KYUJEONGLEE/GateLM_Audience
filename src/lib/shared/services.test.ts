import { describe, expect, it } from "vitest";

import {
  AUDIENCE_SERVICES,
  getAudienceFixture,
  pickRandomFixture
} from "@/lib/shared/services";

describe("audience service fixtures", () => {
  it("provides ten complete, uniquely identified requests for every service", () => {
    const fixtureIds = new Set<string>();
    const workIds = new Set<string>();

    expect(AUDIENCE_SERVICES).toHaveLength(6);
    for (const service of AUDIENCE_SERVICES) {
      expect(service.fixtures).toHaveLength(10);
      for (const fixture of service.fixtures) {
        expect(fixture.id).toMatch(new RegExp(`^${service.id}-\\d{2}$`));
        expect(fixture.workId).toMatch(/^[A-Z_]+_\d{3}$/);
        expect(fixture.prompt).toContain(`[WORK_ID:${fixture.workId}]`);
        expect(fixture.requestLabel.length).toBeGreaterThan(4);
        expect(fixture.requestText.length).toBeGreaterThan(80);
        expect(fixture.prompt.length).toBeGreaterThan(120);
        expect(fixture.fixtureResponse.length).toBeGreaterThan(30);
        expect(fixtureIds.has(fixture.id)).toBe(false);
        expect(workIds.has(fixture.workId)).toBe(false);
        fixtureIds.add(fixture.id);
        workIds.add(fixture.workId);
      }
    }

    expect(fixtureIds.size).toBe(60);
    expect(workIds.size).toBe(60);
  });

  it("keeps every translation request explicit about the source content", () => {
    const translation = AUDIENCE_SERVICES.find(
      (service) => service.id === "email-translation"
    )!;

    for (const fixture of translation.fixtures) {
      expect(fixture.requestText).toContain("번역할 원문:");
      expect(fixture.prompt).toContain("원문:");
      expect(fixture.prompt).toContain("영어");
    }
  });

  it("resolves fixtures only inside the selected service allowlist", () => {
    const customerReply = AUDIENCE_SERVICES[0];

    expect(getAudienceFixture(customerReply, "customer-reply-01")?.workId).toBe(
      "CUSTOMER_REPLY_001"
    );
    expect(getAudienceFixture(customerReply, "email-translation-01")).toBeUndefined();
  });

  it("selects a different fixture from the previous request", () => {
    const service = AUDIENCE_SERVICES[0];
    const previous = service.fixtures[0]!.id;

    expect(pickRandomFixture(service, previous, () => 0).id).not.toBe(previous);
    expect(pickRandomFixture(service, previous, () => 0.999999).id).not.toBe(previous);
  });
});
