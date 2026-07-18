import "server-only";

import { z } from "zod";

const optionalUrl = z.string().url().optional();
const optionalVercelHost = z
  .string()
  .min(1)
  .max(253)
  .regex(/^[a-z0-9.-]+$/i)
  .optional();

const envSchema = z.object({
  APP_ORIGIN: optionalUrl,
  AUDIENCE_RUNTIME_MODE: z.enum(["fixture", "real"]).default("fixture"),
  GATELM_APPLICATION_ID: z.string().uuid().optional(),
  GATELM_CONTROL_PLANE_BASE_URL: optionalUrl,
  GATELM_CONTROL_PLANE_SESSION_TOKEN: z.string().min(20).optional(),
  GATELM_GATEWAY_APP_TOKEN: z.string().min(12).optional(),
  GATELM_GATEWAY_API_KEY: z.string().min(12).optional(),
  GATELM_CHART_GATEWAY_API_KEY: z.string().min(12).optional(),
  GATELM_SCHEDULE_GATEWAY_API_KEY: z.string().min(12).optional(),
  GATELM_GATEWAY_BASE_URL: optionalUrl,
  GATELM_GATEWAY_MODEL: z.string().min(1).max(120).default("auto"),
  GATELM_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).max(100000).default(20),
  PRESENTER_SECRET: z.string().min(32).optional(),
  REDIS_BACKEND: z.enum(["tcp", "upstash"]).default("tcp"),
  REDIS_URL: z.string().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().optional(),
  UPSTASH_REDIS_REST_URL: z.string().optional(),
  VERCEL_ENV: z.enum(["production", "preview", "development"]).optional(),
  VERCEL_PROJECT_PRODUCTION_URL: optionalVercelHost,
  VERCEL_URL: optionalVercelHost
});

export type ServerEnv = z.infer<typeof envSchema>;

let cachedEnv: ServerEnv | undefined;

export function getServerEnv(): ServerEnv {
  if (cachedEnv) {
    return cachedEnv;
  }

  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error("Server environment configuration is invalid.");
  }

  validateModeRequirements(parsed.data);
  cachedEnv = parsed.data;
  return cachedEnv;
}

export function requirePresenterSecret(): string {
  const secret = getServerEnv().PRESENTER_SECRET;
  if (!secret) {
    throw new Error("Presenter authentication is not configured.");
  }
  return secret;
}

type AppOriginEnvironment = {
  APP_ORIGIN?: string;
  VERCEL_ENV?: string;
  VERCEL_PROJECT_PRODUCTION_URL?: string;
  VERCEL_URL?: string;
};

export function resolveAppOrigin(env: AppOriginEnvironment): string | undefined {
  if (env.APP_ORIGIN) {
    try {
      return new URL(env.APP_ORIGIN).origin;
    } catch {
      return undefined;
    }
  }

  const vercelHost =
    env.VERCEL_ENV === "production"
      ? env.VERCEL_PROJECT_PRODUCTION_URL
      : env.VERCEL_URL;
  if (!vercelHost || !/^[a-z0-9.-]{1,253}$/i.test(vercelHost)) {
    return undefined;
  }
  return `https://${vercelHost}`;
}

function validateModeRequirements(env: ServerEnv) {
  if (env.AUDIENCE_RUNTIME_MODE !== "real") {
    return;
  }

  const redisRequirements =
    env.REDIS_BACKEND === "upstash"
      ? [
          ["UPSTASH_REDIS_REST_URL", env.UPSTASH_REDIS_REST_URL],
          ["UPSTASH_REDIS_REST_TOKEN", env.UPSTASH_REDIS_REST_TOKEN]
        ]
      : [["REDIS_URL", env.REDIS_URL]];
  const missing = [
    ["APP_ORIGIN", resolveAppOrigin(env)],
    ["GATELM_GATEWAY_BASE_URL", env.GATELM_GATEWAY_BASE_URL],
    ["GATELM_GATEWAY_API_KEY", env.GATELM_GATEWAY_API_KEY],
    ["PRESENTER_SECRET", env.PRESENTER_SECRET],
    ...redisRequirements
  ].filter(([, value]) => !value);

  if (missing.length > 0) {
    throw new Error("Real mode server configuration is incomplete.");
  }

  if (
    env.REDIS_BACKEND === "upstash"
      ? !hasProtocol(env.UPSTASH_REDIS_REST_URL!, ["https:"]) ||
        env.UPSTASH_REDIS_REST_TOKEN!.length < 12
      : !hasProtocol(env.REDIS_URL!, ["redis:", "rediss:"])
  ) {
    throw new Error("Server environment configuration is invalid.");
  }

  if (process.env.NODE_ENV === "production") {
    for (const url of [
      resolveAppOrigin(env),
      env.GATELM_GATEWAY_BASE_URL,
      env.GATELM_CONTROL_PLANE_BASE_URL
    ]) {
      if (url && new URL(url).protocol !== "https:") {
        throw new Error("Production service URLs must use HTTPS.");
      }
    }
  }
}

function hasProtocol(value: string, protocols: string[]) {
  try {
    return protocols.includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

export function resetEnvCacheForTests() {
  cachedEnv = undefined;
}
