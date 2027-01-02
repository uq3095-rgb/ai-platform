import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const projects = JSON.parse(readFileSync(resolve(root, "docs/open-source-ai-atlas/projects.json"), "utf8"));
const providers = JSON.parse(readFileSync(resolve(root, "docs/open-source-ai-atlas/providers.json"), "utf8"));

const errors = [];
const seen = new Set();
for (const [index, project] of projects.entries()) {
  if (!project.repository?.startsWith("https://github.com/")) errors.push(`projects[${index}]: invalid repository URL`);
  if (seen.has(project.repository)) errors.push(`projects[${index}]: duplicate repository`);
  seen.add(project.repository);
  for (const key of ["name", "category", "license_spdx_or_label", "license_evidence", "commercial_approval", "integration_status"]) {
    if (!project[key]) errors.push(`projects[${index}]: missing ${key}`);
  }
  if (project.commercial_approval !== "not_approved_pending_full_review") errors.push(`projects[${index}]: must remain unapproved pending review`);
  if (project.integration_status !== "candidate_not_integrated") errors.push(`projects[${index}]: must not claim integration`);
}
if (!Array.isArray(providers.providers) || providers.providers.length < 8) errors.push("providers: expected at least 8 provider/runtime records");
for (const [index, provider] of (providers.providers || []).entries()) {
  for (const key of ["name", "type", "status", "notes"]) if (!provider[key]) errors.push(`providers[${index}]: missing ${key}`);
}
if (errors.length) {
  process.stderr.write(errors.join("\\n") + "\\n");
  process.exit(1);
}
process.stdout.write(`Atlas registry valid: ${projects.length} repositories, ${providers.providers.length} providers/runtimes. No commercial license approval or upstream integration is implied.\\n`);
