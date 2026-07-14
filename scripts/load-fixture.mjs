import { randomUUID } from "node:crypto";

const origin = process.env.APP_ORIGIN ?? "http://127.0.0.1:3100";
const presenterSecret = process.env.PRESENTER_SECRET;
const participantCount = Math.min(
  100,
  Math.max(1, Number.parseInt(process.env.LOAD_PARTICIPANTS ?? "100", 10))
);

if (process.env.AUDIENCE_RUNTIME_MODE !== "fixture") {
  throw new Error("Fixture load verification refuses to run outside fixture mode.");
}
if (!presenterSecret) {
  throw new Error("PRESENTER_SECRET is required for fixture load verification.");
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
  if (login.body.runtimeMode !== "fixture") {
    throw new Error("Server is not running in fixture mode.");
  }
  presenterCookie = readCookie(login.response);
  csrfToken = login.body.csrfToken;

  const created = await api("/api/presenter/session", {
    method: "POST",
    headers: presenterHeaders()
  });
  assertStatus(created.response, 200, "session creation");
  session = created.body.session;
  await control("challenge-start");

  const clients = await Promise.all(
    Array.from({ length: participantCount }, async () => {
      const joined = await api(`/api/audience/sessions/${session.code}`);
      assertStatus(joined.response, 200, "audience join");
      return readCookie(joined.response);
    })
  );

  const successStatuses = await runWave(clients);
  assertEveryStatus(successStatuses, 200, "open wave");

  await control("rate-limit-enable");
  const limitedStatuses = await runWave(clients);
  assertEveryStatus(limitedStatuses, 429, "rate-limited wave");

  const stats = await api(
    `/api/presenter/stats?sessionId=${encodeURIComponent(session.id)}`,
    { headers: { Cookie: presenterCookie } }
  );
  assertStatus(stats.response, 200, "stats read");
  const totals = stats.body.stats.totals;
  const expectedTotal = participantCount * 2;
  if (
    totals.total !== expectedTotal ||
    totals.success !== participantCount ||
    totals.limited !== participantCount ||
    totals.failed !== 0
  ) {
    throw new Error(`Unexpected fixture totals: ${JSON.stringify(totals)}`);
  }

  process.stdout.write(
    `${JSON.stringify({
      mode: "fixture",
      participants: participantCount,
      requests: expectedTotal,
      success: totals.success,
      limited: totals.limited,
      failed: totals.failed,
      verified: true
    })}\n`
  );
} finally {
  if (session && presenterCookie && csrfToken) {
    await control("rate-limit-disable").catch(() => undefined);
    await control("challenge-end").catch(() => undefined);
  }
}

async function runWave(cookies) {
  const serviceIds = [
    "customer-reply",
    "meeting-summary",
    "email-translation",
    "daily-fortune",
    "recipe-recommender",
    "smart-completion"
  ];
  return Promise.all(
    cookies.map(async (cookie, index) => {
      const serviceId = serviceIds[index % serviceIds.length];
      const fixtureNumber = (Math.floor(index / serviceIds.length) % 10) + 1;
      const response = await api("/api/audience/requests", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookie
        },
        body: JSON.stringify({
          clientRequestId: randomUUID(),
          fixtureId: `${serviceId}-${String(fixtureNumber).padStart(2, "0")}`,
          sessionCode: session.code,
          serviceId
        })
      });
      return response.response.status;
    })
  );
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
  const response = await fetch(new URL(path, origin), {
    ...init,
    headers: { Origin: origin, ...(init.headers ?? {}) }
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

function assertEveryStatus(statuses, expected, step) {
  const counts = Object.fromEntries(
    [...new Set(statuses)].map((status) => [status, statuses.filter((value) => value === status).length])
  );
  if (statuses.some((status) => status !== expected)) {
    throw new Error(`${step} returned unexpected statuses: ${JSON.stringify(counts)}`);
  }
}
