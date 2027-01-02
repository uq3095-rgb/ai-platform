# Omnimind integration architecture

## Existing platform components found in the repository
- Express API and PostgreSQL persistence.
- OpenRouter and Hugging Face model catalog.
- Provider adapters for OpenAI, Anthropic, Gemini and OpenAI-compatible endpoints.
- Replicate media jobs for image/audio/video.
- Dify chat/workflow adapter.
- HubSpot read-only CRM adapter.
- Agent workflow, app scaffolding, PostHog events and Stripe billing.
- Render Blueprint for the web service and PostgreSQL.

## Target architecture
1. **Model registry:** normalized metadata from live provider catalogs, model cards, exact license evidence, modality and capability declarations.
2. **Gateway:** retain the existing provider abstraction; evaluate LiteLLM as an optional gateway service, not a mandatory rewrite.
3. **Local inference:** Ollama for developer/local use; vLLM and SGLang as separately deployed high-throughput runtimes.
4. **Agent orchestration:** keep current agent workflow stable; evaluate LangGraph as a core graph engine, CrewAI as an optional adapter and OpenHands as a separately sandboxed coding agent.
5. **Visual workflows:** keep Dify as the existing external workflow integration; evaluate Langflow/Flowise as optional services, not simultaneous competing control planes.
6. **RAG:** add LlamaIndex/Haystack adapters with PostgreSQL + pgvector or a dedicated vector DB after benchmark and data-governance review.
7. **Media:** keep Replicate integration; isolate ComfyUI and custom nodes in a dedicated worker/service after license and security review.
8. **CRM:** keep HubSpot read-only until write scopes are explicitly granted and a specific write workflow is approved.
9. **Observability:** PostHog events, structured logs, model latency, provider cost, errors and run audit metadata.
10. **Deployment:** Render Blueprint, managed PostgreSQL, separate workers only when background load justifies them. No Vercel dependency.

## Integration sequence
- Phase A: validate registry metadata and licenses.
- Phase B: implement provider contracts and contract tests.
- Phase C: integrate one runtime/gateway at a time.
- Phase D: add agent/RAG/media adapters behind feature flags.
- Phase E: run security, load and cost tests.
- Phase F: deploy to a staging service, verify health and logs, then promote.

## Adapter contract
Each model adapter should expose:
`discoverModels()`, `getModelMetadata(id)`, `getLicenseEvidence(id)`, `healthCheck()`, `capabilities(id)`, `pricingAndLimits(id)`, `invoke(id, request)`, and `stream(id, request)` when supported.
