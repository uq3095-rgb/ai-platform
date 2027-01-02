# Omnimind AI Platform

A unified Arabic/English AI workspace for model discovery, multi-provider chat, media generation, app scaffolding, and cooperative AI workflows.

## Implemented modules

- Dynamic OpenRouter model catalog and direct chat adapters for OpenAI, Anthropic, Google Gemini, and OpenAI-compatible gateways.
- Replicate image, audio, and video job submission with PostgreSQL job persistence, signed webhooks, status polling, and optional S3-compatible durable media storage.
- PostgreSQL-backed account registration/login, scrypt password hashes, signed expiring sessions, project history, and usage records.
- Configurable monthly per-plan quotas; set `USAGE_QUOTAS_ENABLED=false` to disable quota blocking while retaining usage metering.
- Optional PostHog event capture for usage, media-generation starts, and agent-run completion; no prompts or generated content are sent.
- Stripe subscription checkout and idempotent subscription lifecycle webhooks.
- Independent Vite + React + TypeScript application scaffold generator. Generated source files are returned and persisted as project artifacts.
- Five-stage cooperative agent workflow: planner, researcher, architect, critic, and integrator.
- Arabic RTL responsive interface with account controls, media polling, application export, and usage display.

## Free and open model discovery

The open-model catalog provides searchable, paginated discovery from Hugging Face and OpenRouter.
Hugging Face entries require an explicit supported open-license tag and are metadata-only: the model card and actual weights/license must be reviewed before use or redistribution. An open license is not a guarantee of free hosting, free inference, or an unrestricted AI system.
OpenRouter entries must be explicit free variants with zero advertised prices; a free-inference entry does not prove its underlying model is open source.
The `openrouter-free` chat provider is selected by default, requires an existing OpenRouter API key, and accepts only free variants or `openrouter/free`. It does not request paid fallback models or plugins. Free endpoints remain subject to provider limits and availability. Existing other providers are unchanged and may incur costs.

See [catalog details](docs/model-catalog.md) for filters, configuration and tests.

## Quick start

1. Use Node.js 22 or later and PostgreSQL 14 or later.
2. Create a PostgreSQL database.
3. Copy `.env.example` to `.env`.
4. Set `DATABASE_URL` and a cryptographically random `AUTH_SECRET` of at least 32 characters.
5. Configure at least one model provider key (OpenRouter is the broadest starting point).
6. Run `npm install`, `npm run db:migrate`, `npm run check`, `npm test`, then `npm start`.
7. Open `http://localhost:3000`, create an account, and start using the workspace.

## Environment

### Model providers

- `OPENROUTER_API_KEY`: dynamic model discovery and multi-provider chat routing.
- `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GOOGLE_API_KEY`: direct chat adapters.
- `OPENAI_COMPATIBLE_BASE_URL`, `OPENAI_COMPATIBLE_API_KEY`: custom compatible gateways.
- `REPLICATE_API_TOKEN`: image/audio/video inference.

### Identity and database

- `DATABASE_URL`: PostgreSQL connection string.
- `AUTH_SECRET`: minimum 32-character signing secret.
- `SESSION_TTL_SECONDS`: session lifetime; defaults to 30 days.
- `FREE_MONTHLY_UNITS`, `PRO_MONTHLY_UNITS`, `TEAM_MONTHLY_UNITS`: monthly usage limits.
- `USAGE_QUOTAS_ENABLED=false`: disable monthly quota enforcement without disabling usage recording.
- `POSTHOG_PROJECT_API_KEY`, `POSTHOG_HOST`: optional PostHog event ingestion.
- `AUTO_MIGRATE=1`: apply schema migration at server startup; alternatively run `npm run db:migrate`.

### Media callbacks

- `APP_BASE_URL`: public HTTPS origin for callbacks.
- `REPLICATE_WEBHOOK_SIGNING_SECRET`: retrieve from Replicate's default webhook signing-secret endpoint.
- Replicate webhooks are signature-checked and timestamp-limited; job polling remains available as a fallback.

### Billing

- `STRIPE_SECRET_KEY`: Stripe secret key.
- `STRIPE_WEBHOOK_SECRET`: signing secret for the Stripe webhook endpoint.
- `STRIPE_PRICE_PRO`: configure the subscription Price ID in Stripe and supply it in the UI.
- `BILLING_SUCCESS_URL`, `BILLING_CANCEL_URL`: checkout return URLs.

Never commit `.env`, provider credentials, webhook secrets, or customer data.

## API

All routes below except health, providers, models, model catalog, registration, login, and signed webhooks require a Bearer session token.

- `GET /api/health`, `GET /api/providers`, `GET /api/models?modality=text`, `GET /api/model-catalog` (public catalog metadata)
- `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`
- `POST /api/chat` — multi-provider chat; metered against monthly quota.
- `POST /api/generate` — `{provider:"replicate",model:"owner/model",modality:"image|audio|video",input:{prompt:"..."}}`
- `GET /api/generate/:id`, `GET /api/generate` — poll or list saved media jobs.
- `POST /api/apps/generate`, `GET /api/apps` — generate and list application projects.
- `POST /api/agents/run` — run the cooperative five-agent workflow.
- `GET /api/usage` — monthly plan usage.
- `POST /api/billing/checkout` — create a Stripe subscription Checkout session.
- `POST /api/webhooks/replicate`, `POST /api/webhooks/stripe` — signed callbacks.
- `POST /api/admin/migrate` — optional protected migration endpoint using `MIGRATION_TOKEN`.

## Architecture

```
Browser UI
  -> Express API / validation / rate limits
  -> PostgreSQL (users, sessions, jobs, projects, agent runs, usage, billing events)
  -> Provider adapters (OpenRouter, OpenAI, Anthropic, Gemini, Replicate)
  -> App builder and cooperative agent workflow
  -> Stripe subscriptions and provider webhooks
  -> Optional PostHog event analytics
```

## Operational boundaries

The code now contains working integration paths, but actual inference and subscription activation require valid third-party credentials, enabled billing, configured webhooks, and a reachable deployment. Replicate output URLs can be copied to private S3-compatible object storage when the media storage credentials are configured. Without those credentials, provider-hosted URLs are returned unchanged. App generation creates source files and a JSON bundle; running generated code safely requires an isolated build/sandbox worker and is not performed by this API. The agent workflow is a sequential five-role LLM orchestration, not an unrestricted code-execution agent.

FAL and Hugging Face are currently readiness placeholders, not active inference adapters. Organizations/RBAC, persistent object storage, sandboxed app builds, queue-backed long-running agents, cost reconciliation, and production deployment remain future hardening work.


## Open-Source AI Atlas

The consolidated open-model/provider and open-source AI project registry is maintained in [docs/open-source-ai-atlas](docs/open-source-ai-atlas/README.md). It records project candidates, license evidence, provider/runtime status, integration architecture and validation boundaries. Run `node scripts/validate-ai-atlas.mjs` to validate the registry structure. Candidate entries are not claims of legal approval or completed integration.
