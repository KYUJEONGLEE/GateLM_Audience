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
      latencyMs: 12
    };
    await store.recordRequestResult(session.id, result);

    expect(await store.getRequestResult(session.id, requestId)).toEqual(result);
    expect(await store.getStats(session.id)).toMatchObject({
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
