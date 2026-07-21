import { expect, test, type Page } from "@playwright/test";

const presenterSecret =
  process.env.E2E_PRESENTER_SECRET ??
  "test-only-presenter-secret-at-least-32-characters";

test("audience sends a free prompt, gets a cache hit, then sees GateLM 429", async ({
  context,
  page
}, testInfo) => {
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

  await expect(audience.getByRole("tab")).toHaveCount(0);
  await expect(
    audience.getByRole("heading", { name: "신규 회원 가입 분석" })
  ).toHaveCount(0);
  await expect(
    audience.getByRole("heading", { name: "AI 카피 자판기" })
  ).toHaveCount(0);
  const titleLineCount = await audience.locator(".audience-chat-heading p").evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return new Set(
      Array.from(range.getClientRects()).map((rect) => Math.round(rect.top))
    ).size;
  });
  expect(titleLineCount).toBe(1);
  await expectNoHorizontalOverflow(audience);

  const prompt =
    "Redis 연결 지연이 증가했을 때 확인 순서를 알려줘. E2E " +
    testInfo.project.name +
    "-" +
    Date.now();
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
