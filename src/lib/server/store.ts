import "server-only";

import { randomInt, randomUUID } from "node:crypto";
import { Redis as UpstashRedis } from "@upstash/redis";
import { createClient, type RedisClientType } from "redis";

import { getServerEnv } from "@/lib/server/env";
import {
  emptyStatsSnapshot,
  SERVICE_IDS,
  type AudienceRequestResult,
  type ServiceId,
  type ServiceStats,
  type SessionRecord,
  type StatsSnapshot
} from "@/lib/shared/types";

const PREFIX = "gatelm-audience:v1";
const REQUEST_CLAIM_SECONDS = 10 * 60;
const REQUEST_RESULT_SECONDS = 60 * 60;
const AUDIENCE_ACTIVE_WINDOW_MS = 15_000;
const AUDIENCE_PRESENCE_SECONDS = 60;
const AUDIENCE_ASSIGNMENT_SECONDS = 12 * 60 * 60;
const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const ASSIGN_AUDIENCE_NUMBER_SCRIPT = `
  local existing = redis.call('GET', KEYS[1])
  if existing then return tonumber(existing) end
  local sequence = redis.call('INCR', KEYS[2])
  redis.call('SET', KEYS[1], tostring(sequence), 'EX', ARGV[1])
  redis.call('EXPIRE', KEYS[2], ARGV[1])
  return sequence
`;
const FIXED_WINDOW_SCRIPT = `
  local count = redis.call('INCR', KEYS[1])
  if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
  local ttl = redis.call('TTL', KEYS[1])
  return { count, ttl }
`;

export type SessionPatch = Partial<
  Pick<
    SessionRecord,
    "access" | "challengeActive" | "emergencyStopped" | "rateLimitActive"
  >
>;

export type FixedWindowResult = {
  allowed: boolean;
  count: number;
  retryAfterSeconds: number;
};

export interface AudienceStore {
  createSession(): Promise<SessionRecord>;
  getCurrentSession(): Promise<SessionRecord | null>;
  getSessionByCode(code: string): Promise<SessionRecord | null>;
  getSessionById(id: string): Promise<SessionRecord | null>;
  updateSession(id: string, patch: SessionPatch): Promise<SessionRecord | null>;
  claimRequest(sessionId: string, requestId: string): Promise<boolean>;
  getRequestResult(sessionId: string, requestId: string): Promise<AudienceRequestResult | null>;
  recordRequestResult(sessionId: string, result: AudienceRequestResult): Promise<void>;
  touchAudiencePresence(sessionId: string, clientId: string, seenAtMs?: number): Promise<void>;
  getOrAssignAudienceNumber(sessionId: string, clientId: string): Promise<number>;
  getStats(sessionId: string): Promise<StatsSnapshot>;
  consumeFixedWindow(
    bucket: string,
    limit: number,
    windowSeconds: number
  ): Promise<FixedWindowResult>;
}

class MemoryAudienceStore implements AudienceStore {
  constructor(private readonly state: MemoryState) {}

  async createSession(): Promise<SessionRecord> {
    let code = createSessionCode();
    while (this.state.sessionIdByCode.has(code)) {
      code = createSessionCode();
    }

    const now = new Date().toISOString();
    const session: SessionRecord = {
      id: randomUUID(),
      code,
      access: "CLOSED",
      challengeActive: false,
      emergencyStopped: false,
      rateLimitActive: false,
      createdAt: now,
      updatedAt: now
    };
    this.state.sessions.set(session.id, session);
    this.state.sessionIdByCode.set(code, session.id);
    this.state.currentSessionId = session.id;
    return structuredClone(session);
  }

  async getCurrentSession() {
    return this.state.currentSessionId
      ? this.getSessionById(this.state.currentSessionId)
      : null;
  }

  async getSessionByCode(code: string) {
    const id = this.state.sessionIdByCode.get(code);
    return id ? this.getSessionById(id) : null;
  }

  async getSessionById(id: string) {
    const session = this.state.sessions.get(id);
    return session ? structuredClone(session) : null;
  }

  async updateSession(id: string, patch: SessionPatch) {
    const session = this.state.sessions.get(id);
    if (!session) {
      return null;
    }
    const updated = { ...session, ...patch, updatedAt: new Date().toISOString() };
    this.state.sessions.set(id, updated);
    return structuredClone(updated);
  }

