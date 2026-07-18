import "server-only";

import { resolveAppOrigin } from "@/lib/server/env";
import type { DeploymentReadiness, ReadinessGroup } from "@/lib/shared/readiness";

export function getDeploymentReadiness(): DeploymentReadiness {
  const gateway = group("gateway", [
    isSecureUrl(process.env.GATELM_GATEWAY_BASE_URL),
    isConfigured(process.env.GATELM_GATEWAY_API_KEY),
    isConfigured(process.env.GATELM_CHART_GATEWAY_API_KEY),
    isConfigured(process.env.GATELM_SCHEDULE_GATEWAY_API_KEY)
  ]);
  const sharedState =
    process.env.REDIS_BACKEND === "upstash"
      ? group("shared-state", [
          isSecureUrl(process.env.UPSTASH_REDIS_REST_URL),
          isConfigured(process.env.UPSTASH_REDIS_REST_TOKEN)
        ])
      : group("shared-state", [isRedisUrl(process.env.REDIS_URL)]);
  const policyControl = group("policy-control", [
    isSecureUrl(process.env.GATELM_CONTROL_PLANE_BASE_URL),
    isConfigured(process.env.GATELM_CONTROL_PLANE_SESSION_TOKEN),
    isUuid(process.env.GATELM_APPLICATION_ID)
  ]);
  const deploymentOrigin = group("deployment-origin", [
    isSecureUrl(
      resolveAppOrigin({
        APP_ORIGIN: process.env.APP_ORIGIN,
        VERCEL_ENV: process.env.VERCEL_ENV,
        VERCEL_PROJECT_PRODUCTION_URL: process.env.VERCEL_PROJECT_PRODUCTION_URL,
        VERCEL_URL: process.env.VERCEL_URL
      })
    ),
    isConfigured(process.env.PRESENTER_SECRET)
  ]);

  return {
    runtimeMode: process.env.AUDIENCE_RUNTIME_MODE === "real" ? "real" : "fixture",
    liveAudienceReady: gateway.ready && sharedState.ready && deploymentOrigin.ready,
    livePolicyControlReady: policyControl.ready,
    groups: [gateway, sharedState, policyControl, deploymentOrigin]
  };
}

function group(id: ReadinessGroup["id"], checks: boolean[]): ReadinessGroup {
  const configuredCount = checks.filter(Boolean).length;
  return {
    id,
    ready: configuredCount === checks.length,
    configuredCount,
    requiredCount: checks.length
  };
}

function isConfigured(value: string | undefined) {
  return Boolean(value?.trim());
}

function isSecureUrl(value: string | undefined) {
  if (!value) return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function isRedisUrl(value: string | undefined) {
  if (!value) return false;
  try {
    return ["redis:", "rediss:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function isUuid(value: string | undefined) {
  return Boolean(
    value &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  );
}
