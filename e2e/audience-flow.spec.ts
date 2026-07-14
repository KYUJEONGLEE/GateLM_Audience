import { expect, test, type Page } from "@playwright/test";

const presenterSecret =
  process.env.E2E_PRESENTER_SECRET ??
  "test-only-presenter-secret-at-least-32-characters";

test("one audience action becomes one request, then GateLM policy produces 429", async ({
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
  await page.getByRole("button", { name: "인증하기" }).click();
  await sessionBootstrap;
  const emptyCreate = page.locator(".empty-session").getByRole("button", { name: "새 세션 만들기" });
  const panelCreate = page.locator(".session-panel").getByRole("button", { name: "새 세션" });
  if (await emptyCreate.isVisible()) {
    await emptyCreate.click();
  } else {
    await panelCreate.click();
  }

  const code = (await page.locator(".join-details > strong").textContent())?.trim();
  expect(code).toMatch(/^[2-9A-HJ-NP-Z]{6}$/);
  await page.locator(".segmented-control").getByRole("button", { name: "OPEN" }).click();
  await expect(page.getByText("OPEN", { exact: true }).first()).toBeVisible();

  const audience = await context.newPage();
  collectConsoleErrors(audience, consoleErrors);
  let audienceRequestCount = 0;
  const requestedFixtureIds: string[] = [];
  audience.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/api/audience/requests")) {
      audienceRequestCount += 1;
      const payload = request.postDataJSON() as { fixtureId?: string };
      if (payload.fixtureId) requestedFixtureIds.push(payload.fixtureId);
    }
  });

  await audience.goto(`/join/${code}`);
  await expect(audience.locator(".service-card")).toHaveCount(6);
  await expectNoHorizontalOverflow(audience);
  await page.bringToFront();
  await expect(page.getByTestId("active-audience-count")).toHaveText("1");
  await audience.bringToFront();

  const fixtureText = audience.getByTestId("request-fixture-text");
  const initialFixtureText = await fixtureText.textContent();
  await audience.getByRole("button", { name: /오늘의 운세/ }).click();
  const processButton = audience.getByRole("button", { name: "오늘 운세 보기" });
  await expect(processButton).toBeEnabled();
  await expect.poll(() => fixtureText.textContent()).not.toBe(initialFixtureText);
  expect(audienceRequestCount).toBe(0);

  const submittedFixtureText = await fixtureText.textContent();
  const submittedFixtureLabel = await audience.getByTestId("request-fixture-label").textContent();
  await processButton.click();
  await expect(audience.getByText("HTTP 200")).toBeVisible();
  await expect(audience.locator(".result-request-context")).toContainText(
    submittedFixtureLabel ?? ""
  );
  await expect
    .poll(() => audience.getByTestId("result-fixture-text").textContent())
    .toBe(submittedFixtureText);
  await expect.poll(() => fixtureText.textContent()).not.toBe(submittedFixtureText);
  await expect(audience.getByText("1", { exact: true }).first()).toBeVisible();
  expect(audienceRequestCount).toBe(1);
  expect(requestedFixtureIds).toHaveLength(1);

  await page.bringToFront();
  await expect(page.locator('.metric-card[data-tone="success"] > strong')).toHaveText("1");
  await page.getByRole("button", { name: "INACTIVE" }).click();
  await expect(page.getByRole("button", { name: "ACTIVE" })).toBeVisible();
  await audience.bringToFront();
  await expect(audience.getByText("RATE LIMIT ACTIVE", { exact: true })).toBeVisible();

  await processButton.click();
  await expect(audience.getByText("HTTP 429")).toBeVisible();
  await expect(
    audience.getByText("조직의 AI 사용량 정책에 따라 새로운 AI 서비스 요청을 처리할 수 없습니다")
  ).toBeVisible();
  expect(audienceRequestCount).toBe(2);
  expect(requestedFixtureIds).toHaveLength(2);
  expect(requestedFixtureIds[1]).not.toBe(requestedFixtureIds[0]);

  await page.bringToFront();
  await expect(page.locator('.metric-card[data-tone="limited"] > strong')).toHaveText("1");
  await expect(page.locator('.metric-card[data-tone="default"] > strong')).toHaveText("2");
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
