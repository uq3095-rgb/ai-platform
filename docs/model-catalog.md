# Professional free/open model catalog

## Search without downloading model weights

Open the catalog in the workspace and select a source, keyword, task and license. Hugging Face supplies metadata sorted by downloads, with up to 50 upstream entries per page and an opaque continuation cursor. The app returns only public, non-gated records with a single supported license tag (the filter is intentionally conservative). An empty filtered page can still have a next page. Search for model families such as Qwen, Mistral or Whisper, or browse the task taxonomy (text, embeddings, vision, image, audio and video). Popularity is not a quality certification. Read model cards, actual license terms and weight availability before use. No weights are downloaded, mirrored or executed by this catalog.

OpenRouter uses its public model endpoint and includes only text-capable explicit `:free` variants with zero advertised price fields. Some free hosted models may be proprietary. Free inference is distinct from open licensing. Model availability, license metadata and pricing are dynamic.

## API

`GET /api/model-catalog?source=huggingface&task=text-generation&license=apache-2.0&search=qwen`
`GET /api/model-catalog?source=openrouter&search=qwen`

Results: `{models, next_cursor, total}`. Pass the returned `next_cursor` with unchanged filters for the next page. `total` is null for Hugging Face. The endpoint is metadata-only; it does not need a provider token. Supported licenses and tasks are in `src/model-catalog.js`. Invalid filters fail with 400; unavailable upstream sources fail without fabricating results.

## Inference

- Set `OPENROUTER_API_KEY` using the deployment secret manager to use the default Free Models Router or a selected explicit free variant; keep account-level paid add-ons disabled and review provider pricing/limits.
- The free provider accepts only `openrouter/free` and explicit `:free` IDs; it uses the official OpenRouter endpoint without paid fallback models or requested plugins.
- Hugging Face Hub discovery does not imply hosted inference availability or no-cost inference. Configure a compatible independently managed runtime only if desired. Other provider paths are unchanged and may incur charges.
- The existing login, JWT validation, session database, quota and usage recording remain unchanged. No provider credentials are placed in the browser.

### Free-only deployment
Set `FREE_ONLY_MODE=1` in the hosting environment to prevent non-free inference and paid checkout. Media generation requiring a paid provider is disabled; model metadata remains searchable. The free OpenRouter route still requires an API key. This option does not purchase or create credentials.

### Render internal database TLS
The optional `RENDER_INTERNAL_DB_HOST` setting must match a specific private Render Postgres hostname and the hostname in `DATABASE_URL`. It requires TLS 1.2 or later without a plaintext fallback. Render uses a self-signed certificate for this internal connection, so this explicit mode does not verify the certificate chain for that connection; the database must remain private and in the same workspace and region. All other TLS clients retain their normal settings. Startup verifies the database session is encrypted before migrations. Do not set global Node TLS verification bypasses or open the database's external allowlist.

Reference: https://render.com/docs/postgresql-creating-connecting#ssl-modes-for-internal-connections

### Local browser chat (no API key)
When no hosted provider is configured, the local chat panel opens automatically. The user explicitly chooses and loads either SmolLM2 135M (English; about 137 MB of ONNX weights) or Qwen2.5 0.5B (multilingual; about 512 MB). Extra runtime/tokenizer files are also downloaded. Inference uses the official pinned Transformers.js 3.8.1 release in a Web Worker with single-threaded WASM and integer-quantized weights; prompts are passed to the local worker, not to the Omnimind chat API. The model is downloaded from Hugging Face only after the user presses Load. Browser/device memory and network conditions can limit performance. Hosted model inference still requires a configured OpenRouter key; local chat is not stored in the account and does not execute the app-builder or agent workflows.

References: https://huggingface.co/docs/transformers.js/v3.8.1/en/installation ; https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct ; https://huggingface.co/onnx-community/Qwen2.5-0.5B-Instruct

## Validation

`node --test test/model-catalog.test.js` uses mocked upstream metadata and mocked inference, so no keys, billing, downloads or GPU are needed. `npm run check` checks syntax across the project. The existing PostgreSQL CI workflow remains applicable.

References:
- https://huggingface.co/docs/huggingface_hub/package_reference/hf_api
- https://huggingface.co/docs/inference-providers/pricing
- https://openrouter.ai/docs/guides/routing/model-variants/free
- https://openrouter.ai/docs/api_reference/models

## Cloudflare managed inference (opt-in)

The optional `cloudflare-free` provider uses Cloudflare's official Workers AI REST API.
The registry is an allowlist of candidate chat, translation, embedding, image and
transcription models. It is **not** evidence that the provider is currently enabled.
Only models that have passed live verification are marked available.

Required server-only environment variables:
- `CLOUDFLARE_ACCOUNT_ID`: Cloudflare account identifier.
- `CLOUDFLARE_AI_TOKEN`: narrowly scoped Workers AI inference API token (never expose to clients).
- `CLOUDFLARE_AI_FREE_PLAN_CONFIRMED=1`: set only after verifying the account is on Workers Free, with no paid inference/billing fallback.
- `CLOUDFLARE_AI_TESTED_MODELS`: comma-separated exact IDs of models tested successfully on that free account.

Without all settings, requests fail closed. The adapter forbids arbitrary URLs,
paid-only model IDs, excessive inputs, and paid provider fallback; the Cloudflare
Free account must enforce its own daily hard cap. If the account is upgraded or its
billing configuration changes, disable this adapter before use. API usage is
subject to account and provider quotas, model availability and terms.

Documentation: https://developers.cloudflare.com/workers-ai/platform/pricing/
and https://developers.cloudflare.com/workers-ai/models/. A deployment test must
verify the actual outputs for each model before adding its ID to the tested list.

### Vercel AI Gateway (optional, zero-price only)

The dedicated server-side `vercel-free` text adapter uses exactly
`nvidia/nemotron-3.5-lightning-free`. Every request first checks the public
provider metadata for explicit zero prices and a single NVIDIA endpoint; no paid
or alternate model is requested. The key `AI_GATEWAY_API_KEY` is restricted with
an expiry and provider budget. Set `VERCEL_AI_FREE_VERIFIED=1` only after
verifying the team's free tier and that automatic credit purchases are disabled,
checking routing rules, and successfully testing actual inference. Without
this flag the provider is disabled, even with an API key. The zero-price model
may retain prompts and outputs; the UI warns users not to send sensitive data.
Pricing changes, missing metadata, exhausted credit or account verification
fail closed. Never add a payment method or buy credits merely to bypass the
verification gate without explicit authorization.

References: https://vercel.com/docs/ai-gateway/pricing ;
https://vercel.com/ai-gateway/models/nvidia/nemotron-3.5-lightning-free ;
https://vercel.com/docs/ai-gateway/models-and-providers/provider-options .
