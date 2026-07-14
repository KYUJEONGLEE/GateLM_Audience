# Architecture and trust boundaries

## Runtime topology

```text
Audience browser
  -> same-origin Next.js Audience API
    -> fixed fixture lookup
    -> one GateLM Gateway POST /v1/chat/completions
      -> Rate Limit pre-check
      -> Provider

Presenter browser
  -> signed presenter session + CSRF protected API
    -> Redis session and statistics
    -> GateLM Control Plane draft/publish API
```

The existing `LLMOps-Gateway` repository is a read-only contract reference. No source file is copied from it and this repository is not intended to merge into it.

## GateLM request contract

Each service owns ten safe, realistic fixtures. Card selection chooses a different fixture locally and does not call Gateway. The browser sends only an allowlisted `serviceId`, `fixtureId`, session code, and idempotency UUID; it never sends arbitrary prompt text. The server resolves that pair back to the authoritative fixture and performs one outbound Gateway fetch. The server adds:

- `Authorization: Bearer <Gateway API Key>`
- `X-GateLM-End-User-Id: <random audience client ID>`
- `X-GateLM-Feature-Id: <service ID>`

No App Token is sent. The Project Gateway API Key resolves the default active Application, so the presentation Project should contain exactly one active Application.

The request body is text-only, non-streaming, and uses `gate_lm.cache.mode=bypass`. The six feature IDs are:

| Service | featureId |
| --- | --- |
| 고객 문의 답변 | `customer-reply` |
| 회의록 요약 | `meeting-summary` |
| 이메일 번역 | `email-translation` |
| 오늘의 운세 | `daily-fortune` |
| 냉장고 레시피 | `recipe-recommender` |
| 스마트 자동완성 | `smart-completion` |

The catalog intentionally mixes three business AI services and three everyday AI services. The 60 stable fixtures use unique `[WORK_ID:...]` markers. In fixture mode their deterministic responses come from the local development adapter. In real mode the configured Provider must resolve those work IDs; the Audience API never substitutes or fabricates a successful Gateway response.

## Result and counter semantics

- Closed sessions, malformed payloads, presenter auth failures, and Audience API throttles do not call Gateway and do not change Gateway statistics.
- A client-generated UUID is claimed atomically before Gateway execution. Replaying it returns the stored result without another Gateway call or counter increment.
- A completed Gateway adapter result increments total plus exactly one of success, limited, or failed.
- Gateway `200` returns the actual assistant content.
- Gateway `429` is returned to the browser as HTTP 429 with the fixed organization policy message.
- Other upstream statuses are summarized as an Audience API `502`; upstream error bodies are never returned.

Redis `SET NX`, hash increments, transactions, and a Lua fixed window provide cross-instance consistency. Real mode selects either the standard TCP adapter through `REDIS_URL` or the connectionless Upstash REST adapter through its server-only URL and token. Both implement the same store contract; fixture mode uses the same interface in memory and is visibly labelled in both UIs.

## Presenter policy control

The current GateLM Control Plane protects runtime-config writes with the `gatelm_session` admin cookie. Its internal service token is read-only. In real mode the Audience server therefore requires a short-lived `GATELM_CONTROL_PLANE_SESSION_TOKEN`.

Policy activation performs three server-only requests:

1. Read the active runtime config.
2. Create a draft preserving budget, safety, routing, model, pricing, and capture settings while changing application Rate Limit and disabling exact cache.
3. Publish the draft and verify the returned active state.

The local session state changes only after the publish response verifies the requested Rate Limit state. Missing or expired Control Plane credentials fail closed and the UI does not claim the policy changed.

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
