"use client";

import {
  Ban,
  ChefHat,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  Languages,
  ListChecks,
  LoaderCircle,
  LockKeyhole,
  MessageSquareReply,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  TextCursorInput
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { RuntimeModePill, StatusPill } from "@/components/status-pill";
import {
  AUDIENCE_SERVICES,
  getAudienceFixture,
  pickRandomFixture,
  type AudienceFixture,
  type AudienceService
} from "@/lib/shared/services";
import type {
  AudienceRequestResult,
  AudienceSessionView,
  ServiceId
} from "@/lib/shared/types";

const ICONS = {
  "customer-reply": MessageSquareReply,
  "meeting-summary": ListChecks,
  "email-translation": Languages,
  "daily-fortune": Sparkles,
  "recipe-recommender": ChefHat,
  "smart-completion": TextCursorInput
} satisfies Record<ServiceId, typeof MessageSquareReply>;

type ApiError = { code: string; message: string; source?: string };

const INITIAL_FIXTURE_IDS = Object.fromEntries(
  AUDIENCE_SERVICES.map((service) => [service.id, service.fixtures[0]!.id])
) as Record<ServiceId, string>;

export function AudienceClient({ initialSession }: { initialSession: AudienceSessionView }) {
  const [session, setSession] = useState(initialSession);
  const [selectedId, setSelectedId] = useState<ServiceId>(AUDIENCE_SERVICES[0].id);
  const [fixtureIds, setFixtureIds] = useState(INITIAL_FIXTURE_IDS);
  const [clientReady, setClientReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<AudienceRequestResult | null>(null);
  const [resultFixture, setResultFixture] = useState<AudienceFixture | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [completedCount, setCompletedCount] = useState(0);

  const selected = useMemo(
    () => AUDIENCE_SERVICES.find((service) => service.id === selectedId)!,
    [selectedId]
  );
  const selectedFixture = useMemo(
    () => getAudienceFixture(selected, fixtureIds[selected.id]) ?? selected.fixtures[0]!,
    [fixtureIds, selected]
  );

  function rotateFixture(service: AudienceService, previousFixtureId: string) {
    setFixtureIds((current) => ({
      ...current,
      [service.id]: pickRandomFixture(service, previousFixtureId).id
    }));
  }

  const refreshSession = useCallback(async () => {
    try {
      const response = await fetch(`/api/audience/sessions/${initialSession.code}`, {
        cache: "no-store"
      });
      const payload = (await response.json()) as { session?: AudienceSessionView };
      if (response.ok && payload.session) {
        setSession(payload.session);
        setClientReady(true);
      }
    } catch {
      // Keep the last confirmed state during a transient polling failure.
    }
  }, [initialSession.code]);

  useEffect(() => {
    const initialTimer = window.setTimeout(() => void refreshSession(), 0);
    const interval = window.setInterval(() => void refreshSession(), 2_000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, [refreshSession]);

  async function submitRequest() {
    if (submitting || !clientReady || session.operationalState === "CLOSED") return;
    setSubmitting(true);
    setResult(null);
    setResultFixture(null);
    setError(null);
    const clientRequestId = crypto.randomUUID();
    const submittedService = selected;
    const submittedFixture = selectedFixture;

    try {
      // A user action performs exactly one Audience API call. The server performs one Gateway call.
      const response = await fetch("/api/audience/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientRequestId,
          fixtureId: submittedFixture.id,
          sessionCode: session.code,
          serviceId: submittedService.id
        })
      });
      const payload = (await response.json()) as {
        result?: AudienceRequestResult;
        replayed?: boolean;
        error?: ApiError;
      };

      if (payload.result) {
        const requestResult = payload.result;
        const resultService = AUDIENCE_SERVICES.find(
          (service) => service.id === requestResult.serviceId
        );
        const resolvedResultFixture = resultService
          ? getAudienceFixture(resultService, requestResult.fixtureId)
          : undefined;
        setResult(requestResult);
        setResultFixture(resolvedResultFixture ?? submittedFixture);
        rotateFixture(submittedService, submittedFixture.id);
        if (requestResult.status === 200 && !payload.replayed) {
          setCompletedCount((count) => count + 1);
        }
      } else {
        setError(payload.error ?? { code: "request_failed", message: "요청을 처리하지 못했습니다." });
      }
    } catch {
      setError({ code: "network_error", message: "AI 서비스 허브에 연결할 수 없습니다." });
    } finally {
      setSubmitting(false);
      void refreshSession();
    }
  }

  const isClosed = session.operationalState === "CLOSED";
  const ResultIcon =
    result?.outcome === "success"
      ? CheckCircle2
      : result?.outcome === "limited"
        ? Ban
        : CircleAlert;

  return (
    <main className="audience-shell">
      <header className="audience-header">
        <div>
          <div className="product-mark"><ShieldCheck size={18} /> GateLM</div>
          <h1>GateLM AI 서비스 허브</h1>
        </div>
        <div className="header-state">
          <StatusPill state={session.operationalState} />
          <RuntimeModePill mode={session.runtimeMode} />
        </div>
      </header>

      <section className="audience-overview" aria-label="세션 현황">
        <div>
          <span className="eyebrow">참여 세션 {session.code}</span>
          <h2>사용할 AI 서비스를 선택하세요</h2>
          <p>업무부터 일상까지, 준비된 요청을 바로 체험할 수 있습니다.</p>
        </div>
        <div className="completion-counter" aria-label={`완료한 요청 ${completedCount}건`}>
          <span>내 요청</span>
          <strong>{completedCount}</strong>
        </div>
      </section>

      <div className="audience-workbench">
        <section className="service-selector" aria-label="AI 서비스">
          <div className="service-selector-heading">
            <div>
              <span className="eyebrow">AI SERVICES</span>
              <h2>AI 서비스</h2>
            </div>
            <span>{AUDIENCE_SERVICES.length}개</span>
          </div>
          <div className="service-grid">
            {AUDIENCE_SERVICES.map((service) => {
              const Icon = ICONS[service.id];
              const selectedService = selectedId === service.id;
              return (
                <button
                  aria-pressed={selectedService}
                  className="service-card"
                  data-selected={selectedService}
                  data-service={service.id}
                  disabled={submitting}
                  key={service.id}
                  onClick={() => {
                    setSelectedId(service.id);
                    rotateFixture(service, fixtureIds[service.id]);
                    setResult(null);
                    setResultFixture(null);
                    setError(null);
                  }}
                  type="button"
                >
                  <span className="service-icon"><Icon aria-hidden="true" size={20} /></span>
                  <span className="service-copy">
                    <small>{service.category}</small>
                    <strong>{service.name}</strong>
                    <span>{service.summary}</span>
                  </span>
                  {selectedService ? (
                    <Check aria-hidden="true" className="service-chevron" size={18} />
                  ) : (
                    <ChevronRight aria-hidden="true" className="service-chevron" size={18} />
                  )}
                </button>
              );
            })}
          </div>
        </section>

        <section className="request-workspace" aria-live="polite">
          <div className="next-request-block">
            <div className="request-heading">
              <div>
                <span className="request-stage">{result ? "다음 요청" : "체험 요청"}</span>
                <span className="eyebrow" data-testid="request-fixture-label">
                  {selectedFixture.requestLabel}
                </span>
                <h2>{selected.name}</h2>
              </div>
              <span className="approved-label"><Check size={14} /> 준비된 예시</span>
            </div>
            <div className="request-fixture">
              <span>{result ? "새 서비스 입력" : "서비스 입력"}</span>
              <p data-testid="request-fixture-text">{selectedFixture.requestText}</p>
            </div>

            {isClosed && (
              <div className="notice-box" data-tone="neutral">
                <LockKeyhole aria-hidden="true" size={19} />
                <div><strong>현재 요청이 닫혀 있습니다</strong><span>발표자가 세션을 열면 처리할 수 있습니다.</span></div>
              </div>
            )}

            {error && (
              <div className="notice-box" data-tone="danger">
                <RotateCcw aria-hidden="true" size={19} />
                <div><strong>처리하지 못했습니다</strong><span>{error.message}</span></div>
              </div>
            )}

            <button
              className="primary-action"
              disabled={submitting || isClosed || !clientReady}
              onClick={submitRequest}
              type="button"
            >
              {submitting ? <LoaderCircle className="spin" size={19} /> : <Send size={19} />}
              {submitting ? "GateLM에서 처리 중" : selected.actionLabel}
            </button>
          </div>

          {result && (
            <div className="result-box" data-outcome={result.outcome}>
              <div className="result-icon"><ResultIcon aria-hidden="true" size={20} /></div>
              <div className="result-content">
                <div className="result-meta">
                  <div><span>최근 처리 결과</span><strong>HTTP {result.status}</strong></div>
                  <span>{result.latencyMs} ms</span>
                </div>
                {resultFixture && (
                  <div className="result-request-context">
                    <span>요청한 서비스 입력</span>
                    <strong>{resultFixture.requestLabel}</strong>
                    <p data-testid="result-fixture-text">{resultFixture.requestText}</p>
                  </div>
                )}
                <div className="result-answer">
                  <span>AI 응답</span>
                  <p>
                    {result.status === 429
                      ? "조직의 AI 사용량 정책에 따라 새로운 AI 서비스 요청을 처리할 수 없습니다"
                      : result.content}
                  </p>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
