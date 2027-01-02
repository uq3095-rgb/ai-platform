# Open WebUI + Dify integration architecture

## Decision

Keep Omnimind as the product shell and system of record. Integrate Open WebUI and Dify as separately deployed services behind an authenticated gateway; do not copy either upstream codebase into this repository and do not replace the existing Express API, PostgreSQL schema, or Arabic RTL frontend.

This avoids a fragile fork, keeps upstream upgrades manageable, and prevents the main Render web service from becoming a multi-container deployment with incompatible runtime assumptions.

## Responsibilities

| Component | Responsibility | Integration boundary |
| --- | --- | --- |
| Omnimind (existing app) | Arabic/English portal, identity, plans, quotas, audit/usage, model catalog, project history | Existing Express API and PostgreSQL |
| Open WebUI | Rich multi-model chat UI, knowledge workspaces and tool-enabled conversations | Separately hosted web service; connect only through supported OpenAI-compatible endpoints |
| Dify | Agent workflows, RAG pipelines, tools and application orchestration | Separately hosted service; call published Dify APIs from a server-side Omnimind adapter |
| Ollama / compatible inference | Self-hosted model runtime | Private network endpoint; never expose runtime administration publicly |
| OpenRouter / other providers | Optional hosted inference | Existing server-side provider adapters and secret manager |
| MCP | Tool interoperability | Explicit allowlist, scoped credentials and per-tool authorization |

## Deployment topology

1. Keep the current Render Omnimind web service and its PostgreSQL database unchanged.
2. Deploy Dify using its maintained upstream Docker Compose topology on a dedicated Docker host or compatible managed container environment. Dify has multiple services and dependencies; do not try to run its full stack inside the current single-container Render Dockerfile.
3. Deploy Open WebUI as a separate service. Point it to approved OpenAI-compatible model endpoints and, where appropriate, the Dify-compatible endpoint integration.
4. Put the services behind HTTPS and an identity-aware reverse proxy or gateway. Do not expose internal databases, Redis, Ollama administration, or service-to-service credentials to the public internet.
5. Configure Omnimind server-side adapters with the Dify API base URL and an API key stored only in the hosting secret manager. Use a distinct least-privilege key per environment.
6. For Open WebUI SSO, use a supported OIDC integration only after confirming the selected edition/configuration and callback behavior. Do not assume Omnimind's existing JWT is automatically accepted by Open WebUI.
7. Keep user identity mapping explicit. Until SSO and tenant isolation are verified end-to-end, treat the integrations as admin-managed services rather than claiming per-user isolation.

## Required Omnimind adapter work

- Add a Dify adapter on the server, not in browser JavaScript. Support workflow execution, streaming responses, task status, cancellation where supported, and normalized errors.
- Add Open WebUI launch/navigation and health metadata. Prefer a normal authenticated link or reverse-proxy route over embedding an iframe; iframe embedding can fail due to browser security headers and cookie policies.
- Add an admin-only integration settings screen that reports configured/not configured and last health-check time. Never return API keys to the browser.
- Enforce Omnimind authorization, per-user quotas, request-size limits, timeouts, and audit events before proxying requests.
- Add explicit provider allowlists and egress restrictions. Do not permit user-supplied arbitrary upstream URLs (SSRF risk).
- Record workflow identifiers, duration, status and metering metadata; avoid logging prompts, secrets or generated private content by default.
- Add circuit breakers and bounded retries only for idempotent operations. Do not automatically replay workflow creation requests unless an idempotency key is supported.

## Security and data boundaries

- Use separate secrets for development, staging and production. Store them in Render or the chosen host's secret manager, never in Git.
- Require HTTPS between public clients and the gateway; use private networking or authenticated TLS between services.
- Restrict Dify and Open WebUI admin accounts; disable public signup unless explicitly required.
- Review each upstream component's current license and branding obligations before commercial redistribution or white-labeling. Open-source availability does not imply unrestricted trademark or hosted-service rights.
- Do not send Omnimind session tokens to either service unless a documented and tested SSO flow explicitly requires it.
- Define retention, deletion, backup and tenant-isolation behavior before enabling customer data or production RAG ingestion.
- Pin container image versions/digests for production and review upstream release notes before upgrades.

## Staged acceptance plan

### Stage A — architecture and deployment readiness
- Confirm host capacity, persistent volumes, domain names, TLS and private networking.
- Pin supported upstream releases and inspect their current license files.
- Deploy each service in an isolated non-production environment with signup disabled.
- Verify health endpoints, restart behavior, persistent storage and backup/restore.

### Stage B — model connectivity
- Connect Open WebUI to one approved OpenAI-compatible endpoint and one local Ollama endpoint where available.
- Connect Dify to the same approved inference gateway.
- Verify model listing, a basic chat, one workflow, streaming, timeout behavior and provider failure handling.
- Confirm no paid provider fallback occurs unless the administrator explicitly enables it.

### Stage C — Omnimind integration
- Implement the server-side Dify adapter and integration health checks.
- Add admin configuration and safe navigation to Open WebUI.
- Verify auth boundaries, quotas, audit records, rate limits, secret redaction and SSRF defenses.
- Add automated tests using mocked service responses before any production credentials are configured.

### Stage D — production gate
Do not enable public customer access until SSO/identity mapping, tenant isolation, data deletion, backup restore, security review, license review, load testing and cost limits have passed.

## Known limitations and decisions

- This document is an architecture baseline, not a claim that Dify or Open WebUI has been deployed or tested.
- Dify is not a drop-in library: its supported deployment includes multiple services and its own data stores.
- Open WebUI is best treated as a separately upgraded product surface, not embedded source code.
- The current Omnimind Render manifest defines one Docker web service and PostgreSQL. It does not provision the full Dify stack or a secure private network for these services.
- The existing project contains optional Vercel-related code paths. This integration does not add or depend on Vercel; a separate cleanup should only occur after auditing existing references and deployment dependencies.
