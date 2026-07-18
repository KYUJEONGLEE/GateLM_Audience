#!/usr/bin/env node

import { randomUUID } from "node:crypto";

const SERVICE_IDS = [
  "customer-reply",
  "meeting-summary",
  "email-translation"
];
const MAX_PARTICIPANTS = 500;
const MAX_REQUESTS_PER_PARTICIPANT = 3;
const HARD_MAX_GATEWAY_REQUESTS = 1_500;
const REQUEST_TIMEOUT_MS = 25_000;

await main().catch((error) => {
  const message = error instanceof Error ? error.message : "Unknown load simulation error.";
  process.stderr.write(`[error] ${message}\n`);
  process.exitCode = 1;
});

async function main() {
  const options = parseOptions(process.argv.slice(2));

  if (options.help) {
    printHelp();
    return;
  }

  const target = validateTarget(options);
  const random = seededRandom(options.seed);
  const plans = buildParticipantPlans(options, random);
  const plannedGatewayRequests = plans.reduce((total, plan) => total + plan.requestCount, 0);
  const estimatedPollRequests = plans.reduce(
    (total, plan) => total + Math.floor(plan.durationMs / options.pollIntervalMs),
    0
  );

  if (plannedGatewayRequests > options.maxGatewayRequests) {
    throw new Error(
      `Planned Gateway requests (${plannedGatewayRequests}) exceed --max-gateway-requests (${options.maxGatewayRequests}).`
    );
  }

  printPlan({
    target,
    plans,
    options,
    plannedGatewayRequests,
    estimatedPollRequests
  });

  if (options.dryRun) {
    process.stdout.write("[dry-run] No HTTP requests were sent.\n");
    return;
  }

  const firstClient = await joinAudience(target, options.sessionCode);
  const runtimeMode = firstClient.session.runtimeMode;

  if (firstClient.session.operationalState !== "OPEN") {
    throw new Error(
      `Session ${options.sessionCode} is ${firstClient.session.operationalState}. Open it in the presenter console before running load.`
    );
  }
  if (runtimeMode === "real" && !options.allowRealGateway) {
    throw new Error(
      "Target session uses the real Gateway adapter. Re-run with --allow-real-gateway only after confirming the presentation Project uses the intended Provider."
    );
  }

  const remainingClients = await Promise.all(
    plans.slice(1).map(() => joinAudience(target, options.sessionCode))
  );
  const clients = [firstClient, ...remainingClients];
  const uniqueCookies = new Set(clients.map((client) => client.cookie));
  if (uniqueCookies.size !== clients.length) {
    throw new Error("Audience join did not create one distinct client cookie per participant.");
  }

  const metrics = createMetrics();
  const loadStartsAt = Date.now() + options.startDelayMs;
  process.stdout.write(
    `[ready] runtime=${runtimeMode} clients=${clients.length} start-in=${formatSeconds(options.startDelayMs)}s\n`
  );

  await sleepUntil(loadStartsAt);
  metrics.startedAt = Date.now();
  const progressTimer = setInterval(() => printProgress(metrics, plannedGatewayRequests), 5_000);

  try {
    await Promise.all(
      clients.map((client, index) =>
        Promise.all([
          runParticipantClicks({
            client,
            metrics,
            options,
            plan: plans[index],
            target,
            loadStartsAt
          }),
          runParticipantPolling({
            client,
            metrics,
            options,
            plan: plans[index],
            target,
            loadStartsAt
          })
        ])
      )
    );
  } finally {
    clearInterval(progressTimer);
  }

  metrics.finishedAt = Date.now();
  printProgress(metrics, plannedGatewayRequests);
  const summary = buildSummary({
    metrics,
    options,
    plannedGatewayRequests,
    runtimeMode,
    target
  });
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);

  if (
    metrics.audienceThrottled > 0 ||
    metrics.gatewayFailed > 0 ||
    metrics.networkErrors > 0 ||
    metrics.otherResponses > 0 ||
    metrics.pollErrors > 0
  ) {
    process.exitCode = 1;
  }
}