  async claimRequest(sessionId: string, requestId: string) {
    const key = requestKey(sessionId, requestId);
    if (this.state.claims.has(key)) {
      return false;
    }
    this.state.claims.add(key);
    return true;
  }

  async getRequestResult(sessionId: string, requestId: string) {
    return this.state.results.get(requestKey(sessionId, requestId)) ?? null;
  }

  async recordRequestResult(sessionId: string, result: AudienceRequestResult) {
    this.state.results.set(requestKey(sessionId, result.clientRequestId), result);
    const snapshot = this.state.stats.get(sessionId) ?? emptyStatsSnapshot();
    incrementStats(snapshot.totals, result);
    incrementStats(snapshot.byService[result.serviceId], result);
    this.state.stats.set(sessionId, snapshot);
  }

  async touchAudiencePresence(sessionId: string, clientId: string, seenAtMs = Date.now()) {
    const presence = this.state.presence.get(sessionId) ?? new Map<string, number>();
    presence.set(clientId, seenAtMs);
    this.state.presence.set(sessionId, presence);
  }

  async getOrAssignAudienceNumber(sessionId: string, clientId: string) {
    const assignments =
      this.state.audienceNumbers.get(sessionId) ?? new Map<string, number>();
    const existing = assignments.get(clientId);
    if (existing !== undefined) return existing;

    const sequence = (this.state.audienceSequences.get(sessionId) ?? 0) + 1;
    assignments.set(clientId, sequence);
    this.state.audienceNumbers.set(sessionId, assignments);
    this.state.audienceSequences.set(sessionId, sequence);
    return sequence;
  }

  async getStats(sessionId: string) {
    const snapshot = structuredClone(this.state.stats.get(sessionId) ?? emptyStatsSnapshot());
    snapshot.activeAudienceCount = countActiveMemoryAudience(
      this.state.presence.get(sessionId),
      Date.now() - AUDIENCE_ACTIVE_WINDOW_MS
    );
    return snapshot;
  }

  async consumeFixedWindow(bucket: string, limit: number, windowSeconds: number) {
    const now = Date.now();
    const existing = this.state.windows.get(bucket);
    const window =
      existing && existing.expiresAt > now
        ? existing
        : { count: 0, expiresAt: now + windowSeconds * 1000 };
    window.count += 1;
    this.state.windows.set(bucket, window);
    return {
      allowed: window.count <= limit,
      count: window.count,
      retryAfterSeconds: Math.max(1, Math.ceil((window.expiresAt - now) / 1000))
    };
  }
}

type RedisCounter = Exclude<keyof ServiceStats, "total">;

interface AudienceRedisBackend {
  setIfAbsent(key: string, value: string, ttlSeconds?: number): Promise<boolean>;
  getString(key: string): Promise<string | null>;
  getHash(key: string): Promise<Record<string, unknown> | null>;
  setHash(key: string, values: Record<string, string>): Promise<void>;
  writeSession(
    sessionStorageKey: string,
    values: Record<string, string>,
    currentKey: string,
    sessionId: string
  ): Promise<void>;
  recordResult(
    statsKeys: string[],
    counters: RedisCounter[],
    resultStorageKey: string,
    serializedResult: string,
    ttlSeconds: number
  ): Promise<void>;
  touchPresence(
    key: string,
    clientId: string,
    seenAtMs: number,
    ttlSeconds: number
  ): Promise<void>;
  countPresence(key: string, activeAfterMs: number): Promise<number>;
  getOrAssignAudienceNumber(
    assignmentKey: string,
    counterKey: string,
    ttlSeconds: number
  ): Promise<number>;
  consumeFixedWindow(key: string, windowSeconds: number): Promise<[number, number]>;
  close(): Promise<void>;
}

export class RedisAudienceStore implements AudienceStore {
  constructor(private readonly redis: AudienceRedisBackend) {}

  async createSession(): Promise<SessionRecord> {
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const id = randomUUID();
      const code = createSessionCode();
      const claimed = await this.redis.setIfAbsent(codeKey(code), id);
      if (!claimed) {
        continue;
      }

      const now = new Date().toISOString();
      const session: SessionRecord = {
        id,
        code,
        access: "CLOSED",
        challengeActive: false,
        emergencyStopped: false,
        rateLimitActive: false,
        createdAt: now,
        updatedAt: now
      };
      await this.redis.writeSession(
        sessionKey(id),
        serializeSession(session),
        currentSessionKey(),
        id
      );
      return session;
    }

