const host = (process.env.POSTHOG_HOST || "https://us.i.posthog.com").replace(/\/$/, "");
const projectKey = process.env.POSTHOG_PROJECT_API_KEY || process.env.POSTHOG_API_KEY || "";

export function analyticsReady() {
  return Boolean(projectKey);
}

export async function track(event, distinctId, properties = {}) {
  if (!projectKey || !distinctId) return false;
  try {
    const response = await fetch(`${host}/capture/`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        api_key: projectKey,
        event,
        distinct_id: String(distinctId),
        properties: {
          ...properties,
          app: "omnimind-ai-platform",
          environment: process.env.NODE_ENV || "development"
        },
        timestamp: new Date().toISOString()
      }),
      signal: AbortSignal.timeout(2500)
    });
    return response.ok;
  } catch {
    return false;
  }
}
