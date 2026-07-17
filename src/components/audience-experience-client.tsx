"use client";

import {
  Check,
  CircleAlert,
  Copy,
  DatabaseZap,
  LoaderCircle,
  MessageSquareText,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  AUDIENCE_EXPERIENCES,
  type AudienceExperience
} from "@/lib/shared/experiences";
import type {
  AudienceRequestResult,
  AudienceSessionView,
  GateLMTrace
} from "@/lib/shared/types";

const DEFAULT_EXPERIENCE = AUDIENCE_EXPERIENCES[0]!;

type ApiError = { code: string; message: string; source?: string };
type ChatTurn = {
  id: string;
  prompt: string;
  status: "pending" | "complete" | "error";
  result?: AudienceRequestResult;
  error?: ApiError;
};
type TraceDetail = {
  key: string;
  label: string;
  tone: "default" | "success" | "danger" | "warning";
};

export function AudienceExperienceClient({
  initialSession
}: {
  initialSession: AudienceSessionView;
}) {
  const [session, setSession] = useState(initialSession);
  const [draft, setDraft] = useState("");
  const [clientReady, setClientReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [copiedTurnId, setCopiedTurnId] = useState<string | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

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

  useEffect(() => {
    if (turns.length === 0) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    transcriptEndRef.current?.scrollIntoView({
      behavior: reducedMotion ? "auto" : "smooth",
      block: "end"
    });
  }, [turns]);

  const isClosed = session.operationalState === "CLOSED";
  const canSubmit =
    clientReady && !submitting && !isClosed && draft.trim().length >= 2;

  async function submitRequest(
    promptValue = draft,
    experience: AudienceExperience = DEFAULT_EXPERIENCE
  ) {
    const prompt = promptValue.trim();
    if (submitting || !clientReady || isClosed || prompt.length < 2) return;

    const turnId = crypto.randomUUID();
    setSubmitting(true);
    setCopiedTurnId(null);
    setDraft("");
    setTurns((current) => [
      ...current,
      { id: turnId, prompt, status: "pending" }
    ]);
    if (textareaRef.current) textareaRef.current.style.height = "auto";

    try {
      const response = await fetch("/api/audience/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientRequestId: crypto.randomUUID(),
          fixtureId: experience.fixtureId,
          prompt,
          sessionCode: session.code,
          serviceId: experience.id
        })
      });
      const payload = (await response.json()) as {
        result?: AudienceRequestResult;
        error?: ApiError;
      };

      if (payload.result) {
        setTurns((current) =>
          current.map((turn) =>
            turn.id === turnId
              ? { ...turn, status: "complete", result: payload.result }
              : turn
          )
        );
      } else {
        const error = payload.error ?? {
          code: "request_failed",
          message: "요청을 처리하지 못했습니다."
        };
        setTurns((current) =>
          current.map((turn) =>
            turn.id === turnId ? { ...turn, status: "error", error } : turn
          )
        );
      }
    } catch {
      setTurns((current) =>
        current.map((turn) =>
          turn.id === turnId
            ? {
                ...turn,
                status: "error",
                error: {
                  code: "network_error",
                  message: "GateLM 데모 서비스에 연결할 수 없습니다."
                }
              }
            : turn
        )
      );
    } finally {
      setSubmitting(false);
      void refreshSession();
      window.requestAnimationFrame(() => {
        if (window.matchMedia("(pointer: fine)").matches) {
          textareaRef.current?.focus();
        }
      });
    }
  }

  async function copyAnswer(turnId: string, content: string) {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedTurnId(turnId);
      window.setTimeout(() => {
        setCopiedTurnId((current) => (current === turnId ? null : current));
      }, 1_600);
    } catch {
      // Clipboard access can be unavailable in an embedded browser.
    }
  }

  return (
    <main className="audience-chat-shell">
      <header className="audience-chat-header">
        <div className="audience-chat-header-inner">
          <span aria-hidden="true" className="audience-chat-logo">
            <MessageSquareText size={20} />
          </span>
          <div className="audience-chat-heading">
            <h1>GateLM</h1>
            <p>AI 요청이 대시보드에 집계됩니다</p>
          </div>
        </div>
      </header>

      <section
        aria-label="GateLM 대화"
        aria-live="polite"
        className="audience-chat-transcript"
      >
        {turns.length === 0 ? (
          <div className="audience-chat-empty">
            <span aria-hidden="true" className="audience-chat-empty-icon">
              <MessageSquareText size={28} />
            </span>
            <h2>무엇을 도와드릴까요?</h2>
            <p>궁금한 내용을 자유롭게 입력해 주세요.</p>
          </div>
        ) : (
          <div className="audience-chat-turns">
            {turns.map((turn) => (
              <article className="audience-chat-turn" key={turn.id}>
                <div className="audience-chat-user-row">
                  <p className="audience-chat-user-bubble">{turn.prompt}</p>
                </div>

                <div className="audience-chat-assistant-row">
                  <span aria-hidden="true" className="audience-chat-avatar">
                    <MessageSquareText size={18} />
                  </span>
                  <div className="audience-chat-assistant-body">
                    <strong className="audience-chat-assistant-name">GateLM</strong>
                    {turn.status === "pending" ? (
                      <div
                        aria-label="GateLM이 답변을 생성하고 있습니다"
                        className="audience-chat-typing"
                        role="status"
                      >
                        <span />
                        <span />
                        <span />
                      </div>
                    ) : turn.result ? (
                      <AssistantResponse
                        copied={copiedTurnId === turn.id}
                        disabled={submitting || isClosed}
                        onCopy={() =>
                          void copyAnswer(turn.id, turn.result?.content ?? "")
                        }
                        onRepeat={() => void submitRequest(turn.prompt)}
                        result={turn.result}
                      />
                    ) : (
                      <div className="audience-chat-error-message">
                        <p>{turn.error?.message ?? "요청을 처리하지 못했습니다."}</p>
                        <span>
                          <CircleAlert size={14} /> GateLM 요청 오류
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
        <div ref={transcriptEndRef} />
      </section>

      <div className="audience-chat-composer-dock">
        <form
          className="audience-chat-composer"
          onSubmit={(event) => {
            event.preventDefault();
            if (canSubmit) void submitRequest();
          }}
        >
          {isClosed && (
            <p className="audience-chat-composer-status">
              <ShieldCheck size={14} /> 현재 요청을 보낼 수 없습니다.
            </p>
          )}
          <div className="audience-chat-composer-box">
            <label className="visually-hidden-input" htmlFor="audience-message">
              메시지
            </label>
            <textarea
              aria-describedby="audience-chat-help"
              disabled={isClosed}
              id="audience-message"
              maxLength={300}
              onChange={(event) => {
                setDraft(event.target.value);
                resizeComposer(event.target);
              }}
              onKeyDown={(event) => {
                if (
                  event.key !== "Enter" ||
                  event.shiftKey ||
                  event.nativeEvent.isComposing
                ) {
                  return;
                }
                event.preventDefault();
                if (canSubmit) void submitRequest();
              }}
              placeholder={
                isClosed
                  ? "현재 요청을 보낼 수 없습니다"
                  : clientReady
                    ? DEFAULT_EXPERIENCE.placeholder
                    : "연결하고 있습니다..."
              }
              ref={textareaRef}
              rows={1}
              value={draft}
            />
            {draft.length >= 240 && (
              <span className="audience-chat-character-count">
                {draft.length} / 300
              </span>
            )}
            <button
              aria-label="요청 보내기"
              className="audience-chat-send"
              disabled={!canSubmit}
              type="submit"
            >
              {submitting ? (
                <LoaderCircle className="audience-chat-spinner" size={20} />
              ) : (
                <Send size={20} />
              )}
            </button>
          </div>
          <p className="audience-chat-help" id="audience-chat-help">
            Enter로 전송 · Shift+Enter로 줄바꿈 · 실제 개인정보는 입력하지 마세요.
          </p>
        </form>
      </div>
    </main>
  );
}

function AssistantResponse({
  copied,
  disabled,
  onCopy,
  onRepeat,
  result
}: {
  copied: boolean;
  disabled: boolean;
  onCopy: () => void;
  onRepeat: () => void;
  result: AudienceRequestResult;
}) {
  const content = result.content ?? "요청을 완료하지 못했습니다.";
  const details = getTraceDetails(result);

  return (
    <div className="audience-chat-response" data-outcome={result.outcome}>
      <p className="audience-chat-response-content">{content}</p>

      <div className="audience-chat-response-meta">
        <button
          aria-label="답변 복사"
          className="audience-chat-copy"
          disabled={!result.content}
          onClick={onCopy}
          type="button"
        >
          {copied ? <Check size={15} /> : <Copy size={15} />}
        </button>
        <span className="audience-chat-model">
          <Sparkles size={15} /> {formatModel(result.trace.modelRef)}로 생성됨
        </span>
        <span aria-hidden="true">·</span>
        <span>{formatLatency(result.latencyMs)}</span>
      </div>

      <div aria-label="GateLM 처리 정보" className="audience-chat-trace">
        {details.map((detail) => (
          <span data-tone={detail.tone} key={detail.key}>
            {detail.label}
          </span>
        ))}
      </div>

      {result.trace.cacheStatus === "miss" && result.outcome === "success" && (
        <button
          className="audience-chat-repeat"
          disabled={disabled}
          onClick={onRepeat}
          type="button"
        >
          <RefreshCw size={14} /> 같은 요청 다시 보내기
        </button>
      )}

      {result.trace.cacheStatus === "hit" && (
        <p className="audience-chat-cache-note">
          <DatabaseZap size={14} /> 외부 모델 호출 없이 저장된 응답을 반환했습니다.
        </p>
      )}
    </div>
  );
}

function getTraceDetails(result: AudienceRequestResult): TraceDetail[] {
  const details: TraceDetail[] = [
    {
      key: "http",
      label: `HTTP ${result.status}`,
      tone:
        result.outcome === "success"
          ? "default"
          : result.outcome === "limited"
            ? "warning"
            : "danger"
    }
  ];

  if (result.trace.category || result.trace.difficulty) {
    details.push({
      key: "routing",
      label: formatRouting(result.trace),
      tone: "default"
    });
  }
  if (result.trace.cacheStatus !== "unknown") {
    details.push({
      key: "cache",
      label: formatCache(result.trace.cacheStatus),
      tone: result.trace.cacheStatus === "hit" ? "success" : "default"
    });
  }
  if (result.trace.maskingAction !== "unknown") {
    details.push({
      key: "masking",
      label: formatMasking(result.trace.maskingAction),
      tone: result.trace.maskingAction === "blocked" ? "danger" : "default"
    });
  }

  return details;
}

function resizeComposer(element: HTMLTextAreaElement) {
  element.style.height = "auto";
  element.style.height = `${Math.min(element.scrollHeight, 132)}px`;
}

function formatLatency(milliseconds: number) {
  if (milliseconds < 1_000) return `${milliseconds}ms 소요`;
  const seconds = milliseconds / 1_000;
  return `${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)}초 소요`;
}

function formatRouting(trace: GateLMTrace) {
  const categoryLabels: Record<string, string> = {
    general: "일반",
    code: "코드",
    translation: "번역",
    summarization: "요약",
    reasoning: "추론"
  };
  const difficultyLabels: Record<string, string> = {
    simple: "간단",
    complex: "복잡"
  };
  const category = trace.category
    ? categoryLabels[trace.category] ?? trace.category
    : "자동";
  const difficulty = trace.difficulty
    ? difficultyLabels[trace.difficulty] ?? trace.difficulty
    : "분류";
  return `${category} · ${difficulty}`;
}

function formatModel(modelRef: string | null) {
  if (!modelRef) return "자동 선택 모델";
  if (modelRef === "low-cost") return "비용 최적화 모델";
  if (modelRef === "high-quality") return "고성능 모델";
  return modelRef;
}

function formatCache(status: GateLMTrace["cacheStatus"]) {
  if (status === "hit") return "Cache HIT";
  if (status === "miss") return "Cache MISS";
  if (status === "bypass") return "Cache 우회";
  return "Cache 오류";
}

function formatMasking(action: GateLMTrace["maskingAction"]) {
  if (action === "blocked") return "민감정보 차단";
  if (action === "redacted") return "민감정보 마스킹";
  return "민감정보 없음";
}
