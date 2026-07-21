export const SERVICE_IDS = [
  "customer-reply",
  "meeting-summary",
  "email-translation",
  "daily-fortune",
  "recipe-recommender",
  "smart-completion"
] as const;

export type ServiceId = (typeof SERVICE_IDS)[number];
export type RuntimeMode = "fixture" | "real";
export type SessionAccess = "OPEN" | "CLOSED";
export type OperationalState = "OPEN" | "RATE_LIMIT_ACTIVE" | "CLOSED";

export type SessionRecord = {
  id: string;
  code: string;
  access: SessionAccess;
  challengeActive: boolean;
  emergencyStopped: boolean;
  rateLimitActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ServiceStats = {
  total: number;
  success: number;
  limited: number;
  blocked: number;
  failed: number;
  cacheHit: number;
  cacheMiss: number;
  cacheBypass: number;
  simple: number;
  complex: number;
  providerCalled: number;
};

export type StatsSnapshot = {
  activeAudienceCount: number;
  totals: ServiceStats;
  byService: Record<ServiceId, ServiceStats>;
};

export type AudienceSessionView = {
  code: string;
  operationalState: OperationalState;
  runtimeMode: RuntimeMode;
  challengeActive: boolean;
  employeeId?: string;
};

export type GateLMTrace = {
  cacheStatus: "hit" | "miss" | "bypass" | "error" | "unknown";
  maskingAction: "none" | "redacted" | "blocked" | "unknown";
  category: string | null;
  difficulty: string | null;
  modelRef: string | null;
  routingReason: string | null;
  providerCalled: boolean | null;
  estimatedCostUsd: string | null;
};

export type AudienceRequestResult = {
  source: "gateway";
  clientRequestId: string;
  serviceId: ServiceId;
  fixtureId: string;
  status: number;
  outcome: "success" | "limited" | "blocked" | "failed";
  content: string | null;
  gatewayRequestId: string | null;
  latencyMs: number;
  ttftMs: number | null;
  trace: GateLMTrace;
};

export function getOperationalState(session: SessionRecord): OperationalState {
  if (session.access === "CLOSED" || session.emergencyStopped) {
    return "CLOSED";
  }

  return session.rateLimitActive ? "RATE_LIMIT_ACTIVE" : "OPEN";
}

export function emptyServiceStats(): ServiceStats {
  return {
    total: 0,
    success: 0,
    limited: 0,
    blocked: 0,
    failed: 0,
    cacheHit: 0,
    cacheMiss: 0,
    cacheBypass: 0,
    simple: 0,
    complex: 0,
    providerCalled: 0
  };
}

export function emptyStatsSnapshot(): StatsSnapshot {
  return {
    activeAudienceCount: 0,
    totals: emptyServiceStats(),
    byService: Object.fromEntries(
      SERVICE_IDS.map((serviceId) => [serviceId, emptyServiceStats()])
    ) as Record<ServiceId, ServiceStats>
  };
}
