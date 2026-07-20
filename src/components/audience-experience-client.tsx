"use client";

import {
  Check,
  ChartLine,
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
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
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
type CopySelectionKey = "subject" | "audience" | "tone";
type CopySelection = Record<CopySelectionKey, string>;
type CopyOption = { emoji: string; label: string };

const COPY_OPTION_GROUPS: readonly {
  key: CopySelectionKey;
  label: string;
  options: readonly CopyOption[];
}[] = [
  {
    key: "subject",
    label: "무엇을 알릴까요?",
    options: [
      { emoji: "🚀", label: "신규 서비스" },
      { emoji: "💡", label: "사내 해커톤" },
      { emoji: "🙌", label: "채용 행사" },
      { emoji: "✨", label: "브랜드 캠페인" }
    ]
  },
  {
    key: "audience",
    label: "누구에게 보여줄까요?",
    options: [
      { emoji: "🌱", label: "신입 사원" },
      { emoji: "💼", label: "직장인" },
      { emoji: "🎓", label: "취업 준비생" },
      { emoji: "💜", label: "기존 회원" }
    ]
  },
  {
    key: "tone",
    label: "어떤 느낌으로?",
    options: [
      { emoji: "😄", label: "유쾌하게" },
      { emoji: "💜", label: "감성적으로" },
      { emoji: "✅", label: "신뢰감 있게" },
      { emoji: "⚡", label: "강렬하게" }
    ]
  }
] as const;

const INITIAL_COPY_SELECTION: CopySelection = {
  subject: "신규 서비스",
  audience: "직장인",
  tone: "유쾌하게"
};

export function AudienceExperienceClient({
  initialSession
}: {
  initialSession: AudienceSessionView;
}) {
  const [session, setSession] = useState(initialSession);
  const [activeExperienceId, setActiveExperienceId] = useState(
    DEFAULT_EXPERIENCE.id
  );
  const [chatDraft, setChatDraft] = useState("");
  const [chartInitialValues, setChartInitialValues] = useState<number[]>(
    () => [...CHART_INITIAL_VALUES]
  );
  const [copySelection, setCopySelection] = useState<CopySelection>(() => ({
    ...INITIAL_COPY_SELECTION
  }));
  const [clientReady, setClientReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [copiedTurnId, setCopiedTurnId] = useState<string | null>(null);
  const latestTurnRef = useRef<HTMLElement>(null);
  const toolResultRef = useRef<HTMLElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const activeExperience =
    AUDIENCE_EXPERIENCES.find(
      (experience) => experience.id === activeExperienceId
    ) ?? DEFAULT_EXPERIENCE;
  const activeTurns = turns.filter(
    (turn) => turn.experienceId === activeExperience.id
  );
  const latestActiveTurn = activeTurns.at(-1);
  const activeTurnCount = activeTurns.length;
  const isChatExperience = activeExperience.id === "customer-reply";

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
    if (!isChatExperience || activeTurnCount === 0) return;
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
  }, [activeExperienceId, activeTurnCount, isChatExperience]);

  useEffect(() => {
    if (isChatExperience || activeTurnCount === 0) return;
    const animationFrame = window.requestAnimationFrame(() => {
      const reducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches;
      toolResultRef.current?.scrollIntoView({
        behavior: reducedMotion ? "auto" : "smooth",
        block: "start"
      });
    });
    return () => window.cancelAnimationFrame(animationFrame);
  }, [
    activeExperienceId,
    activeTurnCount,
    isChatExperience,
    latestActiveTurn?.status
  ]);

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
    const isChatRequest = experience.id === "customer-reply";
    setSubmitting(true);
    setCopiedTurnId(null);
    if (isChatRequest) {
      setChatDraft("");
      if (textareaRef.current) textareaRef.current.style.height = "auto";
    }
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
      if (isChatRequest) {
        window.requestAnimationFrame(() => {
          if (window.matchMedia("(pointer: fine)").matches) {
            textareaRef.current?.focus();
          }
        });
      }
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

  function selectExperience(experienceId: AudienceExperience["id"]) {
    if (experienceId === "meeting-summary") {
      setChartInitialValues(createRandomChartValues());
    }
    setActiveExperienceId(experienceId);
    setCopiedTurnId(null);
  }

  function handleTabKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    currentIndex: number
  ) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % AUDIENCE_EXPERIENCES.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex =
        (currentIndex - 1 + AUDIENCE_EXPERIENCES.length) %
        AUDIENCE_EXPERIENCES.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = AUDIENCE_EXPERIENCES.length - 1;
    }
    if (nextIndex === null) return;

    event.preventDefault();
    const nextExperience = AUDIENCE_EXPERIENCES[nextIndex]!;
    selectExperience(nextExperience.id);
    window.requestAnimationFrame(() => {
      document
        .getElementById("audience-tab-" + nextExperience.id)
        ?.focus();
    });
  }

  const toolResult = (
    <ToolResult
      copied={copiedTurnId === latestActiveTurn?.id}
      onCopy={() => {
        if (latestActiveTurn?.result?.content) {
          void copyAnswer(
            latestActiveTurn.id,
            latestActiveTurn.result.content
          );
        }
      }}
      sectionRef={toolResultRef}
      title={
        activeExperience.id === "meeting-summary"
          ? "분석 결과"
          : activeExperience.id === "email-translation"
            ? "완성된 카피"
            : "처리 결과"
      }
      emptyLabel={
        activeExperience.id === "email-translation"
          ? "원하는 조합을 고르고 카피를 뽑아 보세요."
          : undefined
      }
      pendingLabel={
        activeExperience.id === "email-translation"
          ? "선택한 조합으로 카피를 만들고 있습니다"
          : undefined
      }
      turn={latestActiveTurn}
    />
  );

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
        <nav aria-label="AI 서비스" className="audience-service-tabs">
          <div className="audience-service-tabs-inner" role="tablist">
            {AUDIENCE_EXPERIENCES.map((experience, index) => {
              const selected = experience.id === activeExperience.id;
              return (
                <button
                  aria-controls={"audience-panel-" + experience.id}
                  aria-selected={selected}
                  className="audience-service-tab"
                  data-active={selected}
                  id={"audience-tab-" + experience.id}
                  key={experience.id}
                  onClick={() => selectExperience(experience.id)}
                  onKeyDown={(event) => handleTabKeyDown(event, index)}
                  role="tab"
                  tabIndex={selected ? 0 : -1}
                  type="button"
                >
                  <ExperienceIcon
                    experienceId={experience.id}
                    size={16}
                  />
                  <span>{experience.name}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </header>

      <section
        aria-labelledby={"audience-tab-" + activeExperience.id}
        className={
          isChatExperience
            ? "audience-chat-transcript"
            : "audience-tool-page"
        }
        id={"audience-panel-" + activeExperience.id}
        role="tabpanel"
      >
        {isChatExperience ? (
          <>
            {activeTurns.length === 0 ? (
              <div className="audience-chat-empty">
                <span
                  aria-hidden="true"
                  className="audience-chat-empty-icon"
                >
                  <ExperienceIcon
                    experienceId={activeExperience.id}
                    size={28}
                  />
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

          </>
        ) : activeExperience.id === "meeting-summary" ? (
          <>
            <InteractiveChart
              disabled={!requestAvailable}
              initialValues={chartInitialValues}
              isClosed={isClosed}
              onAnalyze={(values) =>
                void submitRequest(
                  buildChartAnalysisPrompt(values),
                  activeExperience
                )
              }
              submitting={submitting}
            />
            {toolResult}
          </>
        ) : (
          <>
            <CopyMaker
              disabled={!requestAvailable}
              isClosed={isClosed}
              onGenerate={() =>
                void submitRequest(
                  buildCopyPrompt(copySelection),
                  activeExperience
                )
              }
              onSelectionChange={(key, value) =>
                setCopySelection((current) => ({
                  ...current,
                  [key]: value
                }))
              }
              onShuffle={() => setCopySelection(createRandomCopySelection())}
              selection={copySelection}
              submitting={submitting}
            />

            {latestActiveTurn && toolResult}
          </>
        )}
      </section>

      {isChatExperience && (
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
      )}
    </main>
  );
}

function ExperienceIcon({
  experienceId,
  size
}: {
  experienceId: AudienceExperience["id"];
  size: number;
}) {
  if (experienceId === "meeting-summary") {
    return <ChartLine aria-hidden="true" size={size} />;
  }
  if (experienceId === "email-translation") {
    return <Sparkles aria-hidden="true" size={size} />;
  }
  return <MessageSquareText aria-hidden="true" size={size} />;
}

function CopyMaker({
  disabled,
  isClosed,
  onGenerate,
  onSelectionChange,
  onShuffle,
  selection,
  submitting
}: {
  disabled: boolean;
  isClosed: boolean;
  onGenerate: () => void;
  onSelectionChange: (key: CopySelectionKey, value: string) => void;
  onShuffle: () => void;
  selection: CopySelection;
  submitting: boolean;
}) {
  const selectedSubject = COPY_OPTION_GROUPS[0].options.find(
    (option) => option.label === selection.subject
  );

  return (
    <div className="audience-copy-workspace">
      <header className="audience-copy-heading">
        <div className="audience-copy-heading-main">
          <span aria-hidden="true" className="audience-copy-heading-icon">
            <Sparkles size={21} />
          </span>
          <div className="audience-copy-heading-copy">
            <h2>AI 카피 자판기</h2>
            <p>세 가지만 고르면 바로 완성</p>
          </div>
        </div>
        <button
          className="audience-copy-shuffle"
          disabled={isClosed || submitting}
          onClick={onShuffle}
          type="button"
        >
          <RefreshCw aria-hidden="true" size={14} />
          랜덤
        </button>
      </header>

      <div className="audience-copy-display" aria-live="polite">
        <span aria-hidden="true" className="audience-copy-display-emoji">
          {selectedSubject?.emoji ?? "✨"}
        </span>
        <div>
          <strong>{selection.subject}</strong>
          <span>
            {selection.audience} · {selection.tone}
          </span>
        </div>
        <span aria-hidden="true" className="audience-copy-display-sparkle">
          ✦
        </span>
      </div>

      <div className="audience-copy-options">
        {COPY_OPTION_GROUPS.map((group, groupIndex) => (
          <fieldset className="audience-copy-option-group" key={group.key}>
            <legend>
              <span>{String(groupIndex + 1).padStart(2, "0")}</span>
              {group.label}
            </legend>
            <div className="audience-copy-option-list">
              {group.options.map((option) => {
                const selected = selection[group.key] === option.label;
                return (
                  <button
                    aria-pressed={selected}
                    data-active={selected}
                    disabled={isClosed || submitting}
                    key={option.label}
                    onClick={() =>
                      onSelectionChange(group.key, option.label)
                    }
                    type="button"
                  >
                    <span aria-hidden="true">{option.emoji}</span>
                    {option.label}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}
      </div>

      {isClosed && <ClosedStatus />}
      <button
        className="audience-copy-generate"
        disabled={disabled}
        onClick={onGenerate}
        type="button"
      >
        {submitting ? (
          <LoaderCircle className="audience-chat-spinner" size={18} />
        ) : (
          <Sparkles size={18} />
        )}
        카피 뽑기
      </button>
    </div>
  );
}

function createRandomCopySelection(): CopySelection {
  return Object.fromEntries(
    COPY_OPTION_GROUPS.map((group) => {
      const option =
        group.options[Math.floor(Math.random() * group.options.length)]!;
      return [group.key, option.label];
    })
  ) as CopySelection;
}

const CHART_INITIAL_VALUES = [50, 50, 50, 50, 50, 50];
const CHART_MONTH_LABELS = ["1월", "2월", "3월", "4월", "5월", "6월"];
const CHART_WIDTH = 620;

function createRandomChartValues() {
  return Array.from(
    { length: CHART_MONTH_LABELS.length },
    () => 20 + Math.floor(Math.random() * 13) * 5
  );
}
const CHART_HEIGHT = 410;
const CHART_LEFT = 52;
const CHART_RIGHT = 22;
const CHART_TOP = 48;
const CHART_BOTTOM = 58;
const CHART_GRID_VALUES = [100, 75, 50, 25, 0];

function InteractiveChart({
  disabled,
  initialValues,
  isClosed,
  onAnalyze,
  submitting
}: {
  disabled: boolean;
  initialValues: number[];
  isClosed: boolean;
  onAnalyze: (values: number[]) => void;
  submitting: boolean;
}) {
  const [values, setValues] = useState<number[]>(() => [
    ...initialValues
  ]);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(
    null
  );
  const chartRef = useRef<SVGSVGElement>(null);
  const plotWidth = CHART_WIDTH - CHART_LEFT - CHART_RIGHT;
  const plotHeight = CHART_HEIGHT - CHART_TOP - CHART_BOTTOM;
  const minimum = Math.min(...values);
  const maximum = Math.max(...values);
  const average = Math.round(
    values.reduce((total, value) => total + value, 0) /
      values.length
  );

  function pointX(index: number) {
    return CHART_LEFT + (plotWidth * index) / (values.length - 1);
  }

  function pointY(value: number) {
    return CHART_TOP + ((100 - value) / 100) * plotHeight;
  }

  function setPointValue(index: number, nextValue: number) {
    const clamped = Math.max(0, Math.min(100, Math.round(nextValue)));
    setValues((current) =>
      current.map((value, currentIndex) =>
        currentIndex === index ? clamped : value
      )
    );
  }

  function updatePointFromPointer(
    index: number,
    event: ReactPointerEvent<SVGGElement>
  ) {
    const chart = chartRef.current;
    if (!chart) return;
    const bounds = chart.getBoundingClientRect();
    const svgY =
      ((event.clientY - bounds.top) / bounds.height) * CHART_HEIGHT;
    const value =
      100 - ((svgY - CHART_TOP) / plotHeight) * 100;
    setPointValue(index, value);
  }

  function handlePointKeyDown(
    event: KeyboardEvent<SVGGElement>,
    index: number
  ) {
    if (event.key === "ArrowUp" || event.key === "ArrowRight") {
      event.preventDefault();
      setPointValue(index, values[index]! + 5);
    } else if (
      event.key === "ArrowDown" ||
      event.key === "ArrowLeft"
    ) {
      event.preventDefault();
      setPointValue(index, values[index]! - 5);
    } else if (event.key === "Home") {
      event.preventDefault();
      setPointValue(index, 100);
    } else if (event.key === "End") {
      event.preventDefault();
      setPointValue(index, 0);
    }
  }

  const linePoints = values
    .map((value, index) => pointX(index) + "," + pointY(value))
    .join(" ");

  return (
    <div className="audience-chart-workspace">
      <header className="audience-chart-heading">
        <div>

          <h2>신규 회원 가입 분석</h2>
          <p>1월부터 6월까지 월별 신규 회원 수를 조정해 보세요.</p>
        </div>
        <button
          className="audience-chart-reset"
          disabled={submitting}
          onClick={() => setValues(createRandomChartValues())}
          type="button"
        >
          <RefreshCw size={14} /> 새 데이터
        </button>
      </header>

      <div className="audience-chart-stage">
        <svg
          aria-label="값을 조절할 수 있는 최근 6개월 신규 회원 가입 그래프"
          className="audience-chart-svg"
          ref={chartRef}
          role="group"
          viewBox={
            "0 0 " + CHART_WIDTH + " " + CHART_HEIGHT
          }
        >
          <text
            className="audience-chart-axis-title"
            x={CHART_LEFT}
            y={27}
          >
            신규 회원 수(명)
          </text>

          {CHART_GRID_VALUES.map((gridValue) => {
            const y = pointY(gridValue);
            return (
              <g key={gridValue}>
                <line
                  className="audience-chart-grid-line"
                  x1={CHART_LEFT}
                  x2={CHART_WIDTH - CHART_RIGHT}
                  y1={y}
                  y2={y}
                />
                <text
                  className="audience-chart-axis-label"
                  textAnchor="end"
                  x={CHART_LEFT - 12}
                  y={y + 4}
                >
                  {gridValue}
                </text>
              </g>
            );
          })}

          {values.map((_, index) => {
            const x = pointX(index);
            return (
              <line
                className="audience-chart-column-line"
                key={"column-" + index}
                x1={x}
                x2={x}
                y1={CHART_TOP}
                y2={CHART_HEIGHT - CHART_BOTTOM}
              />
            );
          })}

          <polyline
            className="audience-chart-line"
            points={linePoints}
          />

          {values.map((value, index) => {
            const x = pointX(index);
            const y = pointY(value);
            return (
              <g
                aria-label={
                  CHART_MONTH_LABELS[index] +
                  " 신규 회원 " +
                  value +
                  "명"
                }
                aria-valuemax={100}
                aria-valuemin={0}
                aria-valuenow={value}
                className="audience-chart-point"
                key={"point-" + index}
                onKeyDown={(event) =>
                  handlePointKeyDown(event, index)
                }
                onPointerCancel={() => setDraggingIndex(null)}
                onPointerDown={(event) => {
                  event.preventDefault();
                  event.currentTarget.setPointerCapture(
                    event.pointerId
                  );
                  setDraggingIndex(index);
                  updatePointFromPointer(index, event);
                }}
                onPointerMove={(event) => {
                  if (draggingIndex === index) {
                    updatePointFromPointer(index, event);
                  }
                }}
                onPointerUp={(event) => {
                  if (
                    event.currentTarget.hasPointerCapture(
                      event.pointerId
                    )
                  ) {
                    event.currentTarget.releasePointerCapture(
                      event.pointerId
                    );
                  }
                  setDraggingIndex(null);
                }}
                role="slider"
                tabIndex={0}
                transform={"translate(" + x + " " + y + ")"}
              >
                <circle
                  className="audience-chart-point-hit"
                  r={27}
                />
                <circle
                  className="audience-chart-point-halo"
                  r={16}
                />
                <circle
                  className="audience-chart-point-core"
                  r={8}
                />
                <text
                  className="audience-chart-value"
                  textAnchor="middle"
                  x={0}
                  y={-25}
                >
                  {value}
                </text>
              </g>
            );
          })}

          {values.map((_, index) => (
            <text
              className="audience-chart-x-label"
              key={"label-" + index}
              textAnchor="middle"
              x={pointX(index)}
              y={CHART_HEIGHT - 20}
            >
              {CHART_MONTH_LABELS[index]}
            </text>
          ))}
        </svg>
      </div>

      <div
        aria-label="현재 차트 요약"
        className="audience-chart-stats"
      >
        <span>
          최저 <strong>{minimum}명</strong>
        </span>
        <span>
          평균 <strong>{average}명</strong>
        </span>
        <span>
          최고 <strong>{maximum}명</strong>
        </span>
      </div>

      {isClosed && <ClosedStatus />}
      <button
        className="audience-chart-analyze"
        disabled={disabled}
        onClick={() => onAnalyze([...values])}
        type="button"
      >
        {submitting ? (
          <LoaderCircle
            className="audience-chat-spinner"
            size={18}
          />
        ) : (
          <Sparkles size={18} />
        )}
        AI로 가입 추이 분석하기
      </button>
    </div>
  );
}
function ToolResult({
  copied,
  emptyLabel = "실행하면 결과가 여기에 표시됩니다.",
  onCopy,
  pendingLabel = "분석하고 있습니다",
  sectionRef,
  title,
  turn
}: {
  copied: boolean;
  emptyLabel?: string;
  onCopy: () => void;
  pendingLabel?: string;
  sectionRef: RefObject<HTMLElement | null>;
  title: string;
  turn?: ChatTurn;
}) {
  return (
    <section
      aria-live="polite"
      className="audience-tool-result"
      ref={sectionRef}
    >
      <div className="audience-tool-result-heading">
        <h3>{title}</h3>
      </div>

      {!turn ? (
        <div className="audience-tool-result-empty">
          <span aria-hidden="true">
            <Sparkles size={19} />
          </span>
          <p>{emptyLabel}</p>
        </div>
      ) : turn.status === "pending" ? (
        turn.streamedContent ? (
          <div
            className="audience-tool-result-body"
            data-streaming="true"
          >
            <p className="audience-tool-result-content audience-chat-streaming">
              {turn.streamedContent}
            </p>
          </div>
        ) : (
          <div
            aria-label="AI가 요청을 분석하고 있습니다"
            className="audience-tool-result-pending"
            role="status"
          >
            <LoaderCircle className="audience-chat-spinner" size={22} />
            <strong>{pendingLabel}</strong>
          </div>
        )
      ) : turn.result ? (
        <div
          className="audience-tool-result-body"
          data-outcome={turn.result.outcome}
        >
          <p className="audience-tool-result-content">
            {turn.result.content ?? "요청을 완료하지 못했습니다."}
          </p>
          {turn.result.content && (
            <div className="audience-tool-result-actions">
              <button
                aria-label="AI 응답 복사"
                className="audience-tool-copy"
                onClick={onCopy}
                type="button"
              >
                {copied ? <Check size={15} /> : <Copy size={15} />}
                {copied ? "복사됨" : "복사"}
              </button>
            </div>
          )}
        </div>
      ) : (
        <RequestError error={turn.error} />
      )}
    </section>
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
        <span>{formatLatency(result.latencyMs)}</span>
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

function buildCopyPrompt(selection: CopySelection) {
  return [
    "다음 선택을 바탕으로 실제 게시물에 바로 쓸 수 있는 짧고 인상적인 한국어 카피를 작성하세요.",
    "알릴 내용: " + selection.subject,
    "대상: " + selection.audience,
    "분위기: " + selection.tone,
    "선택한 조합에 어울리는 형식을 자유롭게 고르세요. 짧은 제목과 본문, 자연스러운 행동 유도 문구가 드러나게 하되 작성 과정은 설명하지 마세요. 제공되지 않은 날짜, 가격, 혜택이나 수치는 만들지 마세요."
  ]
    .join("\n")
    .slice(0, 300);
}

function buildChartAnalysisPrompt(values: number[]) {
  const data = values
    .map(
      (value, index) =>
        CHART_MONTH_LABELS[index] + " " + value + "명"
    )
    .join(", ");
  return (
    "다음은 최근 6개월 신규 회원 수입니다. " +
    data +
    ". 이 데이터에서 특히 눈에 띄는 흐름이나 변화를 중심으로 자연스럽게 해석해 주세요. 필요하다면 실무적으로 추가 확인할 점도 제안하되, 정해진 항목을 모두 나열할 필요는 없습니다. 데이터에 없는 원인은 단정하지 마세요."
  );
}
function resizeComposer(element: HTMLTextAreaElement) {
  element.style.height = "auto";
  element.style.height =
    Math.min(element.scrollHeight, 132) + "px";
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
