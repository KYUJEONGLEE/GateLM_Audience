import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  createTcpRedisAudienceStore,
  type RedisAudienceStore
} from "@/lib/server/store";
import type { AudienceRequestResult } from "@/lib/shared/types";

const redisUrl = process.env.REDIS_INTEGRATION_URL;
const describeRedis = redisUrl ? describe : describe.skip;

describeRedis("standard Redis audience store", () => {
  let store: RedisAudienceStore;

  beforeAll(() => {
    store = createTcpRedisAudienceStore(redisUrl!);
  });

  afterAll(async () => {
    await store.close();
  });

  it("persists sessions, idempotency claims, results, statistics, and fixed windows", async () => {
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
      serviceId: "customer-reply",
      fixtureId: "customer-reply-01",
      status: 200,
      outcome: "success",
      content: "Redis integration response",
      gatewayRequestId: "gateway-integration-request",
      latencyMs: 12,
      ttftMs: 5,
      trace: {
        cacheStatus: "miss",
        maskingAction: "none",
        category: "general",
        difficulty: "simple",
        modelRef: "low-cost",
        routingReason: "category_difficulty_matrix",
        providerCalled: true,
        estimatedCostUsd: "0.00042"
      }
    };
    await store.recordRequestResult(session.id, result);
    const now = Date.now();
    await store.touchAudiencePresence(session.id, "client-a", now);
    await store.touchAudiencePresence(session.id, "client-a", now);
    await store.touchAudiencePresence(session.id, "client-b", now - 1_000);
    await store.touchAudiencePresence(session.id, "stale-client", now - 16_000);

    expect(await store.getRequestResult(session.id, requestId)).toEqual(result);
    expect(await store.getStats(session.id)).toMatchObject({
      activeAudienceCount: 2,
      totals: { total: 1, success: 1, limited: 0, failed: 0 },
      byService: {
        "customer-reply": { total: 1, success: 1, limited: 0, failed: 0 }
      }
    });

    const bucket = `integration:${randomUUID()}`;
    expect(await store.consumeFixedWindow(bucket, 1, 60)).toMatchObject({
      allowed: true,
      count: 1
    });
    expect(await store.consumeFixedWindow(bucket, 1, 60)).toMatchObject({
      allowed: false,
      count: 2
    });
  });
});
