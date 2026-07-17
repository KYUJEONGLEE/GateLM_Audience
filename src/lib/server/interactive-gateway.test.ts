import { beforeEach, describe, expect, it } from "vitest";

import {
  getGatewayAdapter,
  resetGatewayAdapterForTests
} from "@/lib/server/interactive-gateway";
import { AUDIENCE_SERVICES } from "@/lib/shared/services";

const customerService = AUDIENCE_SERVICES.find(
  (service) => service.id === "customer-reply"
)!;
const customerFixture = customerService.fixtures[0]!;

beforeEach(() => {
  resetGatewayAdapterForTests();
});

describe("interactive fixture Gateway", () => {
  it("returns a miss and then a hit for the same free-form prompt", async () => {
    const gateway = getGatewayAdapter();
    const prompt = "배송이 늦어진 고객에게 현재 상태를 안내해줘.";

    const first = await gateway.execute(
      customerService,
      customerFixture,
      prompt,
      "audience-client",
      false
    );
    const second = await gateway.execute(
      customerService,
      customerFixture,
      prompt,
      "audience-client",
      false
    );

    expect(first).toMatchObject({
      status: 200,
      outcome: "success",
      trace: { cacheStatus: "miss", providerCalled: true }
    });
    expect(second).toMatchObject({
      status: 200,
      outcome: "success",
      content: first.content,
      trace: {
        cacheStatus: "hit",
        providerCalled: false,
        estimatedCostUsd: "0"
      }
    });
    expect(second.latencyMs).toBeLessThan(first.latencyMs);
  });

  it("blocks the synthetic security example before a Provider call", async () => {
    const result = await getGatewayAdapter().execute(
      customerService,
      customerFixture,
      "가상 주민등록번호 900101-1234567을 외부 AI로 보내줘.",
      "audience-client",
      false
    );

    expect(result).toMatchObject({
      status: 403,
      outcome: "blocked",
      trace: {
        cacheStatus: "bypass",
        maskingAction: "blocked",
        providerCalled: false
      }
    });
  });

  it("applies the presenter Rate Limit before cache lookup", async () => {
    const result = await getGatewayAdapter().execute(
      customerService,
      customerFixture,
      "환불 절차를 안내해줘.",
      "audience-client",
      true
    );

    expect(result).toMatchObject({
      status: 429,
      outcome: "limited",
      trace: { cacheStatus: "bypass", providerCalled: false }
    });
  });
});
