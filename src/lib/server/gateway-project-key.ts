import "server-only";

import type { ServerEnv } from "@/lib/server/env";
import type { ServiceId } from "@/lib/shared/types";

type GatewayProjectKeyEnvironment = Pick<
  ServerEnv,
  | "GATELM_GATEWAY_API_KEY"
  | "GATELM_CHART_GATEWAY_API_KEY"
  | "GATELM_SCHEDULE_GATEWAY_API_KEY"
>;

export function getGatewayProjectApiKey(
  serviceId: ServiceId,
  env: GatewayProjectKeyEnvironment
): string {
  const apiKey =
    serviceId === "meeting-summary"
      ? env.GATELM_CHART_GATEWAY_API_KEY
      : serviceId === "email-translation"
        ? env.GATELM_SCHEDULE_GATEWAY_API_KEY
        : env.GATELM_GATEWAY_API_KEY;

  if (!apiKey) {
    throw new Error(
      "The selected service's Gateway Project API key is not configured."
    );
  }
  return apiKey;
}