    throw new Error("Unable to allocate a participation code.");
  }

  async getCurrentSession() {
    const id = await this.redis.getString(currentSessionKey());
    return id ? this.getSessionById(id) : null;
  }

  async getSessionByCode(code: string) {
    const id = await this.redis.getString(codeKey(code));
    return id ? this.getSessionById(id) : null;
  }

  async getSessionById(id: string) {
    const raw = await this.redis.getHash(sessionKey(id));
    return raw && Object.keys(raw).length > 0 ? deserializeSession(raw) : null;
  }

  async updateSession(id: string, patch: SessionPatch) {
    const values: Record<string, string> = { updatedAt: new Date().toISOString() };
    if (patch.access !== undefined) values.access = patch.access;
    if (patch.challengeActive !== undefined) values.challengeActive = bool(patch.challengeActive);
    if (patch.emergencyStopped !== undefined) values.emergencyStopped = bool(patch.emergencyStopped);
    if (patch.rateLimitActive !== undefined) values.rateLimitActive = bool(patch.rateLimitActive);
    await this.redis.setHash(sessionKey(id), values);
    return this.getSessionById(id);
  }

  async claimRequest(sessionId: string, requestId: string) {
    return this.redis.setIfAbsent(
      claimKey(sessionId, requestId),
      "1",
      REQUEST_CLAIM_SECONDS
    );
  }

  async getRequestResult(sessionId: string, requestId: string) {
    const value = await this.redis.getString(resultKey(sessionId, requestId));
    if (!value) return null;
    try {
      return JSON.parse(value) as AudienceRequestResult;
    } catch {
      return null;
    }
  }

  async recordRequestResult(sessionId: string, result: AudienceRequestResult) {
    const counters: RedisCounter[] = [result.outcome];
    if (result.trace.cacheStatus === "hit") counters.push("cacheHit");
    else if (result.trace.cacheStatus === "miss") counters.push("cacheMiss");
    else if (result.trace.cacheStatus === "bypass") counters.push("cacheBypass");
    if (result.trace.difficulty === "simple" || result.trace.difficulty === "complex") counters.push(result.trace.difficulty);
    if (result.trace.providerCalled) counters.push("providerCalled");
    await this.redis.recordResult(
      [totalsKey(sessionId), serviceStatsKey(sessionId, result.serviceId)],
      counters,
      resultKey(sessionId, result.clientRequestId),
      JSON.stringify(result),
      REQUEST_RESULT_SECONDS
    );
  }

  async touchAudiencePresence(sessionId: string, clientId: string, seenAtMs = Date.now()) {
    await this.redis.touchPresence(
      presenceKey(sessionId),
      clientId,
      seenAtMs,
      AUDIENCE_PRESENCE_SECONDS
    );
  }

  async getOrAssignAudienceNumber(sessionId: string, clientId: string) {
    return this.redis.getOrAssignAudienceNumber(
      audienceNumberKey(sessionId, clientId),
      audienceNumberCounterKey(sessionId),
      AUDIENCE_ASSIGNMENT_SECONDS
    );
  }

  async getStats(sessionId: string) {
    const [totals, services, activeAudienceCount] = await Promise.all([
      this.redis.getHash(totalsKey(sessionId)),
      Promise.all(
        SERVICE_IDS.map((serviceId) =>
          this.redis.getHash(serviceStatsKey(sessionId, serviceId))
        )
      ),
      this.redis.countPresence(
        presenceKey(sessionId),
        Date.now() - AUDIENCE_ACTIVE_WINDOW_MS
      )
    ]);
    return {
      activeAudienceCount,
      totals: deserializeStats(totals),
      byService: Object.fromEntries(
        SERVICE_IDS.map((serviceId, index) => [serviceId, deserializeStats(services[index])])
      ) as Record<ServiceId, ServiceStats>
    };
  }

  async consumeFixedWindow(bucket: string, limit: number, windowSeconds: number) {
    const [count, ttl] = await this.redis.consumeFixedWindow(
      windowKey(bucket),
      windowSeconds
    );
    return {
      allowed: count <= limit,
      count,
      retryAfterSeconds: Math.max(1, ttl)
    };
  }

  async close() {
    await this.redis.close();
  }
}

class TcpRedisBackend implements AudienceRedisBackend {
  private connectPromise: Promise<void> | null = null;

  constructor(private readonly redis: RedisClientType) {}

