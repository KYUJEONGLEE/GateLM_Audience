import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { GET } from "@/app/api/presenter/readiness/route";
import { createPresenterSession, PRESENTER_COOKIE_NAME } from "@/lib/server/auth";

describe("presenter readiness route", () => {
  it("requires presenter authentication", async () => {
    const response = await GET(
      new NextRequest("http://localhost:3100/api/presenter/readiness")
    );
    expect(response.status).toBe(401);
  });

  it("returns only configuration state and never returns secret values", async () => {
    process.env.APP_ORIGIN = "https://audience.example.test";
    process.env.GATELM_GATEWAY_BASE_URL = "https://gateway.example.test";
    process.env.GATELM_GATEWAY_API_KEY = "gateway-key-never-return-this-value";
    process.env.GATELM_CHART_GATEWAY_API_KEY =
      "chart-key-never-return-this-value";
    process.env.GATELM_SCHEDULE_GATEWAY_API_KEY =
      "schedule-key-never-return-this-value";
    process.env.REDIS_URL =
      "redis://default:redis-password-never-return-this-value@redis.example.test:6379";
    process.env.GATELM_CONTROL_PLANE_BASE_URL = "https://control.example.test";
    process.env.GATELM_CONTROL_PLANE_SESSION_TOKEN = "session-never-return-this-value";
    process.env.GATELM_APPLICATION_ID = "12272f8a-1202-42b9-9df4-51355f38444e";
    const presenter = createPresenterSession();
    const response = await GET(
      new NextRequest("http://localhost:3100/api/presenter/readiness", {
        headers: { Cookie: `${PRESENTER_COOKIE_NAME}=${presenter.token}` }
      })
    );
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(body).toContain('"liveAudienceReady":true');
    expect(body).toContain('"livePolicyControlReady":true');
    expect(body).toContain('"id":"gateway","ready":true,"configuredCount":4,"requiredCount":4');
    expect(body).toContain(
      '"id":"shared-state","ready":true,"configuredCount":1,"requiredCount":1'
    );
    for (const forbidden of [
      "gateway-key-never-return-this-value",
      "chart-key-never-return-this-value",
      "schedule-key-never-return-this-value",
      "redis-password-never-return-this-value",
      "session-never-return-this-value",
      "gateway.example.test",
      "redis.example.test",
      "control.example.test"
    ]) {
      expect(body).not.toContain(forbidden);
    }
  });

  it("reports Upstash readiness without returning its endpoint or token", async () => {
    process.env.REDIS_BACKEND = "upstash";
    process.env.UPSTASH_REDIS_REST_URL = "https://upstash-never-return.example.test";
    process.env.UPSTASH_REDIS_REST_TOKEN = "upstash-token-never-return-this-value";
    const presenter = createPresenterSession();
    const response = await GET(
      new NextRequest("http://localhost:3100/api/presenter/readiness", {
        headers: { Cookie: `${PRESENTER_COOKIE_NAME}=${presenter.token}` }
      })
    );
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(body).toContain(
      '"id":"shared-state","ready":true,"configuredCount":2,"requiredCount":2'
    );
    expect(body).not.toContain("upstash-never-return.example.test");
    expect(body).not.toContain("upstash-token-never-return-this-value");
  });
});
