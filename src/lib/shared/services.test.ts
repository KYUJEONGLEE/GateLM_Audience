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
      expect(service.category.length).toBeGreaterThan(3);
      expect(service.actionLabel.length).toBeGreaterThan(3);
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

  it("keeps a three-to-three mix of business and everyday AI services", () => {
    expect(AUDIENCE_SERVICES.map((service) => service.id)).toEqual([
      "customer-reply",
      "meeting-summary",
      "email-translation",
      "daily-fortune",
      "recipe-recommender",
      "smart-completion"
    ]);

    expect(AUDIENCE_SERVICES.slice(0, 3).every((service) =>
      ["customer-reply", "meeting-summary", "email-translation"].includes(service.id)
    )).toBe(true);
    expect(AUDIENCE_SERVICES.slice(3).every((service) =>
      ["daily-fortune", "recipe-recommender", "smart-completion"].includes(service.id)
    )).toBe(true);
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

  it("keeps everyday service prompts bounded and specific", () => {
    const fortune = AUDIENCE_SERVICES.find((service) => service.id === "daily-fortune")!;
    const recipes = AUDIENCE_SERVICES.find(
      (service) => service.id === "recipe-recommender"
    )!;
    const completions = AUDIENCE_SERVICES.find(
      (service) => service.id === "smart-completion"
    )!;

    for (const fixture of fortune.fixtures) {
      expect(fixture.prompt).toContain("재미로 보는");
      expect(fixture.prompt).not.toMatch(/보장하세요|확정하세요/);
    }
    for (const fixture of recipes.fixtures) {
      expect(fixture.prompt).toContain("조리");
      expect(fixture.prompt).toContain("분");
    }
    for (const fixture of completions.fixtures) {
      expect(fixture.requestText).toContain("시작 문장:");
      expect(fixture.prompt).toContain("자동완성");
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
