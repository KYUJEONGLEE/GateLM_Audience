import { randomUUID } from "node:crypto";

import { Redis } from "@upstash/redis";

if (process.env.REDIS_BACKEND !== "upstash") {
  throw new Error("Upstash smoke verification requires REDIS_BACKEND=upstash.");
}

const url = process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN;
if (!url || !token || new URL(url).protocol !== "https:") {
  throw new Error("Upstash smoke verification is not configured.");
}

const redis = new Redis({ url, token, readYourWrites: true });
const prefix = `gatelm-audience:probe:${randomUUID()}`;
const keys = {
  claim: `${prefix}:claim`,
  hash: `${prefix}:hash`,
  result: `${prefix}:result`,
  window: `${prefix}:window`
};
const fixedWindowScript = `
  local count = redis.call('INCR', KEYS[1])
  if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
  local ttl = redis.call('TTL', KEYS[1])
  return { count, ttl }
`;

let checks;
let cleanupSucceeded = true;

try {
  const firstClaim = await redis.set(keys.claim, "1", { nx: true, ex: 60 });
  const repeatedClaim = await redis.set(keys.claim, "1", { nx: true, ex: 60 });

  await redis.hset(keys.hash, { total: "0" });
  await redis
    .multi()
    .hincrby(keys.hash, "total", 1)
    .set(keys.result, JSON.stringify({ ok: true }), { ex: 60 })
    .exec();

  const hash = await redis.hgetall(keys.hash);
  const storedResult = await redis.get(keys.result);
  const firstWindow = await redis.eval(fixedWindowScript, [keys.window], [60]);
  const secondWindow = await redis.eval(fixedWindowScript, [keys.window], [60]);

  checks = {
    setNx: firstClaim === "OK" && repeatedClaim === null,
    transactionCounter: Number(hash?.total) === 1,
    resultRoundTrip: readResultFlag(storedResult),
    fixedWindow:
      Array.isArray(firstWindow) &&
      Number(firstWindow[0]) === 1 &&
      Array.isArray(secondWindow) &&
      Number(secondWindow[0]) === 2
  };

  if (Object.values(checks).some((passed) => !passed)) {
    throw new Error("Upstash smoke verification failed.");
  }
} finally {
  for (const key of Object.values(keys)) {
    try {
      await redis.del(key);
    } catch {
      cleanupSucceeded = false;
    }
  }
}

if (!cleanupSucceeded) {
  throw new Error("Upstash smoke verification cleanup failed.");
}

process.stdout.write(
  `${JSON.stringify({
    backend: "upstash",
    ...checks,
    cleanup: true,
    verified: true
  })}\n`
);

function readResultFlag(value) {
  if (value && typeof value === "object") {
    return value.ok === true;
  }
  if (typeof value !== "string") {
    return false;
  }
  try {
    return JSON.parse(value).ok === true;
  } catch {
    return false;
  }
}
