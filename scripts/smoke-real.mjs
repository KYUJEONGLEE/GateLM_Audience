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
  const gateway = await api("/api/audience/requests", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: audienceCookie
    },
    body: JSON.stringify({
      clientRequestId: randomUUID(),
      fixtureId: "customer-reply-01",
      sessionCode: session.code,
      serviceId: "customer-reply"
    })
  });
  assertStatus(gateway.response, 200, "single Gateway request");
  if (gateway.body.result?.source !== "gateway" || gateway.body.result?.status !== 200) {
    throw new Error("Audience API did not return a verified Gateway HTTP 200 result.");
  }

  const stats = await api(
    `/api/presenter/stats?sessionId=${encodeURIComponent(session.id)}`,
    { headers: { Cookie: presenterCookie } }
  );
  assertStatus(stats.response, 200, "stats read");
  const totals = stats.body.stats.totals;
  if (totals.total !== 1 || totals.success !== 1 || totals.limited !== 0 || totals.failed !== 0) {
    throw new Error(`Unexpected real smoke totals: ${JSON.stringify(totals)}`);
  }

  process.stdout.write(
    `${JSON.stringify({
      mode: "real",
      gatewayStatus: 200,
      requests: totals.total,
      success: totals.success,
      limited: totals.limited,
      failed: totals.failed,
      verified: true
    })}\n`
  );
} finally {
  if (session && presenterCookie && csrfToken) {
    await control("close").catch(() => undefined);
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
