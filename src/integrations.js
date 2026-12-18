const integrations = [
  { id: "github", name: "GitHub", env: ["GITHUB_TOKEN"], capabilities: ["repository", "source-control", "ci-cd"] },
  { id: "notion", name: "Notion", env: ["NOTION_API_KEY"], capabilities: ["knowledge-base", "project-docs"] },
  { id: "hubspot", name: "HubSpot", env: ["HUBSPOT_ACCESS_TOKEN"], capabilities: ["crm", "contacts", "deals"] },
  { id: "veed", name: "VEED", env: ["VEED_API_KEY"], capabilities: ["video-generation", "avatar-video"] },
  { id: "base44", name: "Base44", env: ["BASE44_API_KEY"], capabilities: ["app-builder", "app-deployment"] },
  { id: "figma", name: "Figma", env: ["FIGMA_ACCESS_TOKEN"], capabilities: ["design-files", "design-to-code"] },
  { id: "tldraw", name: "tldraw", env: ["TLDRAW_API_KEY"], capabilities: ["architecture-diagrams", "collaboration"] },
  { id: "sider-scholar", name: "Sider Scholar", env: ["SIDER_SCHOLAR_API_KEY"], capabilities: ["academic-search", "research"] },
  { id: "posthog", name: "PostHog", env: ["POSTHOG_PROJECT_API_KEY", "POSTHOG_API_KEY"], capabilities: ["product-analytics", "ai-observability"] }
];

export function integrationStatus() {
  return integrations.map(({ id, name, env, capabilities }) => ({
    id,
    name,
    capabilities,
    configured: env.some(key => Boolean(process.env[key])),
    requiredEnvironment: env
  }));
}