async function runParticipantClicks({
  client,
  metrics,
  options,
  plan,
  target,
  loadStartsAt
}) {
  for (let requestIndex = 0; requestIndex < plan.offsetsMs.length; requestIndex += 1) {
    await sleepUntil(loadStartsAt + plan.offsetsMs[requestIndex]);
    const serviceId = SERVICE_IDS[(plan.participantIndex + requestIndex) % SERVICE_IDS.length];
    const fixtureId = `${serviceId}-01`;
    const startedAt = performance.now();
    metrics.requestPosts += 1;
    metrics.inFlight += 1;

    try {
      const result = await api(target, "/api/audience/requests", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: client.cookie
        },
        body: JSON.stringify({
          clientRequestId: randomUUID(),
          fixtureId,
          prompt: promptFor(serviceId, plan.participantIndex, requestIndex),
          sessionCode: options.sessionCode,
          serviceId
        })
      });
      metrics[classifyResponse(result.response, result.body)] += 1;
    } catch {
      metrics.networkErrors += 1;
    } finally {
      metrics.inFlight -= 1;
      metrics.completed += 1;
      metrics.latenciesMs.push(Math.max(0, Math.round(performance.now() - startedAt)));
    }
  }
}

async function runParticipantPolling({ client, metrics, options, plan, target, loadStartsAt }) {
  const deadline = loadStartsAt + plan.durationMs;
  let nextPollAt = loadStartsAt + options.pollIntervalMs;

  while (nextPollAt <= deadline) {
    await sleepUntil(nextPollAt);
    metrics.pollGets += 1;
    try {
      const result = await api(
        target,
        `/api/audience/sessions/${encodeURIComponent(options.sessionCode)}`,
        { headers: { Cookie: client.cookie } }
      );
      if (result.response.status !== 200) metrics.pollErrors += 1;
    } catch {
      metrics.pollErrors += 1;
    }
    nextPollAt += options.pollIntervalMs;
  }
}

async function joinAudience(target, sessionCode) {
  const joined = await api(
    target,
    `/api/audience/sessions/${encodeURIComponent(sessionCode)}`
  );
  if (joined.response.status !== 200) {
    throw new Error(
      `Audience join returned HTTP ${joined.response.status} for session ${sessionCode}.`
    );
  }
  const cookie = readCookie(joined.response);
  const session = joined.body?.session;
  if (
    !session ||
    !["fixture", "real"].includes(session.runtimeMode) ||
    !["OPEN", "RATE_LIMIT_ACTIVE", "CLOSED"].includes(session.operationalState)
  ) {
    throw new Error("Audience join returned an invalid session payload.");
  }
  return { cookie, session };
}

async function api(target, path, init = {}) {
  const response = await fetch(new URL(path, target), {
    ...init,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: {
      Accept: "application/json",
      Origin: target.origin,
      ...(init.headers ?? {})
    }
  });
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  return { response, body };
}

function classifyResponse(response, body) {
  const result = body?.result;
  if (response.status === 200 && result?.source === "gateway" && result.status === 200) {
    return "success";
  }
  if (response.status === 429 && result?.source === "gateway" && result.status === 429) {
    return "gatewayLimited";
  }
  if (response.status === 429 && body?.error?.code === "audience_throttled") {
    return "audienceThrottled";
  }
  if (response.status === 502 && result?.source === "gateway") {
    return "gatewayFailed";
  }
  return "otherResponses";
}

