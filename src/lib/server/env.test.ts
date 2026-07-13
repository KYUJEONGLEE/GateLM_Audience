import { describe, expect, it } from "vitest";

import { getServerEnv, resetEnvCacheForTests, resolveAppOrigin } from "@/lib/server/env";

describe("Redis backend environment validation", () => {
  it("requires REDIS_URL only for the TCP backend", () => {
    setBaseRealEnvironment();
    process.env.REDIS_BACKEND = "tcp";
    process.env.REDIS_URL = "redis://127.0.0.1:6381";
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    resetEnvCacheForTests();

    expect(getServerEnv()).toMatchObject({
      REDIS_BACKEND: "tcp",
      REDIS_URL: "redis://127.0.0.1:6381"
    });
  });

  it("requires REST URL and token only for the Upstash backend", () => {
    setBaseRealEnvironment();
    process.env.REDIS_BACKEND = "upstash";
    delete process.env.REDIS_URL;
    process.env.UPSTASH_REDIS_REST_URL = "https://redis.example.test";
    process.env.UPSTASH_REDIS_REST_TOKEN = "upstash-test-token-placeholder";
    resetEnvCacheForTests();

    expect(getServerEnv()).toMatchObject({
      REDIS_BACKEND: "upstash",
      UPSTASH_REDIS_REST_URL: "https://redis.example.test"
    });
  });

  it("fails closed when the selected Upstash backend is incomplete", () => {
    setBaseRealEnvironment();
    process.env.REDIS_BACKEND = "upstash";
    delete process.env.REDIS_URL;
    process.env.UPSTASH_REDIS_REST_URL = "https://redis.example.test";
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    resetEnvCacheForTests();

    expect(() => getServerEnv()).toThrow("Real mode server configuration is incomplete.");
  });

  it("ignores unused backend placeholders but rejects an invalid selected URL", () => {
    setBaseRealEnvironment();
    process.env.REDIS_BACKEND = "tcp";
    process.env.REDIS_URL = "redis://127.0.0.1:6381";
    process.env.UPSTASH_REDIS_REST_URL = "<unused-upstash-placeholder>";
    process.env.UPSTASH_REDIS_REST_TOKEN = "<unused-token-placeholder>";
    resetEnvCacheForTests();
    expect(getServerEnv().REDIS_BACKEND).toBe("tcp");

    process.env.REDIS_URL = "https://not-a-redis-endpoint.example.test";
    resetEnvCacheForTests();
    expect(() => getServerEnv()).toThrow("Server environment configuration is invalid.");
  });

  it("uses the generated Vercel URL for preview origin checks", () => {
    setBaseRealEnvironment();
    delete process.env.APP_ORIGIN;
    process.env.VERCEL_ENV = "preview";
    process.env.VERCEL_URL = "gatelm-audience-preview.vercel.app";
    process.env.REDIS_BACKEND = "tcp";
    process.env.REDIS_URL = "redis://127.0.0.1:6381";
    resetEnvCacheForTests();

    const env = getServerEnv();
    expect(resolveAppOrigin(env)).toBe("https://gatelm-audience-preview.vercel.app");
  });

  it("uses the stable project URL for production origin checks", () => {
    expect(
      resolveAppOrigin({
        VERCEL_ENV: "production",
        VERCEL_PROJECT_PRODUCTION_URL: "gatelm-audience.vercel.app",
        VERCEL_URL: "gatelm-audience-build.vercel.app"
      })
    ).toBe("https://gatelm-audience.vercel.app");
  });
});

function setBaseRealEnvironment() {
  process.env.AUDIENCE_RUNTIME_MODE = "real";
  process.env.APP_ORIGIN = "http://localhost:3100";
  process.env.GATELM_GATEWAY_BASE_URL = "https://gateway.example.test";
  process.env.GATELM_GATEWAY_API_KEY = "gateway-key-test-placeholder";
  process.env.PRESENTER_SECRET = "unit-test-presenter-secret-at-least-32-characters";
}
