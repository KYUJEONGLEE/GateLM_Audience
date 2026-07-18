import { describe, expect, it } from "vitest";

import { getGatewayProjectApiKey } from "@/lib/server/gateway-project-key";

const env = {
  GATELM_GATEWAY_API_KEY: "chat-project-key",
  GATELM_CHART_GATEWAY_API_KEY: "chart-project-key",
  GATELM_SCHEDULE_GATEWAY_API_KEY: "schedule-project-key"
};

describe("Gateway Project API key selection", () => {
  it("maps each audience experience to its own Project key", () => {
    expect(getGatewayProjectApiKey("customer-reply", env)).toBe(
      "chat-project-key"
    );
    expect(getGatewayProjectApiKey("meeting-summary", env)).toBe(
      "chart-project-key"
    );
    expect(getGatewayProjectApiKey("email-translation", env)).toBe(
      "schedule-project-key"
    );
  });

  it("fails closed when a selected Project key is missing", () => {
    expect(() =>
      getGatewayProjectApiKey("meeting-summary", {
        ...env,
        GATELM_CHART_GATEWAY_API_KEY: undefined
      })
    ).toThrow("Gateway Project API key is not configured");
  });
});
