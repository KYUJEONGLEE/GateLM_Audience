"use client";

import Image from "next/image";
import QRCode from "qrcode";
import {
  Ban,
  CheckCircle2,
  CircleCheck,
  CircleDashed,
  Copy,
  Database,
  ExternalLink,
  Gauge,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  LogOut,
  OctagonAlert,
  Pause,
  Play,
  Plus,
  Radio,
  ShieldCheck,
  SlidersHorizontal,
  Server,
  TimerReset,
  UsersRound,
  XCircle
} from "lucide-react";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";

import { RuntimeModePill, StatusPill } from "@/components/status-pill";
import type { DeploymentReadiness, ReadinessGroupId } from "@/lib/shared/readiness";
import { AUDIENCE_SERVICES } from "@/lib/shared/services";
import {
  emptyStatsSnapshot,
  getOperationalState,
  type RuntimeMode,
  type SessionRecord,
  type StatsSnapshot
} from "@/lib/shared/types";

const CSRF_HEADER = "x-gatelm-audience-csrf";

type AuthPayload = {
  authenticated: boolean;
  csrfToken: string | null;
  runtimeMode: RuntimeMode;
};

type ControlAction =
  | "open"
  | "close"
  | "challenge-start"
  | "challenge-end"
  | "rate-limit-enable"
  | "rate-limit-disable"
  | "emergency-stop";

