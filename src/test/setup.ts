import { afterEach, beforeEach, vi } from "vitest";

import { resetEnvCacheForTests } from "@/lib/server/env";
import { resetGatewayAdapterForTests } from "@/lib/server/gateway";
import { resetPolicyAdapterForTests } from "@/lib/server/policy";
import { resetAudienceStoreForTests } from "@/lib/server/store";

const ORIGINAL_ENV = { ...process.env };

beforeEach(() => {
  process.env = {
    ...ORIGINAL_ENV,
    APP_ORIGIN: "http://localhost:3100",
    AUDIENCE_RUNTIME_MODE: "fixture",
    PRESENTER_SECRET: "unit-test-presenter-secret-at-least-32-characters"
  };
  resetEnvCacheForTests();
  resetGatewayAdapterForTests();
  resetPolicyAdapterForTests();
  resetAudienceStoreForTests();
});

afterEach(() => {
  vi.restoreAllMocks();
  process.env = { ...ORIGINAL_ENV };
});