  async setIfAbsent(key: string, value: string, ttlSeconds?: number) {
    const redis = await this.getRedis();
    const result = await redis.set(key, value, {
      NX: true,
      ...(ttlSeconds === undefined ? {} : { EX: ttlSeconds })
    });
    return result === "OK";
  }

  async getString(key: string) {
    return (await this.getRedis()).get(key);
  }

  async getHash(key: string) {
    const value = await (await this.getRedis()).hGetAll(key);
    return Object.keys(value).length > 0 ? value : null;
  }

  async setHash(key: string, values: Record<string, string>) {
    await (await this.getRedis()).hSet(key, values);
  }

  async writeSession(
    sessionStorageKey: string,
    values: Record<string, string>,
    currentKey: string,
    sessionId: string
  ) {
    await (await this.getRedis())
      .multi()
      .hSet(sessionStorageKey, values)
      .set(currentKey, sessionId)
      .exec();
  }

  async recordResult(
    statsKeys: string[],
    counters: RedisCounter[],
    resultStorageKey: string,
    serializedResult: string,
    ttlSeconds: number
  ) {
    const transaction = (await this.getRedis()).multi();
    for (const key of statsKeys) {
      transaction.hIncrBy(key, "total", 1);
      for (const counter of counters) transaction.hIncrBy(key, counter, 1);
    }
    transaction.set(resultStorageKey, serializedResult, { EX: ttlSeconds });
    await transaction.exec();
  }

  async touchPresence(key: string, clientId: string, seenAtMs: number, ttlSeconds: number) {
    await (await this.getRedis())
      .multi()
      .zAdd(key, { score: seenAtMs, value: clientId })
      .expire(key, ttlSeconds)
      .exec();
  }

  async countPresence(key: string, activeAfterMs: number) {
    const result = await (await this.getRedis())
      .multi()
      .zRemRangeByScore(key, 0, activeAfterMs - 1)
      .zCard(key)
      .exec();
    return Number(result[1] ?? 0);
  }

  async getOrAssignAudienceNumber(
    assignmentKey: string,
    counterKey: string,
    ttlSeconds: number
  ) {
    const response = await (await this.getRedis()).eval(
      ASSIGN_AUDIENCE_NUMBER_SCRIPT,
      {
        keys: [assignmentKey, counterKey],
        arguments: [String(ttlSeconds)]
      }
    );
    return parseAudienceNumber(response);
  }

  async consumeFixedWindow(key: string, windowSeconds: number) {
    const response = await (await this.getRedis()).eval(FIXED_WINDOW_SCRIPT, {
      keys: [key],
      arguments: [String(windowSeconds)]
    });
    return parseFixedWindowResponse(response);
  }

  async close() {
    if (this.connectPromise) {
      await this.connectPromise;
    }
    if (this.redis.isOpen) {
      await this.redis.close();
    }
  }

  private async getRedis() {
    if (this.connectPromise) {
      await this.connectPromise;
    }
    if (!this.redis.isOpen) {
      this.connectPromise = this.redis
        .connect()
        .then(() => undefined)
        .finally(() => {
          this.connectPromise = null;
        });
      await this.connectPromise;
    }
    return this.redis;
  }
}

class UpstashRedisBackend implements AudienceRedisBackend {
  constructor(private readonly redis: UpstashRedis) {}

  async setIfAbsent(key: string, value: string, ttlSeconds?: number) {
    const result =
      ttlSeconds === undefined
        ? await this.redis.set(key, value, { nx: true })
        : await this.redis.set(key, value, { nx: true, ex: ttlSeconds });
    return result === "OK";
  }

  async getString(key: string) {
    const value = await this.redis.get<unknown>(key);
    if (value === null) return null;
    return typeof value === "string" ? value : JSON.stringify(value);
  }

  async getHash(key: string) {
    return this.redis.hgetall<Record<string, unknown>>(key);
  }

  async setHash(key: string, values: Record<string, string>) {
    await this.redis.hset(key, values);
  }

  async writeSession(
    sessionStorageKey: string,
    values: Record<string, string>,
    currentKey: string,
    sessionId: string
  ) {
    await this.redis
      .multi()
      .hset(sessionStorageKey, values)
      .set(currentKey, sessionId)
      .exec();
  }

  async recordResult(
    statsKeys: string[],
    counters: RedisCounter[],
    resultStorageKey: string,
    serializedResult: string,
    ttlSeconds: number
  ) {
    const transaction = this.redis.multi();
    for (const key of statsKeys) {
      transaction.hincrby(key, "total", 1);
      for (const counter of counters) transaction.hincrby(key, counter, 1);
    }
    transaction.set(resultStorageKey, serializedResult, { ex: ttlSeconds });
    await transaction.exec();
  }

