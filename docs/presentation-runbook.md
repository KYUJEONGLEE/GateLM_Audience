# Presentation runbook

## GateLM setup

1. Create dedicated chatbot, chart analysis, and schedule sharing Projects, each with exactly one active Application.
2. Configure the Provider and published runtime policy for each Project's active Application.
3. Issue one Project Gateway API Key per Project and configure the three server-only environment variables. This Audience integration does not send an App Token.
4. Publish the initial runtime config with application Rate Limit disabled and exact cache disabled.
5. Use a Rate Limit low enough for 30 to 100 participants to reach naturally during the presentation. The default Audience setting is 20 requests per minute.
6. Create a short-lived tenant-admin session immediately before the event for Control Plane policy publishing.

## Preflight

1. Configure every real-mode environment variable from `.env.example` in the deployment secret manager and select `REDIS_BACKEND=tcp` or `REDIS_BACKEND=upstash`.
2. For TCP, start the dedicated Redis service with `npm run redis:up` and verify `docker compose exec audience-redis redis-cli ping` returns `PONG`. For Vercel, connect Upstash and verify both server-only REST variables are configured.
3. Verify Gateway and Control Plane URLs use HTTPS. Use `rediss://` for TCP Redis outside the private deployment network; Upstash uses its HTTPS REST endpoint.
4. Run `npm run verify`, `npm run test:e2e`, and `npm audit --audit-level=high`.
5. Run `npm run test:smoke:real` and confirm its one request creates one GateLM invocation log with `featureId=customer-reply`.
6. Create a fresh session, scan its QR code on a separate mobile device, and confirm one click creates one GateLM invocation log with the selected feature ID.
7. Confirm a normal request returns HTTP 200 and the provider's deterministic response.
8. Activate Rate Limit and confirm a later request returns a real Gateway HTTP 429 and increments only the limited counter.
9. Deactivate Rate Limit and close the session before the audience enters.

## Live sequence

1. Create a new session and show the QR code.
2. Open the session and start the challenge.
3. Let several audience requests complete with HTTP 200.
4. Activate GateLM Rate Limit from the presenter console.
5. Keep the same audience action visible while new requests become HTTP 429.
6. End the challenge and close the session. Use emergency stop if the audience endpoint must close immediately.

## 50-person rehearsal

1. Confirm the presentation Project is routed to the deterministic Mock Provider before generating load.
2. Create a fresh session, open it, and start the challenge in the presenter console.
3. Run `npm run test:load:audience -- --origin https://gatelm-audience.vercel.app --session ABCDEF --confirm-host gatelm-audience.vercel.app --allow-real-gateway`.
4. Leave Rate Limit inactive for the first results and confirm Gateway HTTP 200 counts increase.
5. Activate Rate Limit while the simulator is still running and confirm later results move to the Gateway 429 count, not the Audience throttle count.
6. Treat any Audience 429, Gateway failure, poll failure, or network failure in the final report as a rehearsal failure to investigate.
7. Close the session and disable Rate Limit after the run.

## After the event

1. Close the active session.
2. Disable or revoke the dedicated Gateway API Key.
3. Revoke the short-lived Control Plane admin session.
4. Remove deployment secrets and Redis session data according to the event retention policy.
