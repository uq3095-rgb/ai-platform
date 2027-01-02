# Open-Source AI Atlas — Omnimind

This directory consolidates the previous research on open-weight models, AI platforms, agent frameworks, inference runtimes, multimodal tools, GitHub projects, API providers, and license review into the existing Omnimind AI Platform repository.

## Scope
- Dynamic model/provider discovery: OpenRouter, Hugging Face, Ollama, Groq, Cerebras, Mistral, vLLM, SGLang and compatible APIs.
- App/workflow platforms: Dify, Langflow, Flowise and related builders.
- Agent orchestration: LangGraph, CrewAI, OpenHands and browser agents.
- Inference/gateway: LiteLLM, vLLM, SGLang, llama.cpp and candidate routers.
- RAG/search: LlamaIndex, Haystack, vector databases and embedding/reranking services.
- Media: ComfyUI, image/audio/video model families and isolated media workers.
- API intelligence: official docs, auth scopes, quotas, pricing, capabilities and version tracking.
- Security and operations: SBOM, dependency scans, sandboxing, secrets, audit logs and Render deployment.

## Files
- `projects.json`: repository candidates, license evidence status and integration status.
- `providers.json`: providers/runtimes and the model families observed in previous research.
- `LICENSE_POLICY.md`: rules for repository, model-weight, dataset, dependency and hosted API licensing.
- `ARCHITECTURE.md`: proposed adapter-based architecture and integration order.
- `STATUS.json`: exact completion boundaries and outstanding checks.

## Licensing rule
A repository license does not automatically license model weights, datasets, tokenizers, plugins, extensions, trademarks, hosted APIs or dependencies. A free API endpoint is not proof of open-source licensing. An open-weight model is not automatically OSI open source or commercially unrestricted.

The statuses in this Atlas are evidence labels, not legal opinions. A production approval requires a current review of the exact commit, nested license files, dependencies and exact model artifact/version.

## Relationship to existing Omnimind
The parent project already contains a dynamic Hugging Face/OpenRouter catalog, Dify integration, a read-only HubSpot connector, PostgreSQL persistence, media jobs, agent workflows and a Render Blueprint. This Atlas records additional candidates and integration policy; it does not claim those candidates have been installed or enabled.

## Next engineering steps
1. Refresh repository metadata and default branches.
2. Re-check license files and nested enterprise/extension directories.
3. Fetch model cards and exact model-weight licenses.
4. Add provider adapters behind existing provider interfaces.
5. Run contract tests and synthetic prompt tests.
6. Run security checks and SBOM generation.
7. Deploy one adapter/service at a time and verify the live workload.