function promptFor(serviceId, participantIndex, requestIndex) {
  const marker = `${participantIndex + 1}-${requestIndex + 1}`;

  if (serviceId === "meeting-summary") {
    const values = Array.from(
      { length: 6 },
      (_, monthIndex) => 25 + ((participantIndex * 7 + requestIndex * 11 + monthIndex * 13) % 71)
    );
    return `Analyze January-to-June new-customer counts: ${values.join(", ")}. Write no more than four sentences. Load marker: ${marker}.`;
  }

  if (serviceId === "email-translation") {
    const designStatus = participantIndex % 2 === 0 ? "in progress" : "scheduled";
    return `Write a concise client-facing schedule update: content collection=completed; design=${designStatus}; data review=in progress; guide=scheduled; training=scheduled. Load marker: ${marker}.`;
  }

  return `Give two practical tips for prioritizing today's work. Load marker: ${marker}.`;
}

function createMetrics() {
  return {
    startedAt: 0,
    finishedAt: 0,
    requestPosts: 0,
    completed: 0,
    inFlight: 0,
    pollGets: 0,
    pollErrors: 0,
    success: 0,
    gatewayLimited: 0,
    audienceThrottled: 0,
    gatewayFailed: 0,
    networkErrors: 0,
    otherResponses: 0,
    latenciesMs: []
  };
}

function buildParticipantPlans(options, random) {
  return Array.from({ length: options.participants }, (_, participantIndex) => {
    const durationMs =
      randomInteger(random, options.minDurationSeconds, options.maxDurationSeconds) * 1_000;
    const requestCount = randomInteger(
      random,
      options.minRequestsPerParticipant,
      options.maxRequestsPerParticipant
    );
    const firstClickJitterMs = Math.floor(random() * Math.min(1_500, durationMs / 4));
    const usableDurationMs = Math.max(0, durationMs - firstClickJitterMs);
    const spacingMs = requestCount > 1 ? usableDurationMs / (requestCount - 1) : 0;
    const offsetsMs = Array.from({ length: requestCount }, (_, requestIndex) => {
      if (requestCount === 1) return firstClickJitterMs;
      const base = firstClickJitterMs + requestIndex * spacingMs;
      const jitter = (random() - 0.5) * Math.min(500, spacingMs * 0.3);
      return Math.max(0, Math.min(durationMs, Math.round(base + jitter)));
    }).sort((left, right) => left - right);

    return { participantIndex, durationMs, requestCount, offsetsMs };
  });
}

function buildSummary({ metrics, options, plannedGatewayRequests, runtimeMode, target }) {
  const sortedLatencies = [...metrics.latenciesMs].sort((left, right) => left - right);
  const gatewayOutcomes = metrics.success + metrics.gatewayLimited + metrics.gatewayFailed;
  return {
    target: target.origin,
    sessionCode: options.sessionCode,
    runtimeMode,
    participants: options.participants,
    durationRangeSeconds: [options.minDurationSeconds, options.maxDurationSeconds],
    plannedGatewayRequests,
    httpRequests: {
      audienceJoins: options.participants,
      sessionPolls: metrics.pollGets,
      requestPosts: metrics.requestPosts
    },
    gatewayOutcomes: {
      total: gatewayOutcomes,
      success: metrics.success,
      limited: metrics.gatewayLimited,
      failed: metrics.gatewayFailed
    },
    audienceOutcomes: {
      throttledBeforeGateway: metrics.audienceThrottled,
      otherResponses: metrics.otherResponses,
      networkErrors: metrics.networkErrors,
      pollErrors: metrics.pollErrors
    },
    latencyMs: {
      p50: percentile(sortedLatencies, 50),
      p95: percentile(sortedLatencies, 95),
      p99: percentile(sortedLatencies, 99),
      max: sortedLatencies.at(-1) ?? 0
    },
    elapsedSeconds: Number(
      ((metrics.finishedAt - metrics.startedAt) / 1_000).toFixed(1)
    )
  };
}

