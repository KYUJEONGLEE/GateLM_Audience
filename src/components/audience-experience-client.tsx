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
  Sparkles,
  TriangleAlert,
  UserRound
} from "lucide-react";
import {

  useCallback,
  useEffect,
  useRef,
  useState
} from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import {
  AUDIENCE_EXPERIENCES,
  type AudienceExperience
} from "@/lib/shared/experiences";
import type {
  AudienceRequestResult,
  AudienceSessionView
} from "@/lib/shared/types";

const DEFAULT_EXPERIENCE = AUDIENCE_EXPERIENCES[0]!;
const REDACTION_NOTICE_MESSAGE =
  "개인정보 보호를 위해 일부 정보를 마스킹한 뒤 AI 모델에 전달했습니다.";
const BLOCKED_NOTICE_TITLE = "요청을 처리할 수 없습니다.";
const BLOCKED_NOTICE_MESSAGE =
  "안전 정책에 따라 이 요청은 차단되었습니다.";

type ApiError = { code: string; message: string; source?: string };
type ChatTurn = {
  id: string;
  experienceId: AudienceExperience["id"];
  prompt: string;
  status: "pending" | "complete" | "error";
  streamedContent?: string;
  result?: AudienceRequestResult;
  error?: ApiError;
};
export function AudienceExperienceClient({
  initialSession
}: {
  initialSession: AudienceSessionView;
}) {
  const [session, setSession] = useState(initialSession);

  const [chatDraft, setChatDraft] = useState("");


  const [clientReady, setClientReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [copiedTurnId, setCopiedTurnId] = useState<string | null>(null);
  const latestTurnRef = useRef<HTMLElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const activeExperience = DEFAULT_EXPERIENCE;
  const activeTurns = turns;
  const latestActiveTurn = activeTurns.at(-1);
  const activeTurnCount = activeTurns.length;

  const refreshSession = useCallback(async () => {
    try {
      const response = await fetch(
        "/api/audience/sessions/" + initialSession.code,
        { cache: "no-store" }
      );
      const payload = (await response.json()) as {
        session?: AudienceSessionView;
      };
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
    if (activeTurnCount === 0) return;
    const animationFrame = window.requestAnimationFrame(() => {
      const reducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches;
      latestTurnRef.current?.scrollIntoView({
        behavior: reducedMotion ? "auto" : "smooth",
        block: "start"
      });
    });
    return () => window.cancelAnimationFrame(animationFrame);
  }, [activeTurnCount]);

  const isClosed = session.operationalState === "CLOSED";
  const requestAvailable = clientReady && !submitting && !isClosed;
  const canSubmitChat =
    requestAvailable && chatDraft.trim().length >= 2;

  async function submitRequest(
    promptValue: string,
    experience: AudienceExperience
  ) {
    const prompt = promptValue.trim();
    if (
      submitting ||
      !clientReady ||
      isClosed ||
      prompt.length < 2 ||
      prompt.length > 300
    ) {
      return;
    }

    const turnId = crypto.randomUUID();
    setSubmitting(true);
    setCopiedTurnId(null);
    setChatDraft("");
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    setTurns((current) => [
      ...current,
      {
        id: turnId,
        experienceId: experience.id,
        prompt,
        status: "pending"
      }
    ]);

    try {
      const response = await fetch("/api/audience/requests", {
        method: "POST",
        headers: {
          Accept: "text/event-stream",
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          clientRequestId: crypto.randomUUID(),
          fixtureId: experience.fixtureId,
          prompt,
          sessionCode: session.code,
          serviceId: experience.id
        })
      });
      const isEventStream = response.headers
        .get("content-type")
        ?.toLowerCase()
        .includes("text/event-stream");
      const payload =
        isEventStream
          ? await readAudienceEventStream(response, (content) => {
              setTurns((current) =>
                current.map((turn) =>
                  turn.id === turnId
                    ? {
                        ...turn,
                        streamedContent:
                          (turn.streamedContent ?? "") + content
                      }
                    : turn
                )
              );
            })
          : ((await response.json()) as AudienceRequestPayload);

      if (payload.result) {
        setTurns((current) =>
          current.map((turn) =>
            turn.id === turnId
              ? {
                  ...turn,
                  status: "complete",
                  streamedContent: undefined,
                  result: payload.result
                }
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
            turn.id === turnId
              ? {
                  ...turn,
                  status: "error",
                  streamedContent: undefined,
                  error
                }
              : turn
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
                streamedContent: undefined,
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
          <div
            aria-live="polite"
            className="audience-employee-id"
            data-ready={Boolean(session.employeeId)}
          >
            <UserRound aria-hidden="true" size={15} strokeWidth={2} />
            <span>{session.employeeId ?? "사원--"}</span>
          </div>
        </div>
      </header>

      <section className="audience-chat-transcript">

            {activeTurns.length === 0 ? (
              <div className="audience-chat-empty">
                <span
                  aria-hidden="true"
                  className="audience-chat-empty-icon"
                >
                  <MessageSquareText size={28} />
                </span>
                <h2>무엇을 도와드릴까요?</h2>
                <p>질문을 자유롭게 입력해 주세요.</p>
              </div>
            ) : (
              <div className="audience-chat-turns">
                {activeTurns.map((turn) => (
                  <article
                    className="audience-chat-turn"
                    data-latest={
                      turn.id === latestActiveTurn?.id ? "true" : undefined
                    }
                    key={turn.id}
                    ref={
                      turn.id === latestActiveTurn?.id
                        ? latestTurnRef
                        : undefined
                    }
                  >
                    <div className="audience-chat-user-row">
                      <p className="audience-chat-user-bubble">
                        {turn.prompt}
                      </p>
                    </div>

                    {turn.result &&
                      getAudienceSafetyPresentation(turn.result)?.kind ===
                        "redacted" && <RedactionNotice />}

                    <div className="audience-chat-assistant-row">
                      <span
                        aria-hidden="true"
                        className="audience-chat-avatar"
                      >
                        <MessageSquareText size={18} />
                      </span>
                      <div className="audience-chat-assistant-body">
                        <strong className="audience-chat-assistant-name">
                          GateLM
                        </strong>
                        {turn.status === "pending" ? (
                          turn.streamedContent ? (
                            <ChatMarkdown
                              content={turn.streamedContent}
                              streaming
                            />
                          ) : (
                            <TypingIndicator />
                          )
                        ) : turn.result ? (
                          <AssistantResponse
                            copied={copiedTurnId === turn.id}
                            disabled={submitting || isClosed}
                            onCopy={() =>
                              void copyAnswer(
                                turn.id,
                                turn.result?.content ?? ""
                              )
                            }
                            onRepeat={() =>
                              void submitRequest(
                                turn.prompt,
                                activeExperience
                              )
                            }
                            result={turn.result}
                          />
                        ) : (
                          <RequestError error={turn.error} />
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
      </section>

      <div className="audience-chat-composer-dock">
          <form
            className="audience-chat-composer"
            onSubmit={(event) => {
              event.preventDefault();
              if (canSubmitChat) {
                void submitRequest(chatDraft, activeExperience);
              }
            }}
          >
            {isClosed && <ClosedStatus />}
            <div className="audience-chat-composer-box">
              <label
                className="visually-hidden-input"
                htmlFor="audience-message"
              >
                메시지
              </label>
              <textarea
                aria-describedby="audience-chat-help"
                disabled={isClosed}
                id="audience-message"
                maxLength={300}
                onChange={(event) => {
                  setChatDraft(event.target.value);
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
                  if (canSubmitChat) {
                    void submitRequest(
                      chatDraft,
                      activeExperience
                    );
                  }
                }}
                placeholder={
                  isClosed
                    ? "현재 요청을 보낼 수 없습니다"
                    : clientReady
                      ? activeExperience.placeholder
                      : "연결하고 있습니다..."
                }
                ref={textareaRef}
                rows={1}
                value={chatDraft}
              />
              {chatDraft.length >= 240 && (
                <span className="audience-chat-character-count">
                  {chatDraft.length} / 300
                </span>
              )}
              <button
                aria-label="요청 보내기"
                className="audience-chat-send"
                disabled={!canSubmitChat}
                type="submit"
              >
                {submitting ? (
                  <LoaderCircle
                    className="audience-chat-spinner"
                    size={20}
                  />
                ) : (
                  <Send size={20} />
                )}
              </button>
            </div>
            <p className="audience-chat-help" id="audience-chat-help">
              Enter로 전송 · Shift+Enter로 줄바꿈 · 실제 개인정보는
              입력하지 마세요.
            </p>
          </form>
      </div>
    </main>
  );
}

function TypingIndicator() {
  return (
    <div
      aria-label="GateLM이 답변을 생성하고 있습니다"
      className="audience-chat-typing"
      role="status"
    >
      <span />
      <span />
      <span />
    </div>
  );
}

function RequestError({ error }: { error?: ApiError }) {
  return (
    <div className="audience-chat-error-message">
      <p>{error?.message ?? "요청을 처리하지 못했습니다."}</p>
      <span>
        <CircleAlert size={14} /> GateLM 요청 오류
      </span>
    </div>
  );
}

function ClosedStatus() {
  return (
    <p className="audience-chat-composer-status">
      <ShieldCheck size={14} /> 현재 요청을 보낼 수 없습니다.
    </p>
  );
}

function RedactionNotice() {
  return (
    <div
      aria-live="polite"
      className="audience-chat-redaction-notice"
      role="status"
    >
      <ShieldCheck aria-hidden="true" size={20} />
      <p>{REDACTION_NOTICE_MESSAGE}</p>
    </div>
  );
}

export function getAudienceSafetyPresentation(
  result: Pick<AudienceRequestResult, "outcome" | "trace">
) {
  if (
    result.outcome === "blocked" ||
    result.trace.maskingAction === "blocked"
  ) {
    return {
      kind: "blocked" as const,
      title: BLOCKED_NOTICE_TITLE,
      message: BLOCKED_NOTICE_MESSAGE
    };
  }
  if (result.trace.maskingAction === "redacted") {
    return {
      kind: "redacted" as const,
      message: REDACTION_NOTICE_MESSAGE
    };
  }
  return null;
}

export function ChatMarkdown({
  content,
  streaming = false
}: {
  content: string;
  streaming?: boolean;
}) {
  return (
    <div
      aria-live={streaming ? "polite" : undefined}
      className={
        "audience-chat-response-content audience-chat-markdown" +
        (streaming ? " audience-chat-streaming" : "")
      }
    >
      <ReactMarkdown
        components={{
          a: ({ children, href }) => (
            <a href={href} rel="noreferrer noopener" target="_blank">
              {children}
            </a>
          )
        }}
        remarkPlugins={[remarkGfm]}
        skipHtml
      >
        {content}
      </ReactMarkdown>
    </div>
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
  const showModel = shouldShowResponseModel(result.trace.cacheStatus);
  const safetyPresentation = getAudienceSafetyPresentation(result);

  if (safetyPresentation?.kind === "blocked") {
    return (
      <div
        className="audience-chat-blocked-notice"
        role="alert"
      >
        <TriangleAlert aria-hidden="true" size={22} />
        <div>
          <strong>{safetyPresentation.title}</strong>
          <p>{safetyPresentation.message}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="audience-chat-response" data-outcome={result.outcome}>
      <ChatMarkdown content={content} />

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
        {showModel && (
          <>
            <span className="audience-chat-model">
              <Sparkles size={15} /> {formatModel(result.trace.modelRef)}로 생성됨
            </span>
            <span aria-hidden="true">·</span>
          </>
        )}
        <span>{formatResponseTime(result.ttftMs, result.latencyMs)}</span>
      </div>

      {result.trace.cacheStatus === "miss" &&
        result.outcome === "success" && (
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
          <DatabaseZap size={14} /> 외부 모델 호출 없이 저장된 응답을
          반환했습니다.
        </p>
      )}
    </div>
  );
}

function resizeComposer(element: HTMLTextAreaElement) {
  element.style.height = "auto";
  element.style.height =
    Math.min(element.scrollHeight, 132) + "px";
}

export function formatResponseTime(
  ttftMs: number | null | undefined,
  latencyMs: number
) {
  if (ttftMs === null || ttftMs === undefined) return formatLatency(latencyMs);
  if (ttftMs < 1_000) return "첫 응답까지 " + ttftMs + "ms";

  const seconds = ttftMs / 1_000;
  return (
    "첫 응답까지 " +
    (seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)) +
    "초"
  );
}

function formatLatency(milliseconds: number) {
  if (milliseconds < 1_000) return milliseconds + "ms 소요";
  const seconds = milliseconds / 1_000;
  return (
    (seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)) +
    "초 소요"
  );
}

export function formatModel(modelRef: string | null) {
  if (!modelRef) return "자동 선택 모델";
  const modelName = modelRef.match(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}:(.+)$/i
  )?.[1]?.trim();
  if (modelName) return modelName;
  if (modelRef === "low-cost") return "비용 최적화 모델";
  if (modelRef === "high-quality") return "고성능 모델";
  return modelRef;
}

export function shouldShowResponseModel(
  cacheStatus: AudienceRequestResult["trace"]["cacheStatus"]
) {
  return cacheStatus !== "hit";
}

type AudienceRequestPayload = {
  result?: AudienceRequestResult;
  error?: ApiError;
};

export async function readAudienceEventStream(
  response: Response,
  onDelta: (content: string) => void
): Promise<AudienceRequestPayload> {
  if (!response.body) {
    return {
      error: {
        code: "stream_unavailable",
        message: "응답 스트림을 열 수 없습니다."
      }
    };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let completion: AudienceRequestPayload | null = null;

  const processBlock = (block: string) => {
    const lines = block.split("\n");
    const event = lines
      .find((line) => line.startsWith("event:"))
      ?.slice(6)
      .trim();
    const data = lines
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart())
      .join("\n");
    if (!event || !data) return;

    let payload: Record<string, unknown>;
    try {
      const parsed = JSON.parse(data) as unknown;
      if (typeof parsed !== "object" || parsed === null) return;
      payload = parsed as Record<string, unknown>;
    } catch {
      return;
    }

    if (event === "delta" && typeof payload.content === "string") {
      onDelta(payload.content);
      return;
    }
    if (event === "complete" && payload.result) {
      completion = {
        result: payload.result as AudienceRequestResult
      };
      return;
    }
    if (event === "error" && payload.error) {
      completion = { error: payload.error as ApiError };
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer = (buffer + decoder.decode(value, { stream: true })).replaceAll(
        "\r\n",
        "\n"
      );
      let boundary = buffer.indexOf("\n\n");
      while (boundary >= 0) {
        processBlock(buffer.slice(0, boundary));
        buffer = buffer.slice(boundary + 2);
        boundary = buffer.indexOf("\n\n");
      }
    }
    buffer = (buffer + decoder.decode()).replaceAll("\r\n", "\n");
    if (buffer.trim()) processBlock(buffer);
  } finally {
    reader.releaseLock();
  }

  return completion ?? {
    error: {
      code: "stream_incomplete",
      message: "응답 스트림이 완료되기 전에 종료되었습니다."
    }
  };
}
