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
  return (
    <span className="mode-pill" data-mode={mode}>
      {mode === "fixture" ? "DEV FIXTURE MODE" : "LIVE GATELM"}
    </span>
  );
}
