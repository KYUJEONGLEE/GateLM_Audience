"use client";

import {
  BadgeDollarSign,
  Check,
  ChevronRight,
  FileText,
  Languages,
  ListChecks,
  LoaderCircle,
  LockKeyhole,
  Megaphone,
  MessageSquareReply,
  RotateCcw,
  Send,
  ShieldCheck
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { RuntimeModePill, StatusPill } from "@/components/status-pill";
import { AUDIENCE_SERVICES } from "@/lib/shared/services";
import type {
  AudienceRequestResult,
  AudienceSessionView,
  ServiceId
} from "@/lib/shared/types";

const ICONS = {
  "customer-reply": MessageSquareReply,
  "meeting-summary": ListChecks,
  "email-translation": Languages,
  "report-editor": FileText,
  "notice-writer": Megaphone,
  "refund-guide": BadgeDollarSign
} satisfies Record<ServiceId, typeof MessageSquareReply>;

type ApiError = { code: string; message: string; source?: string };

export function AudienceClient({ initialSession }: { initialSession: AudienceSessionView }) {
  const [session, setSession] = useState(initialSession);
  const [selectedId, setSelectedId] = useState<ServiceId>(AUDIENCE_SERVICES[0].id);
  const [clientReady, setClientReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<AudienceRequestResult | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [completedCount, setCompletedCount] = useState(0);

  const selected = useMemo(
    () => AUDIENCE_SERVICES.find((service) => service.id === selectedId)!,
    [selectedId]
  );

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
    setError(null);
    const clientRequestId = crypto.randomUUID();

    try {
      // A user action performs exactly one Audience API call. The server performs one Gateway call.
      const response = await fetch("/api/audience/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientRequestId,
          sessionCode: session.code,
          serviceId: selected.id
        })
      });
      const payload = (await response.json()) as {
        result?: AudienceRequestResult;
        replayed?: boolean;
        error?: ApiError;
      };

      if (payload.result) {
        setResult(payload.result);
        if (payload.result.status === 200 && !payload.replayed) {
          setCompletedCount((count) => count + 1);
        }
      } else {
        setError(payload.error ?? { code: "request_failed", message: "요청을 처리하지 못했습니다." });
      }
    } catch {
      setError({ code: "network_error", message: "업무 허브에 연결할 수 없습니다." });
    } finally {
      setSubmitting(false);
      void refreshSession();
    }
  }

  const isClosed = session.operationalState === "CLOSED";

  return (
    <main className="audience-shell">
      <header className="audience-header">
        <div>
          <div className="product-mark"><ShieldCheck size={18} /> GateLM</div>
          <h1>사내 AI 업무 허브</h1>
        </div>
        <div className="header-state">
          <StatusPill state={session.operationalState} />
          <RuntimeModePill mode={session.runtimeMode} />
        </div>
      </header>

      <section className="audience-overview" aria-label="세션 현황">
        <div>
          <span className="eyebrow">참여 세션 {session.code}</span>
          <h2>처리할 AI 업무를 선택하세요</h2>
          <p>승인된 업무 양식만 안전하게 처리됩니다.</p>
        </div>
        <div className="completion-counter" aria-label={`완료한 업무 ${completedCount}건`}>
          <span>내 완료</span>
          <strong>{completedCount}</strong>
        </div>
      </section>

      <section className="service-grid" aria-label="AI 업무 서비스">
        {AUDIENCE_SERVICES.map((service) => {
          const Icon = ICONS[service.id];
          const selectedService = selectedId === service.id;
          return (
            <button
              aria-pressed={selectedService}
              className="service-card"
              data-selected={selectedService}
              key={service.id}
              onClick={() => {
                setSelectedId(service.id);
                setResult(null);
                setError(null);
              }}
              type="button"
            >
              <span className="service-icon"><Icon aria-hidden="true" size={21} /></span>
              <span className="service-copy">
                <small>{service.department}</small>
                <strong>{service.name}</strong>
                <span>{service.summary}</span>
              </span>
              <ChevronRight aria-hidden="true" className="service-chevron" size={19} />
            </button>
          );
        })}
      </section>

      <section className="request-workspace" aria-live="polite">
        <div className="request-heading">
          <div>
            <span className="eyebrow">{selected.requestLabel}</span>
            <h2>{selected.name}</h2>
          </div>
          <span className="approved-label"><Check size={14} /> 승인된 양식</span>
        </div>
        <div className="request-fixture">
          <span>요청 내용</span>
          <p>{selected.requestText}</p>
        </div>

        {isClosed && (
          <div className="notice-box" data-tone="neutral">
            <LockKeyhole aria-hidden="true" size={19} />
            <div><strong>현재 요청이 닫혀 있습니다</strong><span>발표자가 세션을 열면 처리할 수 있습니다.</span></div>
          </div>
        )}

        {result && (
          <div className="result-box" data-outcome={result.outcome}>
            <div className="result-meta">
              <strong>HTTP {result.status}</strong>
              <span>{result.latencyMs} ms</span>
            </div>
            <p>
              {result.status === 429
                ? "조직의 AI 사용량 정책에 따라 새로운 AI 업무 요청을 처리할 수 없습니다"
                : result.content}
            </p>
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
          {submitting ? "GateLM에서 처리 중" : "AI로 처리하기"}
        </button>
      </section>
    </main>
  );
}
