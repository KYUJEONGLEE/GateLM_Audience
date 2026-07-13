import type { RuntimeMode } from "@/lib/shared/types";

export const READINESS_GROUP_IDS = [
  "gateway",
  "shared-state",
  "policy-control",
  "deployment-origin"
] as const;

export type ReadinessGroupId = (typeof READINESS_GROUP_IDS)[number];

export type ReadinessGroup = {
  id: ReadinessGroupId;
  ready: boolean;
  configuredCount: number;
  requiredCount: number;
};

export type DeploymentReadiness = {
  runtimeMode: RuntimeMode;
  liveAudienceReady: boolean;
  livePolicyControlReady: boolean;
  groups: ReadinessGroup[];
};
