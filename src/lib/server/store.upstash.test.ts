import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

import { createUpstashRedisAudienceStore } from "@/lib/server/store";
import type { AudienceRequestResult } from "@/lib/shared/types";

describe("Upstash REST audience store", () => {
  it("uses the same session, idempotency, statistics, and fixed-window contract", async () => {
    const strings = new Map<string, string>();
    const hashes = new Map<string, Map<string, string>>();
    const windows = new Map<string, number>();
    const requestedUrls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      requestedUrls.push(String(input));
      const parsed = JSON.parse(String(init?.body)) as unknown[];
      const batched = Array.isArray(parsed[0]);
      const commands = (batched ? parsed : [parsed]) as unknown[][];
      const results = commands.map((command) => ({
        result: encodeUpstashResult(executeRedisCommand(command, strings, hashes, windows))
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
      latencyMs: 8
    };
    await store.recordRequestResult(session.id, result);

    expect(await store.getRequestResult(session.id, requestId)).toEqual(result);
    expect(await store.getStats(session.id)).toMatchObject({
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
  if (name === "eval") {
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