function printPlan({ target, plans, options, plannedGatewayRequests, estimatedPollRequests }) {
  const durations = plans.map((plan) => plan.durationMs / 1_000);
  process.stdout.write(
    [
      `[plan] target=${target.origin} session=${options.sessionCode}`,
      `[plan] participants=${options.participants} duration=${Math.min(...durations)}-${Math.max(...durations)}s`,
      `[plan] HTTP=${options.participants} join GETs + about ${estimatedPollRequests} poll GETs + ${plannedGatewayRequests} request POSTs`,
      "[plan] Each request POST is unique, sequential per participant, never retried, and can cause at most one Gateway request."
    ].join("\n") + "\n"
  );
}

function printProgress(metrics, plannedGatewayRequests) {
  const elapsedSeconds = metrics.startedAt
    ? Math.max(0, Math.round((Date.now() - metrics.startedAt) / 1_000))
    : 0;
  process.stdout.write(
    `[t+${String(elapsedSeconds).padStart(2, "0")}s] posts=${metrics.requestPosts}/${plannedGatewayRequests} complete=${metrics.completed} in-flight=${metrics.inFlight} 200=${metrics.success} gateway-429=${metrics.gatewayLimited} audience-429=${metrics.audienceThrottled} failed=${metrics.gatewayFailed + metrics.networkErrors + metrics.otherResponses} polls=${metrics.pollGets}\n`
  );
}

function validateTarget(options) {
  let target;
  try {
    target = new URL(options.origin);
  } catch {
    throw new Error("--origin must be an absolute HTTP or HTTPS URL.");
  }
  if (!["http:", "https:"].includes(target.protocol)) {
    throw new Error("--origin must use HTTP or HTTPS.");
  }
  const local = ["localhost", "127.0.0.1", "[::1]", "::1"].includes(target.hostname);
  if (!local && target.protocol !== "https:") {
    throw new Error("Non-local load targets must use HTTPS.");
  }
  if (!local && options.confirmHost !== target.host) {
    throw new Error(
      `External target requires --confirm-host ${target.host}. This prevents accidental load against the wrong deployment.`
    );
  }
  return new URL(target.origin);
}

function parseOptions(args) {
  const values = new Map();
  const flags = new Set();
  const valueNames = new Set([
    "origin",
    "session",
    "participants",
    "min-duration",
    "max-duration",
    "min-requests",
    "max-requests",
    "poll-interval",
    "start-delay",
    "max-gateway-requests",
    "seed",
    "confirm-host"
  ]);
  const flagNames = new Set(["allow-real-gateway", "dry-run", "help"]);

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (!argument.startsWith("--")) {
      throw new Error(`Unexpected argument: ${argument}`);
    }
    const name = argument.slice(2);
    if (flagNames.has(name)) {
      flags.add(name);
      continue;
    }
    if (!valueNames.has(name)) {
      throw new Error(`Unknown option: --${name}`);
    }
    const value = args[index + 1];
    if (!value || value.startsWith("--")) {
      throw new Error(`--${name} requires a value.`);
    }
    values.set(name, value);
    index += 1;
  }

  const participants = integerOption(values, "participants", 120, 1, MAX_PARTICIPANTS);
  const minDurationSeconds = integerOption(values, "min-duration", 10, 5, 60);
  const maxDurationSeconds = integerOption(values, "max-duration", 20, 5, 60);
  const minRequestsPerParticipant = integerOption(
    values,
    "min-requests",
    1,
    1,
    MAX_REQUESTS_PER_PARTICIPANT
  );
  const maxRequestsPerParticipant = integerOption(
    values,
    "max-requests",
    2,
    1,
    MAX_REQUESTS_PER_PARTICIPANT
  );
  const pollIntervalSeconds = integerOption(values, "poll-interval", 2, 1, 30);
  const startDelaySeconds = integerOption(values, "start-delay", 5, 0, 30);
  const maxGatewayRequests = integerOption(
    values,
    "max-gateway-requests",
    240,
    1,
    HARD_MAX_GATEWAY_REQUESTS
  );
  const seed = integerOption(values, "seed", 20_260_714, 1, 2_147_483_647);
  const sessionCode = (values.get("session") ?? process.env.LOAD_SESSION_CODE ?? "")
    .trim()
    .toUpperCase();

  if (!/^[2-9A-HJ-NP-Z]{6}$/.test(sessionCode) && !flags.has("help")) {
    throw new Error("--session must be a valid six-character audience session code.");
  }
  if (minDurationSeconds > maxDurationSeconds) {
    throw new Error("--min-duration cannot exceed --max-duration.");
  }
  if (minRequestsPerParticipant > maxRequestsPerParticipant) {
    throw new Error("--min-requests cannot exceed --max-requests.");
  }

  return {
    help: flags.has("help"),
    dryRun: flags.has("dry-run"),
    allowRealGateway:
      flags.has("allow-real-gateway") || process.env.LOAD_ALLOW_REAL_GATEWAY === "true",
    origin: values.get("origin") ?? process.env.LOAD_ORIGIN ?? "http://127.0.0.1:3100",
    sessionCode,
    participants,
    minDurationSeconds,
    maxDurationSeconds,
    minRequestsPerParticipant,
    maxRequestsPerParticipant,
    pollIntervalMs: pollIntervalSeconds * 1_000,
    startDelayMs: startDelaySeconds * 1_000,
    maxGatewayRequests,
    seed,
    confirmHost: values.get("confirm-host") ?? process.env.LOAD_CONFIRM_HOST ?? ""
  };
}

