# Architecture and trust boundaries

## Runtime topology

```text
Audience browser
  -> same-origin Next.js Audience API
    -> experience allowlist + 300-character prompt validation
    -> one GateLM Gateway POST /v1/chat/completions
      -> Rate Limit pre-check
      -> Provider

Presenter browser
  -> signed presenter session + CSRF protected API
    -> create an already-open audience session
    -> display the audience QR code

GateLM admin browser
  -> actual GateLM dashboard
    -> observe requests and change runtime policies
```

The existing `LLMOps-Gateway` repository is a read-only contract reference. No source file is copied from it and this repository is not intended to merge into it.

## GateLM request contract

The server keeps an allowlisted fixture boundary, while the audience UI exposes one example-free input with no service selector. The browser sends a server-selected allowlisted `serviceId` and `fixtureId`, a free-form prompt of 2 to 300 characters, the session code, and an idempotency UUID. The server validates the hidden experience/fixture pair and performs one outbound Gateway fetch. The server adds:

- `Authorization: Bearer <allowlisted service's Project Gateway API Key>`
- `X-GateLM-End-User-Id: <random audience client ID>`
- `X-GateLM-Feature-Id: <service ID>`

No App Token is sent. The chatbot, chart analysis, and schedule sharing service IDs select three separate server-only Project Gateway API Keys. Each key resolves its Project's default active Application, so each presentation Project should contain exactly one active Application.

The request body is text-only and non-streaming. It does not bypass cache; the active GateLM runtime policy decides exact-cache lookup and storage. The server also asks GateLM for response metadata so the audience can see category, difficulty, model reference, cache status, masking action, Provider-call status, cost, and latency. The allowlist retains six feature IDs, while the live UI uses one hidden default feature:

| Service | featureId |
| --- | --- |
| 고객 문의 답변 | `customer-reply` |
| 회의록 요약 | `meeting-summary` |
| 이메일 번역 | `email-translation` |
| 오늘의 운세 | `daily-fortune` |
| 냉장고 레시피 | `recipe-recommender` |
| 스마트 자동완성 | `smart-completion` |

The live UI uses `customer-reply` as a hidden generic entry point; the prompt remains free-form and GateLM performs the visible routing decision. The 60 stable legacy fixtures remain as server-side allowlist and load-test data. Fixture mode simulates Cache MISS/HIT, routing metadata, synthetic sensitive-data blocking, and Rate Limit outcomes; real mode displays metadata returned by GateLM and never substitutes a successful Provider response.

## Result and counter semantics

- Closed sessions, malformed payloads, presenter auth failures, and Audience API throttles do not call Gateway and do not change Gateway statistics.
- A client-generated UUID is claimed atomically before Gateway execution. Replaying it returns the stored result without another Gateway call or counter increment.
- A completed Gateway adapter result increments total plus exactly one of success, limited, blocked, or failed, together with cache, difficulty, and Provider-call counters.
- Gateway `200` returns the actual assistant content.
- Gateway `403` safety blocks and `429` policy limits are returned with fixed public messages and no upstream error body.
- Other upstream statuses are summarized as an Audience API `502`; upstream error bodies are never returned.

Redis `SET NX`, hash increments, transactions, and a Lua fixed window provide cross-instance consistency. Real mode selects either the standard TCP adapter through `REDIS_URL` or the connectionless Upstash REST adapter through its server-only URL and token. Both implement the same store contract; fixture mode uses the same interface in memory for development.

## Presenter handoff

The presenter UI is intentionally limited to authentication, creation of an already-open audience session, and QR display. It does not show local request statistics, readiness data, session controls, challenges, or policy controls. After the audience joins, the presenter switches to the actual GateLM dashboard, which is the source of truth for request traffic and runtime policy changes.

The protected control and statistics endpoints remain available for fixture tests, load tests, and internal diagnostics, but the real presentation flow does not use them.

## Security boundaries

- No `NEXT_PUBLIC_*` secret variables exist.
- Gateway API Key, Redis, Control Plane, and presenter secrets are read only in `server-only` modules.
- Presenter cookies contain an HMAC-signed, four-hour session payload; the original secret is never stored in the cookie.
- Presenter mutations require same-origin validation, a valid signed cookie, and an in-memory CSRF token.
- Public payloads are JSON size-limited and runtime-validated with Zod.
- Gateway and Control Plane destinations come only from server configuration, use strict timeouts, and reject redirects.
- Responses use `no-store`; CSP, frame, MIME sniffing, referrer, and permissions headers are set centrally.

## Scale target

The Redis adapter is the required real-mode store for 30 to 100 participants and multiple Next.js instances. Local and same-EC2 deployments use the TCP adapter with a dedicated Compose service bound to host loopback on port `6381`, avoiding the GateLM Redis binding on `6380`, and an independent persistent volume. Vercel deployments use Upstash REST so serverless functions do not depend on a persistent TCP connection. Multiple Audience instances remain consistent when they use the same selected backend. External TCP Redis endpoints should use `rediss://`; the local memory adapter is intentionally fixture-only. Realtime display uses 1.5 to 2 second polling to avoid infrastructure-specific WebSocket state while keeping all counters authoritative in Redis.

The fixture load verifier exercises 100 distinct audience cookies and distributes requests across the 60 allowlisted fixtures in two concurrent waves. It expects 100 HTTP 200 outcomes, then 100 HTTP 429 outcomes, and verifies Redis/store totals are exactly 200 total, 100 success, 100 limited, and zero failed. It aborts before sending requests when runtime mode is not `fixture`.

The live-room load simulator uses an existing open session and defaults to 50 distinct audience cookies. Each participant reproduces the two-second session poll and sends 8 to 12 sequential, non-retried request POSTs over a randomized 20-to-40-second window. The public 12-request fixed window therefore remains a guardrail rather than masking GateLM outcomes. Reports distinguish Gateway 429 results, which increment authoritative statistics, from Audience API throttles, which never reach Gateway. External targets require an exact hostname confirmation and real mode requires a separate explicit acknowledgement.

Presenter readiness is an authenticated, read-only view. It reports only configured counts and ready booleans for four groups; no configured URL, credential prefix, token length, or secret value crosses the server boundary.
