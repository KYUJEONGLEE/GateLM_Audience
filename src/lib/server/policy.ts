import "server-only";

import { randomBytes } from "node:crypto";
import { z } from "zod";

import { getServerEnv } from "@/lib/server/env";

const detectorSchema = z.object({
  type: z.string().min(1),
  enabled: z.boolean(),
  action: z.string().min(1),
  placeholder: z.string()
});

const routingCellSchema = z.object({
  modelRefs: z.array(z.string().min(1)).min(1)
});

const routingDifficultySchema = z.object({
  simple: routingCellSchema,
  complex: routingCellSchema
});

const routingPolicySchema = z.object({
  mode: z.enum(["auto", "manual"]),
  routes: z.object({
    general: routingDifficultySchema,
    code: routingDifficultySchema,
    translation: routingDifficultySchema,
    summarization: routingDifficultySchema,
    reasoning: routingDifficultySchema
  })
});

const activeConfigSchema = z.object({
  rateLimit: z.object({ enabled: z.boolean(), limit: z.number().int().positive() }),
  budgetPolicy: z.object({
    enabled: z.boolean(),
    enforcementMode: z.enum(["warn", "block", "disabled"]),
    warningThresholdPercent: z.number().int().min(0).max(100),
    restrictHighQualityOnBudgetRisk: z.boolean().optional()
  }),
  cachePolicy: z.object({
    enabled: z.boolean(),
    ttlSeconds: z.number().int().positive()
  }),
  promptCapturePolicy: z.object({
    enabled: z.boolean(),
    mode: z.enum(["disabled", "log_safe_full"]),
    maxChars: z.number().int().positive()
  }),
  responseCapturePolicy: z.object({
    enabled: z.boolean(),
    mode: z.enum(["disabled", "raw_full"]),
    maxChars: z.number().int().positive()
  }),
  routingPolicy: routingPolicySchema,
  safetyPolicy: z.object({ detectors: z.array(detectorSchema).min(1) }),
  models: z
    .array(
      z.object({
        provider: z.string().min(1),
        model: z.string().min(1),
        displayName: z.string().min(1),
        status: z.enum(["active", "disabled"]),
        contextWindowTokens: z.number().int().positive(),
        supportsStreaming: z.boolean(),
        supportsJsonMode: z.boolean()
      })
    )
    .min(1),
  pricingRules: z
    .array(
      z.object({
        provider: z.string().min(1),
        model: z.string().min(1),
        pricingVersion: z.string().min(1),
        promptTokenMicroUsd: z.number().int().nonnegative(),
        completionTokenMicroUsd: z.number().int().nonnegative()
      })
    )
    .min(1)
});

type ActiveConfig = z.infer<typeof activeConfigSchema>;

export type PolicyControlResult = {
  ok: boolean;
  active: boolean | null;
  code: "ok" | "not_configured" | "control_plane_error" | "verification_failed";
};

export interface PolicyAdapter {
  readState(): Promise<PolicyControlResult>;
  setState(enabled: boolean): Promise<PolicyControlResult>;
}

class FixturePolicyAdapter implements PolicyAdapter {
  async readState(): Promise<PolicyControlResult> {
    return { ok: true, active: null, code: "ok" };
  }

  async setState(enabled: boolean): Promise<PolicyControlResult> {
    return { ok: true, active: enabled, code: "ok" };
  }
}

class ControlPlanePolicyAdapter implements PolicyAdapter {
  async readState(): Promise<PolicyControlResult> {
    const active = await this.fetchActiveConfig();
    if (!active) {
      return this.failure();
    }
    return { ok: true, active: active.rateLimit.enabled, code: "ok" };
  }

