# Dify and Open WebUI integration

## What is connected in this release

Omnimind now includes a server-side Dify API adapter and an Arabic UI panel for:

- Checking the configured Dify Chat and Workflow applications using their app-scoped `/info` endpoint.
- Sending blocking Chat requests to Dify's `/chat-messages` API.
- Executing Dify Workflow apps using `/workflows/run`.
- Mapping the authenticated Omnimind account to an opaque Dify user identifier (`omnimind:<user UUID>`).
- Applying Omnimind authentication, monthly quota middleware, and usage metering before API calls.
- Opening a separately hosted Open WebUI instance through a validated HTTPS URL.

The Dify adapter never sends API keys to the browser. Chat and Workflow use separate environment variables because Dify API keys are scoped to individual applications. Request inputs are limited to 16 KB and chat prompts to 12,000 characters. This first integration uses Dify's blocking response mode; streaming, conversation listing, files, feedback, and task cancellation are not implemented yet.

## Configure Dify

You may use Dify Cloud or a self-hosted Dify API endpoint.

1. In Dify, publish a Chatflow/Chat app and create an app API key.
2. Publish a Workflow app and create its app API key.
3. Add the values to the Omnimind hosting service's secret store:
   - `DIFY_API_BASE_URL=https://api.dify.ai/v1` for Dify Cloud, or the HTTPS API base URL for your self-hosted service.
   - `DIFY_CHAT_API_KEY` for the published chat app.
   - `DIFY_WORKFLOW_API_KEY` for the published workflow app.
4. Redeploy Omnimind, sign in, open the Dify/Open WebUI panel, and use **فحص التكاملات**.
5. A successful app info check confirms API connectivity and key scope. It does not prove that the app's internal workflow, model provider, tool credentials, or retrieval source are healthy; test each published app with representative prompts.

Never put Dify keys in browser code, GitHub files, query strings, or a shared key used for unrelated apps. Create separate keys for staging and production. Revoke and rotate keys after exposure.

## Configure Open WebUI

Open WebUI is intentionally a separate service and separate web origin. Omnimind will show a link only after this variable is set:

- `OPEN_WEBUI_PUBLIC_URL=https://<your-open-webui-domain>`

The link is not SSO. Users must authenticate separately to Open WebUI until OIDC/SSO and account mapping are deliberately configured and tested.

Open WebUI must use a durable data volume mounted at `/app/backend/data` so users, connections, and settings survive restarts and deployments. Configure its `WEBUI_SECRET_KEY` as a secret with a cryptographically random value and keep public sign-up disabled until an administrator account has been established. Connect it to an approved OpenAI-compatible provider endpoint. Do not assume the Omnimind API can directly proxy user-specific credentials into Open WebUI.

Do not publish the Open WebUI service before the Render workspace, compute plan, persistent disk, URL, and service access policy have been reviewed. A disposable ephemeral deployment is not a production setup.

## Security and operations

- Dify and Open WebUI credentials stay server-side in the hosting secret manager.
- Dify calls use HTTPS in production, bounded timeouts, no HTTP redirects, and an environment-configured base URL. User requests cannot choose an upstream host.
- The adapter sends an opaque Omnimind user identifier, not an Omnimind JWT or email address.
- Omnimind usage records track the integration and returned conversation/workflow identifiers; prompts and generated private content are not logged by this adapter.
- Dify usage and billing remain subject to the connected Dify workspace's provider and quota configuration. Omnimind's unit metering does not measure or cap Dify's actual upstream currency spend.
- Open WebUI stores its own user and connection state. Its accounts, retention, access policy, backups, and SSO must be managed separately.
- Do not use production user data or ingest sensitive knowledge bases until identity isolation, data retention, deletion, backups, and provider data-handling settings have been reviewed.

## Render rollout boundary

The existing Omnimind Blueprint declares one Docker web service and one PostgreSQL database. This integration does not alter those resources or migrate the database schema.

The Dify API adapter can connect to Dify Cloud or an existing self-hosted Dify endpoint; this repository does not deploy the full Dify Docker Compose stack. Dify's maintained self-hosted topology has multiple services and dependencies and should not be represented as one Render web container.

Open WebUI deployment is a separate Render service and needs durable storage. It is not created automatically by this code change. After confirming the intended Render workspace and reviewing the service plan and disk cost, create and verify that service, then set `OPEN_WEBUI_PUBLIC_URL` on Omnimind.

## Validation

Run:

```bash
npm run check
npm test
```

Tests mock Dify HTTP responses and assert that the adapter uses server-side credentials, rejects invalid inputs and HTTP production endpoints, and returns only selected public metadata. They do not test a real Dify account, real models, Render networking, or a deployed Open WebUI instance.
