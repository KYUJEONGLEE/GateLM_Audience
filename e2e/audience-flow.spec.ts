import { expect, test, type Page } from "@playwright/test";

const presenterSecret =
  process.env.E2E_PRESENTER_SECRET ??
  "test-only-presenter-secret-at-least-32-characters";

test("audience sends a free prompt, gets a cache hit, then sees GateLM 429", async ({
  context,
  page
}) => {
  const consoleErrors: string[] = [];
  collectConsoleErrors(page, consoleErrors);

  await page.goto("/presenter");
  await page.getByLabel("Presenter secret").fill(presenterSecret);
  const sessionBootstrap = page.waitForResponse(
    (response) =>
      response.request().method() === "GET" &&
      response.url().endsWith("/api/presenter/session")
  );
  await page.getByRole("button", { name: "로그인" }).click();
  await sessionBootstrap;
  const firstQrButton = page.getByRole("button", { name: "QR 만들기" });
  const nextQrButton = page.getByRole("button", { name: "새 QR" });
  const sessionCreated = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().endsWith("/api/presenter/session")
  );
  if (await firstQrButton.isVisible()) {
    await firstQrButton.click();
  } else {
    await nextQrButton.click();
  }
  await sessionCreated;

  const code = (await page.locator(".presenter-qr-code").textContent())?.trim();
  expect(code).toMatch(/^[2-9A-HJ-NP-Z]{6}$/);
  await expect(page.locator(".metric-card, .control-panel, .readiness-section")).toHaveCount(0);

  const audience = await context.newPage();
  await audience.setViewportSize({ width: 390, height: 844 });
  collectConsoleErrors(audience, consoleErrors);
  let audienceRequestCount = 0;
  const requestedPrompts: string[] = [];
  const requestedServiceIds: string[] = [];
  const requestedAcceptHeaders: string[] = [];
  audience.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/api/audience/requests")) {
      audienceRequestCount += 1;
      const payload = request.postDataJSON() as {
        prompt?: string;
        serviceId?: string;
      };
      if (payload.prompt) requestedPrompts.push(payload.prompt);
      if (payload.serviceId) requestedServiceIds.push(payload.serviceId);
      requestedAcceptHeaders.push(request.headers()["accept"] ?? "");
    }
  });

  await audience.goto(`/join/${code}`);
  await expect(audience.locator(".experience-service-card")).toHaveCount(0);
  const audienceTitle = audience.getByRole("heading", {
    level: 1,
    name: "GateLM"
  });
  await expect(audienceTitle).toBeVisible();
  await expect(audience.getByText("AI 요청이 대시보드에 집계됩니다")).toBeVisible();

  const serviceTabs = audience.getByRole("tab");
  await expect(serviceTabs).toHaveCount(3);
  const chatbotTab = audience.getByRole("tab", { name: "사내 챗봇" });
  const chartTab = audience.getByRole("tab", { name: "차트 분석" });
  const scheduleTab = audience.getByRole("tab", { name: "일정 공유" });
  await expect(chatbotTab).toHaveAttribute("aria-selected", "true");
  await expect(chartTab).toHaveAttribute("aria-selected", "false");
  await expect(scheduleTab).toHaveAttribute("aria-selected", "false");

  await chartTab.click();
  await expect(chartTab).toHaveAttribute("aria-selected", "true");
  await expect(
    audience.getByRole("heading", { name: "신규 회원 가입 분석" })
  ).toBeVisible();
  const chartPoints = audience.getByRole("slider");
  await expect(chartPoints).toHaveCount(6);
  const firstPointValue = Number(
    await chartPoints.first().getAttribute("aria-valuenow")
  );
  expect(firstPointValue).toBeGreaterThanOrEqual(20);
  expect(firstPointValue).toBeLessThanOrEqual(80);
  await chartPoints.first().press("ArrowUp");
  await expect(chartPoints.first()).toHaveAttribute(
    "aria-valuenow",
    String(firstPointValue + 5)
  );
  const chartAnalyzeButton = audience.getByRole("button", {
    name: "AI로 가입 추이 분석하기"
  });
  await expect(chartAnalyzeButton).toBeEnabled();
  await chartAnalyzeButton.click();
  await expect(
    audience.getByRole("button", { name: "AI 응답 복사" })
  ).toBeVisible();
  expect(requestedServiceIds).toEqual(["meeting-summary"]);
  expect(requestedAcceptHeaders).toEqual(["text/event-stream"]);
  audienceRequestCount = 0;
  requestedPrompts.length = 0;
  requestedServiceIds.length = 0;
  requestedAcceptHeaders.length = 0;

  await scheduleTab.click();
  await expect(scheduleTab).toHaveAttribute("aria-selected", "true");
  await expect(
    audience.getByRole("heading", { name: "To Do List" })
  ).toBeVisible();
  await expect(audience.locator(".audience-calendar")).toHaveCount(0);
  await expect(audience.locator(".audience-schedule-item")).toHaveCount(5);

  const reviewStatus = audience.getByRole("group", {
    name: "연동 데이터 검수 진행 상태"
  });
  await expect(
    reviewStatus.getByRole("button", { name: "작업 중" })
  ).toHaveAttribute("aria-pressed", "true");
  await reviewStatus.getByRole("button", { name: "완료" }).click();
  await expect(
    reviewStatus.getByRole("button", { name: "완료" })
  ).toHaveAttribute("aria-pressed", "true");

  const scheduleSummaryButton = audience.getByRole("button", {
    name: "AI로 진행 현황 요약하기"
  });
  await expect(scheduleSummaryButton).toBeEnabled();
  await expect(scheduleSummaryButton).toBeInViewport();
  await scheduleSummaryButton.click();

  const sharedSummary = audience.getByText(
    "안녕하세요. 업무별 진행 현황을 공유드립니다."
  );
  await expect(sharedSummary).toBeVisible();
  await expect(sharedSummary).toBeInViewport();
  await expect(
    audience.getByRole("button", { name: "AI 응답 복사" })
  ).toBeVisible();
  expect(requestedServiceIds).toEqual(["email-translation"]);
  expect(requestedAcceptHeaders).toEqual(["text/event-stream"]);
  audienceRequestCount = 0;
  requestedPrompts.length = 0;
  requestedServiceIds.length = 0;
  requestedAcceptHeaders.length = 0;

  await chatbotTab.click();
  await expect(chatbotTab).toHaveAttribute("aria-selected", "true");

  const titleLineCount = await audience.locator(".audience-chat-heading p").evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return new Set(
      Array.from(range.getClientRects()).map((rect) => Math.round(rect.top))
    ).size;
  });
  expect(titleLineCount).toBe(1);
  await expectNoHorizontalOverflow(audience);

  const prompt = "Redis 연결 지연이 증가했을 때 확인 순서를 알려줘.";
  const textarea = audience.getByLabel("메시지");
  await textarea.fill(prompt);
  expect(audienceRequestCount).toBe(0);

  const processButton = audience.getByRole("button", { name: "요청 보내기" });
  await expect(processButton).toBeEnabled();
  await processButton.click();
  await expect(audience.locator(".audience-chat-model")).toBeVisible();
  await expect(audience.getByText("HTTP 200")).toHaveCount(0);
  await expect(audience.getByText("Cache MISS", { exact: true })).toHaveCount(0);
  await expect(audience.getByText("민감정보 없음")).toHaveCount(0);
  await expect(audience.getByText(prompt, { exact: true })).toBeVisible();
  expect(audienceRequestCount).toBe(1);
  expect(requestedPrompts).toEqual([prompt]);
  expect(requestedServiceIds).toEqual(["customer-reply"]);
  expect(requestedAcceptHeaders).toEqual(["text/event-stream"]);

  await audience.getByRole("button", { name: "같은 요청 다시 보내기" }).click();
  await expect(audience.getByText("Cache HIT", { exact: true })).toHaveCount(0);
  await expect(audience.getByText("외부 모델 호출 없이 저장된 응답을 반환했습니다.")).toBeVisible();
  expect(audienceRequestCount).toBe(2);
  expect(requestedPrompts).toEqual([prompt, prompt]);
  expect(requestedAcceptHeaders).toEqual([
    "text/event-stream",
    "text/event-stream"
  ]);

  await page.bringToFront();
  const rateLimitControlStatus = await page.evaluate(async () => {
    const authResponse = await fetch("/api/presenter/auth", { cache: "no-store" });
    const sessionResponse = await fetch("/api/presenter/session", { cache: "no-store" });
    const auth = (await authResponse.json()) as { csrfToken?: string };
    const current = (await sessionResponse.json()) as { session?: { id: string } };
    if (!auth.csrfToken || !current.session) return 500;
    const response = await fetch("/api/presenter/control", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-gatelm-audience-csrf": auth.csrfToken
      },
      body: JSON.stringify({
        action: "rate-limit-enable",
        sessionId: current.session.id
      })
    });
    return response.status;
  });
  expect(rateLimitControlStatus).toBe(200);

  await audience.bringToFront();
  await textarea.fill("환불 절차를 세 단계로 안내해줘.");
  await processButton.click();
  await expect(audience.getByText("HTTP 429")).toHaveCount(0);
  await expect(
    audience.getByText("조직의 AI 사용량 정책에 따라 새로운 AI 서비스 요청을 처리할 수 없습니다")
  ).toBeVisible();
  expect(audienceRequestCount).toBe(3);

  expect(consoleErrors).toEqual([]);
});

test("presenter control endpoint rejects an unauthenticated browser", async ({ page }) => {
  await page.goto("/presenter");
  const status = await page.evaluate(async () => {
    const response = await fetch("/api/presenter/control", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-gatelm-audience-csrf": "invalid"
      },
      body: JSON.stringify({
        action: "open",
        sessionId: "7682f24f-4667-4d20-bf82-2f0f0e9ab7f6"
      })
    });
    return response.status;
  });
  expect(status).toBe(401);
});

function collectConsoleErrors(page: Page, errors: string[]) {
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      !message.text().includes("status of 429 (Too Many Requests)")
    ) {
      errors.push(message.text());
    }
  });
  page.on("pageerror", (error) => errors.push(error.message));
}

async function expectNoHorizontalOverflow(page: Page) {
  const dimensions = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth
  }));
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth);
}