  async touchPresence(key: string, clientId: string, seenAtMs: number, ttlSeconds: number) {
    await this.redis
      .multi()
      .zadd(key, { score: seenAtMs, member: clientId })
      .expire(key, ttlSeconds)
      .exec();
  }

  async countPresence(key: string, activeAfterMs: number) {
    const result = await this.redis
      .multi()
      .zremrangebyscore(key, "-inf", activeAfterMs - 1)
      .zcard(key)
      .exec();
    return Number(result[1] ?? 0);
  }

  async getOrAssignAudienceNumber(
    assignmentKey: string,
    counterKey: string,
    ttlSeconds: number
  ) {
    const response = await this.redis.eval<[number], number>(
      ASSIGN_AUDIENCE_NUMBER_SCRIPT,
      [assignmentKey, counterKey],
      [ttlSeconds]
    );
    return parseAudienceNumber(response);
  }

  async consumeFixedWindow(key: string, windowSeconds: number) {
    const response = await this.redis.eval<[number], [number, number]>(
      FIXED_WINDOW_SCRIPT,
      [key],
      [windowSeconds]
    );
    return parseFixedWindowResponse(response);
  }

  async close() {}
}

type MemoryState = {
  sessions: Map<string, SessionRecord>;
  sessionIdByCode: Map<string, string>;
  currentSessionId: string | null;
  claims: Set<string>;
  results: Map<string, AudienceRequestResult>;
  stats: Map<string, StatsSnapshot>;
  presence: Map<string, Map<string, number>>;
  audienceNumbers: Map<string, Map<string, number>>;
  audienceSequences: Map<string, number>;
  windows: Map<string, { count: number; expiresAt: number }>;
};

declare global {
  var __gatelmAudienceMemoryState: MemoryState | undefined;
  var __gatelmAudienceStore: AudienceStore | undefined;
}

export function getAudienceStore(): AudienceStore {
  if (globalThis.__gatelmAudienceStore) {
    return globalThis.__gatelmAudienceStore;
  }

  const env = getServerEnv();
  if (env.AUDIENCE_RUNTIME_MODE === "real") {
    globalThis.__gatelmAudienceStore =
      env.REDIS_BACKEND === "upstash"
        ? createUpstashRedisAudienceStore(
            env.UPSTASH_REDIS_REST_URL!,
            env.UPSTASH_REDIS_REST_TOKEN!
          )
        : createTcpRedisAudienceStore(env.REDIS_URL!);
  } else {
    globalThis.__gatelmAudienceMemoryState ??= {
      sessions: new Map(),
      sessionIdByCode: new Map(),
      currentSessionId: null,
      claims: new Set(),
      results: new Map(),
      stats: new Map(),
      presence: new Map(),
      audienceNumbers: new Map(),
      audienceSequences: new Map(),
      windows: new Map()
    };
    globalThis.__gatelmAudienceMemoryState.presence ??= new Map();
    globalThis.__gatelmAudienceMemoryState.audienceNumbers ??= new Map();
    globalThis.__gatelmAudienceMemoryState.audienceSequences ??= new Map();
    globalThis.__gatelmAudienceStore = new MemoryAudienceStore(
      globalThis.__gatelmAudienceMemoryState
    );
  }

  return globalThis.__gatelmAudienceStore;
}

export function createTcpRedisAudienceStore(redisUrl: string) {
  const redis = createClient({
    url: redisUrl,
    socket: { connectTimeout: 5_000 }
  });
  // Node Redis requires an error listener; command failures still reject their callers.
  redis.on("error", () => undefined);
  return new RedisAudienceStore(new TcpRedisBackend(redis));
}

export function createUpstashRedisAudienceStore(url: string, token: string) {
  const redis = new UpstashRedis({
    url,
    token,
    readYourWrites: true
  });
  return new RedisAudienceStore(new UpstashRedisBackend(redis));
}

export function resetAudienceStoreForTests() {
  globalThis.__gatelmAudienceStore = undefined;
  globalThis.__gatelmAudienceMemoryState = undefined;
}

