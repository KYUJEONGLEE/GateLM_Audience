import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

import { createUpstashRedisAudienceStore } from "@/lib/server/store";
import type { AudienceRequestResult } from "@/lib/shared/types";

describe("Upstash REST audience store", () => {
  it("uses the same session, idempotency, statistics, and fixed-window contract", async () => {
    const strings = new Map<string, string>();
    const hashes = new Map<string, Map<string, string>>();
    const sortedSets = new Map<string, Map<string, number>>();
    const windows = new Map<string, number>();
    const requestedUrls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      requestedUrls.push(String(input));
      const parsed = JSON.parse(String(init?.body)) as unknown[];
      const batched = Array.isArray(parsed[0]);
      const commands = (batched ? parsed : [parsed]) as unknown[][];
      const results = commands.map((command) => ({
        result: encodeUpstashResult(
          executeRedisCommand(command, strings, hashes, sortedSets, windows)
        )
      }));
      return new Response(JSON.stringify(batched ? results : results[0]), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    });

    const store = createUpstashRedisAudienceStore(
      "https://redis.example.test",
      "upstash-test-token-placeholder"
    );
    const session = await store.createSession();
    expect(await store.getSessionByCode(session.code)).toEqual(session);

    expect(await store.getOrAssignAudienceNumber(session.id, "client-a")).toBe(1);
    expect(await store.getOrAssignAudienceNumber(session.id, "client-a")).toBe(1);
    expect(await store.getOrAssignAudienceNumber(session.id, "client-b")).toBe(2);

    const requestId = randomUUID();
    expect(await store.claimRequest(session.id, requestId)).toBe(true);
    expect(await store.claimRequest(session.id, requestId)).toBe(false);

    const result: AudienceRequestResult = {
      source: "gateway",
      clientRequestId: requestId,
      serviceId: "meeting-summary",
      fixtureId: "meeting-summary-01",
      status: 429,
      outcome: "limited",
      content: null,
      gatewayRequestId: "gateway-upstash-request",
      latencyMs: 8,
      ttftMs: null,
      trace: {
        cacheStatus: "bypass",
        maskingAction: "none",
        category: "general",
        difficulty: "simple",
        modelRef: null,
        routingReason: "rate_limit",
        providerCalled: false,
        estimatedCostUsd: "0"
      }
    };
    await store.recordRequestResult(session.id, result);
    const now = Date.now();
    await store.touchAudiencePresence(session.id, "client-a", now - 1_000);
    await store.touchAudiencePresence(session.id, "client-a", now);
    await store.touchAudiencePresence(session.id, "client-b", now - 2_000);
    await store.touchAudiencePresence(session.id, "stale-client", now - 16_000);

    expect(await store.getRequestResult(session.id, requestId)).toEqual(result);
    expect(await store.getStats(session.id)).toMatchObject({
      activeAudienceCount: 2,
      totals: { total: 1, success: 0, limited: 1, failed: 0 },
      byService: {
        "meeting-summary": { total: 1, success: 0, limited: 1, failed: 0 }
      }
    });

    const bucket = `upstash:${randomUUID()}`;
    expect(await store.consumeFixedWindow(bucket, 1, 60)).toMatchObject({
      allowed: true,
      count: 1
    });
    expect(await store.consumeFixedWindow(bucket, 1, 60)).toMatchObject({
      allowed: false,
      count: 2
    });
    expect(requestedUrls).toContain("https://redis.example.test/multi-exec");
    expect(requestedUrls.every((url) => url.startsWith("https://redis.example.test"))).toBe(
      true
    );
  });
});

function executeRedisCommand(
  rawCommand: unknown[],
  strings: Map<string, string>,
  hashes: Map<string, Map<string, string>>,
  sortedSets: Map<string, Map<string, number>>,
  windows: Map<string, number>
) {
  const [rawName, ...args] = rawCommand;
  const name = String(rawName).toLowerCase();

  if (name === "set") {
    const key = String(args[0]);
    const value = String(args[1]);
    const options = args.slice(2).map((value) => String(value).toLowerCase());
    if (options.includes("nx") && strings.has(key)) return null;
    strings.set(key, value);
    return "OK";
  }
  if (name === "get") {
    return strings.get(String(args[0])) ?? null;
  }
  if (name === "hset") {
    const key = String(args[0]);
    const hash = hashes.get(key) ?? new Map<string, string>();
    for (let index = 1; index < args.length; index += 2) {
      hash.set(String(args[index]), String(args[index + 1]));
    }
    hashes.set(key, hash);
    return 1;
  }
  if (name === "hgetall") {
    return [...(hashes.get(String(args[0])) ?? new Map()).entries()].flat();
  }
  if (name === "hincrby") {
    const key = String(args[0]);
    const field = String(args[1]);
    const hash = hashes.get(key) ?? new Map<string, string>();
    const next = Number(hash.get(field) ?? 0) + Number(args[2]);
    hash.set(field, String(next));
    hashes.set(key, hash);
    return next;
  }
  if (name === "zadd") {
    const key = String(args[0]);
    const sortedSet = sortedSets.get(key) ?? new Map<string, number>();
    sortedSet.set(String(args[2]), Number(args[1]));
    sortedSets.set(key, sortedSet);
    return 1;
  }
  if (name === "zremrangebyscore") {
    const key = String(args[0]);
    const max = Number(args[2]);
    const sortedSet = sortedSets.get(key) ?? new Map<string, number>();
    let removed = 0;
    for (const [member, score] of sortedSet) {
      if (score <= max) {
        sortedSet.delete(member);
        removed += 1;
      }
    }
    return removed;
  }
  if (name === "zcard") {
    return sortedSets.get(String(args[0]))?.size ?? 0;
  }
  if (name === "expire") {
    return 1;
  }
  if (name === "eval") {
    if (Number(args[1]) === 2) {
      const assignmentKey = String(args[2]);
      const counterKey = String(args[3]);
      const existing = strings.get(assignmentKey);
      if (existing !== undefined) return Number(existing);

      const next = Number(strings.get(counterKey) ?? "0") + 1;
      strings.set(counterKey, String(next));
      strings.set(assignmentKey, String(next));
      return next;
    }

    const key = String(args[2]);
    const next = (windows.get(key) ?? 0) + 1;
    windows.set(key, next);
    return [next, Number(args[3])];
  }

  throw new Error(`Unsupported Redis test command: ${name}`);
}

function encodeUpstashResult(value: unknown): unknown {
  if (typeof value === "string") {
    return value === "OK" ? value : Buffer.from(value, "utf8").toString("base64");
  }
  if (Array.isArray(value)) {
    return value.map(encodeUpstashResult);
  }
  return value;
}