function integerOption(values, name, defaultValue, minimum, maximum) {
  const raw = values.get(name);
  const value = raw === undefined ? defaultValue : Number(raw);
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new Error(`--${name} must be an integer from ${minimum} to ${maximum}.`);
  }
  return value;
}

function readCookie(response) {
  const value = response.headers.get("set-cookie")?.split(";", 1)[0];
  if (!value) throw new Error("Audience join did not return a client cookie.");
  return value;
}

function randomInteger(random, minimum, maximum) {
  return minimum + Math.floor(random() * (maximum - minimum + 1));
}

function seededRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let result = value;
    result = Math.imul(result ^ (result >>> 15), result | 1);
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
    return ((result ^ (result >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function percentile(sortedValues, targetPercentile) {
  if (sortedValues.length === 0) return 0;
  const index = Math.min(
    sortedValues.length - 1,
    Math.max(0, Math.ceil((targetPercentile / 100) * sortedValues.length) - 1)
  );
  return sortedValues[index];
}

function formatSeconds(milliseconds) {
  return Number((milliseconds / 1_000).toFixed(1));
}

function sleepUntil(timestamp) {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, timestamp - Date.now())));
}

function printHelp() {
  process.stdout.write(`Audience load simulation

Usage:
  npm run test:load:audience -- --session G4EFL2

Defaults model 120 audience members making 1-2 sequential requests each over 10-20 seconds.
The 500-person ceiling protects this load simulator only; the audience application has no participant cap.
The script also reproduces the UI's two-second session polling. Request POSTs are never retried.

Options:
  --origin URL                  Audience deployment (default http://127.0.0.1:3100)
  --session CODE               Existing OPEN audience session code
  --participants N             Virtual audience members, max 500 (default 120)
  --min-duration N             Minimum participant duration in seconds (default 10)
  --max-duration N             Maximum participant duration in seconds (default 20)
  --min-requests N             Minimum requests per participant (default 1)
  --max-requests N             Maximum requests per participant, max 3 (default 2)
  --poll-interval N            Session polling interval in seconds (default 2)
  --start-delay N              Delay after joins before traffic starts (default 5)
  --max-gateway-requests N     Hard plan cap, max 1500 (default 240)
  --seed N                     Deterministic schedule seed (default 20260714)
  --confirm-host HOST          Required exact host for non-local targets
  --allow-real-gateway         Required when the target reports real runtime mode
  --dry-run                    Print the plan without sending HTTP requests
  --help                       Show this help
`);
}
