import { describe, expect, it } from "vitest";

import { formatAudienceEmployeeId } from "@/lib/server/audience-identity";

describe("audience employee identity", () => {
  it.each([
    [1, "사원01"],
    [9, "사원09"],
    [10, "사원10"],
    [99, "사원99"],
    [100, "사원100"]
  ])("formats sequence %i without a participant cap", (sequence, expected) => {
    expect(formatAudienceEmployeeId(sequence)).toBe(expected);
  });

  it("rejects invalid sequences", () => {
    expect(() => formatAudienceEmployeeId(0)).toThrow();
    expect(() => formatAudienceEmployeeId(1.5)).toThrow();
  });
});