function incrementStats(stats: ServiceStats, result: AudienceRequestResult) {
  stats.total += 1;
  stats[result.outcome] += 1;
  if (result.trace.cacheStatus === "hit") stats.cacheHit += 1;
  else if (result.trace.cacheStatus === "miss") stats.cacheMiss += 1;
  else if (result.trace.cacheStatus === "bypass") stats.cacheBypass += 1;
  if (result.trace.difficulty === "simple") stats.simple += 1;
  else if (result.trace.difficulty === "complex") stats.complex += 1;
  if (result.trace.providerCalled) stats.providerCalled += 1;
}

function countActiveMemoryAudience(
  presence: Map<string, number> | undefined,
  activeAfterMs: number
) {
  if (!presence) return 0;
  for (const [clientId, seenAtMs] of presence) {
    if (seenAtMs < activeAfterMs) {
      presence.delete(clientId);
    }
  }
  return presence.size;
}

function parseAudienceNumber(response: unknown) {
  const value = Number(response);
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error("Redis audience number response is invalid.");
  }
  return value;
}

function parseFixedWindowResponse(response: unknown): [number, number] {
  if (!Array.isArray(response) || response.length !== 2) {
    throw new Error("Redis fixed-window response is invalid.");
  }
  const count = Number(response[0]);
  const ttl = Number(response[1]);
  if (!Number.isFinite(count) || !Number.isFinite(ttl)) {
    throw new Error("Redis fixed-window counters are invalid.");
  }
  return [count, ttl];
}

function createSessionCode() {
  return Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
}

function serializeSession(session: SessionRecord): Record<string, string> {
  return {
    id: session.id,
    code: session.code,
    access: session.access,
    challengeActive: bool(session.challengeActive),
    emergencyStopped: bool(session.emergencyStopped),
    rateLimitActive: bool(session.rateLimitActive),
    createdAt: session.createdAt,
    updatedAt: session.updatedAt
  };
}

function deserializeSession(raw: Record<string, unknown>): SessionRecord {
  return {
    id: String(raw.id),
    code: String(raw.code),
    access: raw.access === "OPEN" ? "OPEN" : "CLOSED",
    challengeActive: String(raw.challengeActive) === "1",
    emergencyStopped: String(raw.emergencyStopped) === "1",
    rateLimitActive: String(raw.rateLimitActive) === "1",
    createdAt: String(raw.createdAt),
    updatedAt: String(raw.updatedAt)
  };
}

function deserializeStats(raw: Record<string, unknown> | null): ServiceStats {
  return {
    total: Number(raw?.total ?? 0),
    success: Number(raw?.success ?? 0),
    limited: Number(raw?.limited ?? 0),
    blocked: Number(raw?.blocked ?? 0),
    failed: Number(raw?.failed ?? 0),
    cacheHit: Number(raw?.cacheHit ?? 0),
    cacheMiss: Number(raw?.cacheMiss ?? 0),
    cacheBypass: Number(raw?.cacheBypass ?? 0),
    simple: Number(raw?.simple ?? 0),
    complex: Number(raw?.complex ?? 0),
    providerCalled: Number(raw?.providerCalled ?? 0)
  };
}

function bool(value: boolean) {
  return value ? "1" : "0";
}

function codeKey(code: string) {
  return `${PREFIX}:code:${code}`;
}

function currentSessionKey() {
  return `${PREFIX}:session:current`;
}

function sessionKey(id: string) {
  return `${PREFIX}:session:${id}`;
}

function requestKey(sessionId: string, requestId: string) {
  return `${sessionId}:${requestId}`;
}

function claimKey(sessionId: string, requestId: string) {
  return `${PREFIX}:claim:${requestKey(sessionId, requestId)}`;
}

function resultKey(sessionId: string, requestId: string) {
  return `${PREFIX}:result:${requestKey(sessionId, requestId)}`;
}

function totalsKey(sessionId: string) {
  return `${PREFIX}:stats:${sessionId}:totals`;
}

function serviceStatsKey(sessionId: string, serviceId: ServiceId) {
  return `${PREFIX}:stats:${sessionId}:service:${serviceId}`;
}

function presenceKey(sessionId: string) {
  return `${PREFIX}:presence:${sessionId}`;
}

function audienceNumberKey(sessionId: string, clientId: string) {
  return `${PREFIX}:audience-number:${sessionId}:client:${clientId}`;
}

function audienceNumberCounterKey(sessionId: string) {
  return `${PREFIX}:audience-number:${sessionId}:sequence`;
}

function windowKey(bucket: string) {
  return `${PREFIX}:window:${bucket}`;
}
