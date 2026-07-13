import { Circle } from "lucide-react";

import type { OperationalState, RuntimeMode } from "@/lib/shared/types";

const STATE_LABELS: Record<OperationalState, string> = {
  OPEN: "OPEN",
  RATE_LIMIT_ACTIVE: "RATE LIMIT ACTIVE",
  CLOSED: "CLOSED"
};

export function StatusPill({ state }: { state: OperationalState }) {
  return (
    <span className="status-pill" data-state={state}>
      <Circle aria-hidden="true" size={8} fill="currentColor" />
      {STATE_LABELS[state]}
    </span>
  );
}

export function RuntimeModePill({ mode }: { mode: RuntimeMode }) {
  const isFixture = mode === "fixture";

  return (
    <span className="mode-pill" data-mode={mode}>
      <span className="mode-label-full">
        {isFixture ? "DEV FIXTURE MODE" : "LIVE GATELM"}
      </span>
      <span className="mode-label-compact">
        {isFixture ? "FIXTURE" : "LIVE"}
      </span>
    </span>
  );
}
