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

function publicWebUiUrl() {
  const raw = String(process.env.OPEN_WEBUI_PUBLIC_URL || "").trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) return null;
    if (process.env.NODE_ENV === "production" && url.protocol !== "https:") return null;
    return url.origin + url.pathname.replace(/\/$/, "");
  } catch {
    return null;
  }
}

export function integrationStatus() {
  const items = integrations.map(({ id, name, env, capabilities }) => ({
    id,
    name,
    capabilities,
    configured: env.some(key => Boolean(process.env[key])),
    ...(id === "hubspot" ? { readOnly: true, portalConfigured: Boolean(process.env.HUBSPOT_PORTAL_ID) } : {}),
    requiredEnvironment: env
  }));
  const chatConfigured = Boolean(process.env.DIFY_CHAT_API_KEY);
  const workflowConfigured = Boolean(process.env.DIFY_WORKFLOW_API_KEY);
  const webUiUrl = publicWebUiUrl();
  return [
    ...items,
    {
      id: "dify",
      name: "Dify",
      capabilities: ["chatflow", "workflow", "rag"],
      configured: chatConfigured || workflowConfigured,
      chatConfigured,
      workflowConfigured
    },
    {
      id: "open-webui",
      name: "Open WebUI",
      capabilities: ["multi-model-chat", "knowledge-workspaces"],
      configured: Boolean(webUiUrl),
      publicUrl: webUiUrl
    }
  ];
}
