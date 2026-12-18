# Omnimind AI Platform

A unified AI workspace for discovering and routing models across text, reasoning, image, audio, video, and software-generation workflows.

## Product direction

Omnimind is a multi-provider orchestration layer, not a claim that every third-party model is physically hosted by this repository. Models run through their official APIs, model marketplaces, or user-managed inference endpoints. Provider credentials remain server-side.

### Capabilities in this foundation

- Unified chat API with OpenRouter, OpenAI-compatible endpoints, Anthropic, and Google Gemini adapters.
- Dynamic OpenRouter model discovery plus a curated capability registry.
- Replicate task submission foundation for image, audio, and video models.
- Provider readiness reporting without exposing credentials.
- Arabic/English-ready responsive workspace UI.
- Health endpoint, request limits, security headers, and environment-based secrets.

## Quick start

1. Install Node.js 22 or later.
2. Copy `.env.example` to `.env`.
3. Add at least one provider key (OpenRouter is the easiest way to access a broad catalog).
4. Run `npm install`.
5. Run `npm run check` and `npm start`.
6. Open http://localhost:3000.

## Provider configuration

- `OPENROUTER_API_KEY`: model discovery and multi-provider chat access.
- `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GOOGLE_API_KEY`: direct chat adapters.
- `REPLICATE_API_TOKEN`: hosted image/audio/video model predictions.
- `FAL_KEY`, `HF_TOKEN`: reserved for dedicated adapters in the next integration phase.
- `OPENAI_COMPATIBLE_BASE_URL` and `OPENAI_COMPATIBLE_API_KEY`: connect any OpenAI-compatible gateway.

Never commit `.env`, API keys, provider tokens, or customer data.

## API

- `GET /api/health`
- `GET /api/providers`
- `GET /api/models?modality=text`
- `POST /api/chat` — `{ provider, model, messages, temperature, max_tokens }`
- `POST /api/generate` — `{ provider: "replicate", model: "owner/model", input: {...} }`

## Architecture

```
Browser UI
   |
Express API + validation + rate limits
   |
Model registry / capability router
   |---- OpenRouter (dynamic model catalog + chat)
   |---- OpenAI / Anthropic / Gemini (direct adapters)
   |---- OpenAI-compatible gateways
   |---- Replicate (async multimodal predictions)
   |---- Future adapters: fal.ai / Hugging Face / self-hosted vLLM
```

## Important deployment notes

This is an integration foundation. Actual availability depends on provider account access, model permissions, billing, regional availability, and configured secrets. Async generation providers return job IDs; production deployments must add durable job storage, webhooks/polling, user authentication, quotas, billing, and object storage before public launch.

## Roadmap

1. Complete provider adapters and integration tests.
2. Add durable generation jobs, media storage, and webhook callbacks.
3. Add authentication, organizations, quotas, usage metering, and billing.
4. Add agent workflows and app-builder sandbox workers.
5. Add observability, moderation, abuse controls, and production deployment.