export function PresenterClient() {
  const [authState, setAuthState] = useState<"loading" | "signed-out" | "signed-in">("loading");
  const [runtimeMode, setRuntimeMode] = useState<RuntimeMode>("fixture");
  const [csrfToken, setCsrfToken] = useState<string | null>(null);
  const [secret, setSecret] = useState("");
  const [session, setSession] = useState<SessionRecord | null>(null);
  const [stats, setStats] = useState<StatsSnapshot>(emptyStatsSnapshot());
  const [readiness, setReadiness] = useState<DeploymentReadiness | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "danger" | "success"; text: string } | null>(null);

  const joinUrl = useMemo(
    () => (session && typeof window !== "undefined" ? `${window.location.origin}/join/${session.code}` : null),
    [session]
  );

  const applySessionPayload = useCallback(async (payload: { session?: SessionRecord | null; stats?: StatsSnapshot | null }) => {
    const nextSession = payload.session ?? null;
    setSession(nextSession);
    setStats(payload.stats ?? emptyStatsSnapshot());
    if (nextSession) {
      const url = `${window.location.origin}/join/${nextSession.code}`;
      setQrDataUrl(
        await QRCode.toDataURL(url, {
          errorCorrectionLevel: "M",
          margin: 2,
          width: 320,
          color: { dark: "#132b2d", light: "#ffffff" }
        })
      );
    } else {
      setQrDataUrl(null);
    }
  }, []);

  const loadSession = useCallback(async () => {
    const response = await fetch("/api/presenter/session", { cache: "no-store" });
    if (response.status === 401) {
      setAuthState("signed-out");
      setCsrfToken(null);
      return;
    }
    const payload = (await response.json()) as { session?: SessionRecord | null; stats?: StatsSnapshot | null };
    if (response.ok) {
      await applySessionPayload(payload);
    }
  }, [applySessionPayload]);

  const loadReadiness = useCallback(async () => {
    const response = await fetch("/api/presenter/readiness", { cache: "no-store" });
    if (!response.ok) return;
    const payload = (await response.json()) as { readiness?: DeploymentReadiness };
    if (payload.readiness) setReadiness(payload.readiness);
  }, []);

  const bootstrap = useCallback(async () => {
    try {
      const response = await fetch("/api/presenter/auth", { cache: "no-store" });
      const payload = (await response.json()) as AuthPayload;
      setRuntimeMode(payload.runtimeMode);
      setCsrfToken(payload.csrfToken);
      setAuthState(payload.authenticated ? "signed-in" : "signed-out");
      if (payload.authenticated) {
        await Promise.all([loadSession(), loadReadiness()]);
      }
    } catch {
      setAuthState("signed-out");
      setMessage({ tone: "danger", text: "발표자 콘솔에 연결할 수 없습니다." });
    }
  }, [loadReadiness, loadSession]);

  const refreshStats = useCallback(async () => {
    if (!session) return;
    try {
      const response = await fetch(
        `/api/presenter/stats?sessionId=${encodeURIComponent(session.id)}`,
        { cache: "no-store" }
      );
      if (response.status === 401) {
        setAuthState("signed-out");
        return;
      }
      const payload = (await response.json()) as { session?: SessionRecord; stats?: StatsSnapshot };
      if (response.ok && payload.session && payload.stats) {
        setSession(payload.session);
        setStats(payload.stats);
      }
    } catch {
      // Preserve the last confirmed counters while the next poll retries.
    }
  }, [session]);

  useEffect(() => {
    const timer = window.setTimeout(() => void bootstrap(), 0);
    return () => window.clearTimeout(timer);
  }, [bootstrap]);

  useEffect(() => {
    if (authState !== "signed-in" || !session) return;
    const interval = window.setInterval(() => void refreshStats(), 1_500);
    return () => window.clearInterval(interval);
  }, [authState, refreshStats, session]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusyAction("login");
    setMessage(null);
    try {
      const response = await fetch("/api/presenter/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret })
      });
      const payload = (await response.json()) as AuthPayload & { error?: { message: string } };
      if (!response.ok) {
        setMessage({ tone: "danger", text: payload.error?.message ?? "발표자 인증에 실패했습니다." });
        return;
      }
      setSecret("");
      setRuntimeMode(payload.runtimeMode);
      setCsrfToken(payload.csrfToken);
      setAuthState("signed-in");
      await Promise.all([loadSession(), loadReadiness()]);
    } catch {
      setMessage({ tone: "danger", text: "발표자 콘솔에 연결할 수 없습니다." });
    } finally {
      setBusyAction(null);
    }
  }

  async function logout() {
    if (!csrfToken) return;
    setBusyAction("logout");
    await fetch("/api/presenter/auth", {
      method: "DELETE",
      headers: { [CSRF_HEADER]: csrfToken }
    }).catch(() => undefined);
    setAuthState("signed-out");
    setCsrfToken(null);
    setSession(null);
    setReadiness(null);
    setBusyAction(null);
  }

  async function createSession() {
    if (!csrfToken) return;
    setBusyAction("create");
    setMessage(null);
    try {
      const response = await fetch("/api/presenter/session", {
        method: "POST",
        headers: { [CSRF_HEADER]: csrfToken }
      });
      const payload = (await response.json()) as {
        session?: SessionRecord;
        stats?: StatsSnapshot;
        policy?: { ok: boolean; code: string };
        error?: { message: string };
      };
      if (!response.ok || !payload.session) {
        setMessage({ tone: "danger", text: payload.error?.message ?? "세션을 만들지 못했습니다." });
        return;
      }
      await applySessionPayload(payload);
      if (runtimeMode === "real" && payload.policy && !payload.policy.ok) {
        setMessage({ tone: "danger", text: "세션은 생성됐지만 현재 GateLM 정책 상태를 확인하지 못했습니다." });
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function control(action: ControlAction) {
    if (!csrfToken || !session || busyAction) return;
    setBusyAction(action);
    setMessage(null);
    try {
      const response = await fetch("/api/presenter/control", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          [CSRF_HEADER]: csrfToken
        },
        body: JSON.stringify({ action, sessionId: session.id })
      });
      const payload = (await response.json()) as {
        session?: SessionRecord;
        stats?: StatsSnapshot;
        error?: { message: string };
      };
      if (!response.ok || !payload.session) {
        setMessage({ tone: "danger", text: payload.error?.message ?? "제어 요청에 실패했습니다." });
        return;
      }
      setSession(payload.session);
      setStats(payload.stats ?? stats);
      if (action.startsWith("rate-limit")) {
        setMessage({
          tone: "success",
          text: action === "rate-limit-enable" ? "GateLM Rate Limit 정책이 활성화됐습니다." : "GateLM Rate Limit 정책이 해제됐습니다."
        });
      }
    } catch {
      setMessage({ tone: "danger", text: "제어 요청에 연결할 수 없습니다." });
    } finally {
      setBusyAction(null);
    }
  }

  if (authState === "loading") {
    return (
      <main className="centered-state"><LoaderCircle className="spin" size={26} /><span>발표자 콘솔 확인 중</span></main>
    );
  }

  if (authState === "signed-out") {
    return (
      <main className="presenter-login-shell">
        <section className="presenter-login-panel">
          <div className="product-mark"><ShieldCheck size={19} /> GateLM</div>
          <h1>발표자 콘솔</h1>
          <p>참여 세션과 GateLM 정책을 관리합니다.</p>
          <form onSubmit={login}>
            <input
              aria-hidden="true"
              autoComplete="username"
              className="visually-hidden-input"
              name="username"
              readOnly
              tabIndex={-1}
              type="text"
              value="presenter"
            />
            <label htmlFor="presenter-secret">Presenter secret</label>
            <div className="secret-input-wrap">
              <LockKeyhole aria-hidden="true" size={18} />
              <input
                autoComplete="current-password"
                id="presenter-secret"
                onChange={(event) => setSecret(event.target.value)}
                type="password"
                value={secret}
              />
            </div>
            <button className="primary-action" disabled={!secret || busyAction === "login"} type="submit">
              {busyAction === "login" ? <LoaderCircle className="spin" size={19} /> : <ShieldCheck size={19} />}
              인증하기
            </button>
          </form>
          {message && <div className="inline-message" data-tone={message.tone}>{message.text}</div>}
        </section>
      </main>
    );
  }

  const state = session ? getOperationalState(session) : "CLOSED";

  return (
    <main className="presenter-shell">
      <header className="presenter-header">
        <div>
          <div className="product-mark"><ShieldCheck size={18} /> GateLM</div>
          <h1>Audience Control</h1>
        </div>
        <div className="presenter-header-actions">
          {session && <StatusPill state={state} />}
          <RuntimeModePill mode={runtimeMode} />
          <button className="icon-button" onClick={logout} title="로그아웃" type="button"><LogOut size={18} /></button>
        </div>
      </header>

      {!session ? (
        <section className="empty-session">
          <UsersRound size={34} />
          <h2>참여 세션이 없습니다</h2>
          <button className="primary-action compact" disabled={busyAction === "create"} onClick={createSession} type="button">
            {busyAction === "create" ? <LoaderCircle className="spin" size={18} /> : <Plus size={18} />}
            새 세션 만들기
          </button>
        </section>
      ) : (
        <>
          <section className="presenter-top-grid">
            <div className="session-panel">
              <div className="section-title-row">
                <div><span className="eyebrow">Audience access</span><h2>청중 참여</h2></div>
                <button className="secondary-button" disabled={busyAction === "create"} onClick={createSession} type="button"><Plus size={16} />새 세션</button>
              </div>
              <div className="qr-block">
                {qrDataUrl ? (
                  <Image alt={`참여 세션 ${session.code} QR 코드`} height={184} priority src={qrDataUrl} unoptimized width={184} />
                ) : (
                  <div className="qr-placeholder"><LoaderCircle className="spin" /></div>
                )}
                <div className="join-details">
                  <span>참여 코드</span>
                  <strong>{session.code}</strong>
                  <div className="join-actions">
                    <button
                      className="icon-button"
                      disabled={!joinUrl}
                      onClick={() => joinUrl && void navigator.clipboard.writeText(joinUrl)}
                      title="참여 링크 복사"
                      type="button"
                    ><Copy size={18} /></button>
                    <button
                      className="icon-button"
                      disabled={!joinUrl}
                      onClick={() => joinUrl && window.open(joinUrl, "_blank", "noopener,noreferrer")}
                      title="참여 화면 열기"
                      type="button"
                    ><ExternalLink size={18} /></button>
                  </div>
                </div>
              </div>
            </div>

            <div className="control-panel">
              <div className="section-title-row"><div><span className="eyebrow">Live control</span><h2>세션 제어</h2></div><Radio className="live-icon" size={20} /></div>
              <div className="control-group">
                <span>접근 상태</span>
                <div className="segmented-control">
                  <button data-active={session.access === "OPEN"} disabled={Boolean(busyAction)} onClick={() => control("open")} type="button"><Play size={16} />OPEN</button>
                  <button data-active={session.access === "CLOSED"} disabled={Boolean(busyAction)} onClick={() => control("close")} type="button"><Pause size={16} />CLOSED</button>
                </div>
              </div>
              <div className="control-group">
                <span>챌린지</span>
                <button className="secondary-button full" disabled={Boolean(busyAction)} onClick={() => control(session.challengeActive ? "challenge-end" : "challenge-start")} type="button">
                  {session.challengeActive ? <TimerReset size={17} /> : <Play size={17} />}
                  {session.challengeActive ? "챌린지 종료" : "챌린지 시작"}
                </button>
              </div>
              <div className="control-group policy-control">
                <div><span>GateLM Rate Limit</span><small>Application scope · exact cache off</small></div>
                <button
                  aria-pressed={session.rateLimitActive}
                  className="policy-toggle"
                  data-active={session.rateLimitActive}
                  disabled={Boolean(busyAction)}
                  onClick={() => control(session.rateLimitActive ? "rate-limit-disable" : "rate-limit-enable")}
                  type="button"
                >
                  <span aria-hidden="true" className="toggle-track"><span /></span>
                  <span className="toggle-label">{session.rateLimitActive ? "ACTIVE" : "INACTIVE"}</span>
                </button>
              </div>
              <button className="danger-button" disabled={Boolean(busyAction)} onClick={() => control("emergency-stop")} type="button"><OctagonAlert size={18} />긴급 중지</button>
            </div>
          </section>

          {message && <div className="inline-message wide" data-tone={message.tone}>{message.text}</div>}

          <div className="presenter-data-grid">
            {readiness && <ReadinessPanel readiness={readiness} />}

            <section className="metrics-section">
              <div className="section-title-row"><div><span className="eyebrow">Gateway outcomes</span><h2>실시간 요청 집계</h2></div><span className="polling-label"><span />LIVE</span></div>
              <div className="metric-grid">
                <Metric
                  hint="최근 15초 기준"
                  icon={UsersRound}
                  label="현재 접속"
                  tone="presence"
                  value={stats.activeAudienceCount}
                  valueTestId="active-audience-count"
                />
                <Metric icon={Gauge} label="전체 요청" value={stats.totals.total} />
                <Metric icon={CheckCircle2} label="정상 처리" tone="success" value={stats.totals.success} />
                <Metric icon={Ban} label="정책 제한" tone="limited" value={stats.totals.limited} />
                <Metric icon={XCircle} label="처리 실패" tone="failed" value={stats.totals.failed} />
              </div>
            </section>
          </div>

          <section className="service-stats-section">
            <div className="section-title-row"><div><span className="eyebrow">By service</span><h2>서비스별 결과</h2></div></div>
            <div className="stats-table-wrap">
              <table className="stats-table">
                <thead><tr><th>AI 서비스</th><th>요청</th><th>성공</th><th>429</th><th>실패</th></tr></thead>
                <tbody>
                  {AUDIENCE_SERVICES.map((service) => {
                    const row = stats.byService[service.id];
                    return <tr key={service.id}><td><strong>{service.name}</strong><span>{service.category}</span></td><td>{row.total}</td><td className="stat-success">{row.success}</td><td className="stat-limited">{row.limited}</td><td className="stat-failed">{row.failed}</td></tr>;
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {!session && readiness && <ReadinessPanel readiness={readiness} />}
    </main>
  );
}

const READINESS_LABELS: Record<ReadinessGroupId, string> = {
  gateway: "Gateway 연결",
  "shared-state": "공유 Redis",
  "policy-control": "정책 제어",
  "deployment-origin": "배포 보안"
};

const READINESS_ICONS = {
  gateway: Server,
  "shared-state": Database,
  "policy-control": SlidersHorizontal,
  "deployment-origin": KeyRound
} satisfies Record<ReadinessGroupId, typeof Server>;

function ReadinessPanel({ readiness }: { readiness: DeploymentReadiness }) {
  return (
    <section className="readiness-section">
      <div className="section-title-row">
        <div><span className="eyebrow">Production readiness</span><h2>실환경 연결 준비</h2></div>
        <span className="readiness-summary" data-ready={readiness.liveAudienceReady && readiness.livePolicyControlReady}>
          {readiness.liveAudienceReady && readiness.livePolicyControlReady ? <CircleCheck size={16} /> : <CircleDashed size={16} />}
          {readiness.liveAudienceReady && readiness.livePolicyControlReady ? "READY" : "SETUP REQUIRED"}
        </span>
      </div>
      <div className="readiness-grid">
        {readiness.groups.map((group) => {
          const Icon = READINESS_ICONS[group.id];
          return (
            <div className="readiness-item" data-ready={group.ready} key={group.id}>
              <Icon size={18} />
              <div><strong>{READINESS_LABELS[group.id]}</strong><span>{group.configuredCount} / {group.requiredCount} configured</span></div>
              {group.ready ? <CircleCheck className="readiness-state-icon" size={17} /> : <CircleDashed className="readiness-state-icon" size={17} />}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Metric({
  icon: Icon,
  label,
  value,
  hint,
  valueTestId,
  tone = "default"
}: {
  icon: typeof Gauge;
  label: string;
  value: number;
  hint?: string;
  valueTestId?: string;
  tone?: "default" | "presence" | "success" | "limited" | "failed";
}) {
  return (
    <div className="metric-card" data-tone={tone}>
      <div><Icon size={19} /><span>{label}{hint && <small>{hint}</small>}</span></div>
      <strong data-testid={valueTestId}>{value.toLocaleString("ko-KR")}</strong>
    </div>
  );
}
