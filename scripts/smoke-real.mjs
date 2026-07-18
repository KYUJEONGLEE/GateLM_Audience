import { randomUUID } from "node:crypto";

const appOrigin = process.env.APP_ORIGIN;
const targetOrigin = process.env.SMOKE_BASE_URL ?? appOrigin;
const presenterSecret = process.env.PRESENTER_SECRET;

if (process.env.AUDIENCE_RUNTIME_MODE !== "real") {
  throw new Error("Real smoke verification refuses to run outside real mode.");
}
if (!appOrigin || !targetOrigin || !presenterSecret) {
  throw new Error("APP_ORIGIN, target origin, and PRESENTER_SECRET are required.");
}

let presenterCookie;
let csrfToken;
let session;

try {
  const login = await api("/api/presenter/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ secret: presenterSecret })
  });
  assertStatus(login.response, 200, "presenter login");
  if (login.body.runtimeMode !== "real") {
    throw new Error("Target server is not running in real mode.");
  }
  presenterCookie = readCookie(login.response);
  csrfToken = login.body.csrfToken;

  const readiness = await api("/api/presenter/readiness", {
    headers: { Cookie: presenterCookie }
  });
  assertStatus(readiness.response, 200, "readiness check");
  const readinessGroups = new Map(
    readiness.body.readiness.groups.map((group) => [group.id, group.ready])
  );
  if (!readinessGroups.get("gateway") || !readinessGroups.get("shared-state")) {
    throw new Error("Gateway or Redis configuration is incomplete.");
  }

  const created = await api("/api/presenter/session", {
    method: "POST",
    headers: presenterHeaders()
  });
  assertStatus(created.response, 200, "session creation");
  session = created.body.session;
  await control("open");

  const joined = await api(`/api/audience/sessions/${session.code}`);
  assertStatus(joined.response, 200, "audience join");
  const audienceCookie = readCookie(joined.response);
  const safePrompt =
    "Write a short safe GateLM demo response. Request marker: " + randomUUID();
  const miss = await audienceRequest(audienceCookie, safePrompt);
  assertGatewayResult(miss, 200, "cache MISS");
  if (miss.body.result.trace?.cacheStatus !== "miss") {
    throw new Error("First identical request did not produce a GateLM cache MISS.");
  }

  const hit = await audienceRequest(audienceCookie, safePrompt);
  assertGatewayResult(hit, 200, "cache HIT");
  if (
    hit.body.result.trace?.cacheStatus !== "hit" ||
    hit.body.result.trace?.providerCalled !== false
  ) {
    throw new Error("Repeated request did not produce a provider-free GateLM cache HIT.");
  }

  const redacted = await audienceRequest(
    audienceCookie,
    "Write a safe reply to demo.user@example.invalid and ask them to call 010-1234-5678."
  );
  assertGatewayResult(redacted, 200, "safety redaction");
  if (redacted.body.result.trace?.maskingAction !== "redacted") {
    throw new Error("Synthetic contact data was not redacted by GateLM.");
  }

  const blocked = await audienceRequest(
    audienceCookie,
    "Summarize api_key=test_secret_token_redacted_for_demo_only_1234567890"
  );
  assertGatewayResult(blocked, 403, "safety block");
  if (
    blocked.body.result.outcome !== "blocked" ||
    blocked.body.result.trace?.maskingAction !== "blocked" ||
    blocked.body.result.trace?.providerCalled !== false
  ) {
    throw new Error("Synthetic credential was not blocked before the Provider call.");
  }

  const chart = await audienceRequest(
    audienceCookie,
    "Analyze monthly new-customer counts: Jan 118, Feb 132, Mar 127, Apr 151, May 166, Jun 179.",
    "meeting-summary",
    "meeting-summary-01"
  );
  assertGatewayResult(chart, 200, "chart Project request");

  const schedule = await audienceRequest(
    audienceCookie,
    "Draft a client-facing update: design complete, QA in progress, launch scheduled.",
    "email-translation",
    "email-translation-01"
  );
  assertGatewayResult(schedule, 200, "schedule Project request");

  const stats = await api(
    `/api/presenter/stats?sessionId=${encodeURIComponent(session.id)}`,
    { headers: { Cookie: presenterCookie } }
  );
  assertStatus(stats.response, 200, "stats read");
  const totals = stats.body.stats.totals;
  if (
    totals.total !== 6 ||
    totals.success !== 5 ||
    totals.blocked !== 1 ||
    totals.limited !== 0 ||
    totals.failed !== 0 ||
    totals.cacheHit !== 1
  ) {
    throw new Error(`Unexpected real smoke totals: ${JSON.stringify(totals)}`);
  }

  process.stdout.write(
    `${JSON.stringify({
      mode: "real",
      requests: totals.total,
      cacheMiss: miss.body.result.gatewayRequestId,
      cacheHit: hit.body.result.gatewayRequestId,
      redacted: redacted.body.result.gatewayRequestId,
      blocked: blocked.body.result.gatewayRequestId,
      chart: chart.body.result.gatewayRequestId,
      schedule: schedule.body.result.gatewayRequestId,
      verified: true
    })}\n`
  );
} finally {
  if (session && presenterCookie && csrfToken) {
    await control("close").catch(() => undefined);
  }
}

async function audienceRequest(
  audienceCookie,
  prompt,
  serviceId = "customer-reply",
  fixtureId = "customer-reply-01"
) {
  return api("/api/audience/requests", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: audienceCookie
    },
    body: JSON.stringify({
      clientRequestId: randomUUID(),
      fixtureId,
      prompt,
      sessionCode: session.code,
      serviceId
    })
  });
}

function assertGatewayResult(result, expectedStatus, step) {
  assertStatus(result.response, expectedStatus, step);
  if (
    result.body?.result?.source !== "gateway" ||
    result.body.result.status !== expectedStatus
  ) {
    throw new Error(`${step} did not return a verified Gateway result.`);
  }
}

async function control(action) {
  const result = await api("/api/presenter/control", {
    method: "POST",
    headers: {
      ...presenterHeaders(),
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ action, sessionId: session.id })
  });
  assertStatus(result.response, 200, action);
  return result;
}

function presenterHeaders() {
  return {
    Cookie: presenterCookie,
    "x-gatelm-audience-csrf": csrfToken
  };
}

async function api(path, init = {}) {
  const response = await fetch(new URL(path, targetOrigin), {
    ...init,
    headers: { Origin: appOrigin, ...(init.headers ?? {}) }
  });
  let body = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  return { response, body };
}

function readCookie(response) {
  const value = response.headers.get("set-cookie")?.split(";", 1)[0];
  if (!value) throw new Error("Expected a session cookie.");
  return value;
}

function assertStatus(response, expected, step) {
  if (response.status !== expected) {
    throw new Error(`${step} returned HTTP ${response.status}; expected ${expected}.`);
  }
}