  async setState(enabled: boolean): Promise<PolicyControlResult> {
    const env = getServerEnv();
    if (!isConfigured(env)) {
      return { ok: false, active: null, code: "not_configured" };
    }

    const active = await this.fetchActiveConfig();
    if (!active) {
      return this.failure();
    }

    const stamp = `${Date.now()}_${randomBytes(4).toString("hex")}`;
    const draftConfigVersion = `audience_draft_${stamp}`;
    const draftResponse = await this.controlPlaneFetch("draft", {
      ...toDraft(active),
      configVersion: draftConfigVersion,
      effectiveAt: new Date().toISOString(),
      rateLimit: {
        enabled,
        limit: enabled ? env.GATELM_RATE_LIMIT_PER_MINUTE : active.rateLimit.limit
      },
      cachePolicy: {
        enabled: active.cachePolicy.enabled,
        ttlSeconds: active.cachePolicy.ttlSeconds
      }
    });
    if (!draftResponse.ok) {
      return this.failure();
    }

    const publishResponse = await this.controlPlaneFetch("publish", {
      configVersion: `audience_active_${stamp}`,
      draftConfigVersion,
      effectiveAt: new Date().toISOString()
    });
    if (!publishResponse.ok) {
      return this.failure();
    }

    const verified = activeConfigSchema.safeParse(publishResponse.payload);
    if (
      !verified.success ||
      verified.data.rateLimit.enabled !== enabled ||
      verified.data.cachePolicy.enabled !== active.cachePolicy.enabled
    ) {
      return { ok: false, active: null, code: "verification_failed" };
    }

    return { ok: true, active: enabled, code: "ok" };
  }

  private async fetchActiveConfig(): Promise<ActiveConfig | null> {
    const response = await this.controlPlaneFetch("active");
    if (!response.ok) return null;
    const parsed = activeConfigSchema.safeParse(response.payload);
    return parsed.success ? parsed.data : null;
  }

  private async controlPlaneFetch(
    action: "active" | "draft" | "publish",
    body?: unknown
  ): Promise<{ ok: boolean; payload: unknown }> {
    const env = getServerEnv();
    if (!isConfigured(env)) {
      return { ok: false, payload: null };
    }
    const suffix = action === "active" ? "active" : action;
    const url = new URL(
      `/admin/v1/applications/${encodeURIComponent(env.GATELM_APPLICATION_ID)}/runtime-config/${suffix}`,
      ensureTrailingSlash(env.GATELM_CONTROL_PLANE_BASE_URL)
    );

    try {
      const response = await fetch(url, {
        method: body === undefined ? "GET" : "POST",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
        headers: {
          Cookie: `gatelm_session=${encodeURIComponent(env.GATELM_CONTROL_PLANE_SESSION_TOKEN)}`,
          ...(body === undefined ? {} : { "Content-Type": "application/json" })
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) })
      });
      const text = await response.text();
      if (Buffer.byteLength(text, "utf8") > 1024 * 1024) {
        return { ok: false, payload: null };
      }
      let payload: unknown = null;
      try {
        payload = JSON.parse(text) as unknown;
      } catch {
        payload = null;
      }
      return { ok: response.ok, payload };
    } catch {
      return { ok: false, payload: null };
    }
  }

  private failure(): PolicyControlResult {
    const env = getServerEnv();
    return {
      ok: false,
      active: null,
      code: isConfigured(env) ? "control_plane_error" : "not_configured"
    };
  }
}

let policyAdapter: PolicyAdapter | undefined;

export function getPolicyAdapter(): PolicyAdapter {
  policyAdapter ??=
    getServerEnv().AUDIENCE_RUNTIME_MODE === "real"
      ? new ControlPlanePolicyAdapter()
      : new FixturePolicyAdapter();
  return policyAdapter;
}

export function resetPolicyAdapterForTests() {
  policyAdapter = undefined;
}

function isConfigured(env: ReturnType<typeof getServerEnv>): env is ReturnType<typeof getServerEnv> & {
  GATELM_APPLICATION_ID: string;
  GATELM_CONTROL_PLANE_BASE_URL: string;
  GATELM_CONTROL_PLANE_SESSION_TOKEN: string;
} {
  return Boolean(
    env.GATELM_APPLICATION_ID &&
      env.GATELM_CONTROL_PLANE_BASE_URL &&
      env.GATELM_CONTROL_PLANE_SESSION_TOKEN
  );
}

function toDraft(active: ActiveConfig) {
  return {
    budgetPolicy: active.budgetPolicy,
    cachePolicy: active.cachePolicy,
    promptCapturePolicy: active.promptCapturePolicy,
    responseCapturePolicy: active.responseCapturePolicy,
    rateLimit: active.rateLimit,
    routingPolicy: active.routingPolicy,
    safetyPolicy: { detectors: active.safetyPolicy.detectors },
    models: active.models,
    pricingRules: active.pricingRules
  };
}

function ensureTrailingSlash(value: string) {
  return value.endsWith("/") ? value : `${value}/`;
}
