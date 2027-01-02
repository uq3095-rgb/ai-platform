# License and provenance policy

## Evidence tiers
- `root_LICENSE_directly_inspected`: canonical root LICENSE file was fetched directly during this review. This is not a full legal clearance.
- `root_LICENSE_directly_inspected_with_exception`: root file states a permissive core license but carves out a separately licensed directory or component.
- `candidate_unverified`: project is a candidate only; current license has not been directly inspected.
- `license_fetch_failed`: attempted canonical file retrieval failed; no license conclusion may be drawn.

## Required checks before commercial production
1. Pin repository commit SHA and release tag.
2. Inspect root LICENSE, nested LICENSE files, NOTICE, and any enterprise/hosted/extension directories.
3. Review the exact model card and model-weight license for every model/version.
4. Review tokenizer, dataset, fine-tuning data, embeddings and generated artifact terms where applicable.
5. Generate an SBOM and inspect all transitive dependencies.
6. Check trademarks, logos, attribution, redistribution and network-use clauses.
7. Review hosted API terms, data retention, training opt-outs, rate limits and pricing.
8. Record reviewer, date, source URL, exact artifact version and decision.

## Non-negotiable distinctions
- Free inference is not open-source licensing.
- Open weights are not automatically OSI-approved open source.
- A library's license does not cover model weights or datasets.
- A permissive root LICENSE may exclude enterprise subdirectories.
- A public Git repository does not grant rights to use its trademarks.
- Unknown or unavailable license evidence means no commercial-production approval.

## Project-specific notes
- LiteLLM: root LICENSE explicitly separates `litellm/enterprise/` from MIT-covered core code.
- Dify: root LICENSE was fetched as Apache 2.0 in this inspection. Check current product notices and any additional terms before operating a hosted multi-tenant service or modifying branding; do not rely on a secondary summary.
- Model families in historical search results are not treated as confirmed live model IDs.
