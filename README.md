# GateLM Audience

GateLM Audience is an independent, presentation-only AI service hub. Audience members enter a free-form prompt through one focused mobile interface, inspect GateLM routing/cache/safety metadata, repeat the same request for a Cache HIT, and then observe real Gateway `HTTP 429` responses after a Rate Limit policy is applied.

This repository is intentionally isolated from `LLMOps-Gateway`. Do not copy source files from that repository or merge this project into it.

## Architecture

- Next.js App Router and TypeScript serve the audience input page and a QR-only presenter handoff page.
- Browsers call only same-origin Audience API routes.
- Server-only adapters call GateLM Gateway and Control Plane.
- The audience UI offers one example-free, free-form prompt limited to 300 characters. A server-selected allowlisted service/fixture pair remains hidden from the audience and is validated before forwarding the text.
- Redis stores session state, idempotency claims, request outcomes, public endpoint limits, and atomic statistics across instances.
- Fixture mode uses deterministic local responses for development only; the presentation flow must use real mode so requests appear in the actual GateLM dashboard.

## Local development

```powershell
Copy-Item .env.example .env.local
npm install
npm run dev -- --port 3100
```

Set a local `PRESENTER_SECRET` with at least 32 random characters. Do not use example placeholders outside local development.

Fixture mode uses memory and does not require Redis. Before running real mode locally, start the independent Audience Redis container:

```powershell
npm run redis:up
docker compose exec audience-redis redis-cli ping
```

Use `REDIS_BACKEND=tcp` and keep `REDIS_URL=redis://127.0.0.1:6381` when Next.js runs on the host. Port `6381` avoids the existing GateLM Redis binding on `6380`. If the Audience server later runs inside the same Compose network, use `redis://audience-redis:6379`. The container binds only to host loopback and uses a dedicated persistent volume; do not reuse the GateLM product Redis instance.

For Vercel, select the connectionless REST backend instead:

```dotenv
REDIS_BACKEND=upstash
UPSTASH_REDIS_REST_URL=https://replace-with-your-upstash-endpoint
UPSTASH_REDIS_REST_TOKEN=replace-with-a-server-only-upstash-token
```

Do not set either Upstash value with a `NEXT_PUBLIC_` prefix. The Docker and Upstash adapters use the same key namespace and atomic store contract, but local presentation sessions are disposable and are not migrated between backends.

## Real mode requirements

Set `AUDIENCE_RUNTIME_MODE=real`, choose one `REDIS_BACKEND`, and configure that backend's credentials plus the Gateway and canonical origin variables from `.env.example`. `GATELM_GATEWAY_BASE_URL` must use HTTPS in production. Use `rediss://` when a TCP Redis endpoint is outside the private host, Docker network, or VPC boundary. Upstash REST URLs must use HTTPS.

On Vercel, keep System Environment Variables enabled and omit `APP_ORIGIN`. Preview deployments use the deployment-specific `VERCEL_URL`, while Production uses `VERCEL_PROJECT_PRODUCTION_URL`. A manually configured `APP_ORIGIN` still takes precedence for custom domains and non-Vercel hosts.

Vercel deployment requires GateLM Gateway to be reachable from the internet over HTTPS. The QR-only presenter page does not publish policies; routing, cache, safety, and Rate Limit changes are made in the actual GateLM dashboard.

GateLM Gateway authentication uses `Authorization: Bearer <Project Gateway API Key>`. The Gateway resolves the Project's default active Application from that key. The Audience server also adds the per-service `X-GateLM-Feature-Id`; credentials are never returned to browsers or logged. Use a dedicated presentation Project with exactly one active Application so the resolved Application is deterministic.

The optional server-side control endpoint remains for fixture and automated tests. A real presentation does not use it and does not require Control Plane credentials.

Before a real-mode rehearsal, confirm in the GateLM dashboard that exact cache is enabled and Rate Limit is initially disabled. The audience flow expects a first-request MISS, a repeated-request HIT, and then a new prompt returning 429 after the policy is activated from the GateLM dashboard.

## Verification

```powershell
npm run verify
npm run test:e2e
npm run test:load:audience -- --session G4EFL2
npm run test:load:fixture
npm run test:smoke:upstash
npm run test:smoke:real
npm audit --audit-level=high
```

The E2E suite runs desktop and mobile Chromium projects. It verifies the presentation flow from free-form prompt to Cache MISS, repeated-request Cache HIT, and a new request blocked by Rate Limit. Production readiness also requires a real Gateway smoke test confirming that observed `200`/`403`/`429` results and GateLM metadata match invocation logs.

`test:load:fixture` refuses to run in real mode. It creates 100 independent audience clients, verifies 100 successful fixture requests, activates fixture Rate Limit, verifies 100 limited requests, and checks the authoritative totals before closing the session.

`test:load:audience` models the live room: by default 50 independent audience clients each stay active for 20 to 40 seconds, poll session state every two seconds, and make 8 to 12 sequential request clicks. Every click uses a unique id, is sent exactly once, and can cause at most one Gateway request. The script reports Gateway 429 responses separately from Audience API throttles and refuses external or real-mode targets unless the operator supplies the explicit confirmation flags shown by `--help`.

For a deployed rehearsal, first confirm that the dedicated presentation Project uses the intended Mock Provider, create and open a fresh session, then run:

```powershell
npm run test:load:audience -- --origin https://gatelm-audience.vercel.app --session ABCDEF --confirm-host gatelm-audience.vercel.app --allow-real-gateway
```

Real mode can reach a billable Provider. The script does not authenticate as the presenter or change GateLM policy; use the actual GateLM dashboard to activate Rate Limit during the 20-to-40-second request window.

The authenticated presenter page only creates an already-open audience session and displays its QR code. It intentionally shows no local statistics or policy controls because the actual GateLM dashboard is the source of truth.

CI runs the TCP adapter contract against a real Redis service and the Upstash adapter contract against the official REST SDK with a local HTTP response mock. No Upstash account or secret is needed for tests.

`test:smoke:upstash` requires the Upstash backend to be selected. It verifies the live REST database operations used by the store with uniquely prefixed temporary keys and deletes every probe key before exiting. It never prints the REST endpoint or token.

`test:smoke:real` refuses to run unless both the local environment and target server report real mode. It requires configured Gateway and Redis groups, creates a closed-by-default session, opens it, sends exactly one audience request through Gateway, verifies HTTP 200 and one success counter, then closes the session. It can run against local HTTP before deployment; HTTPS deployment security remains a separate readiness requirement. It does not change GateLM Rate Limit policy.
