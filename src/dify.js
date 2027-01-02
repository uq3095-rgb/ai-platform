const API_TIMEOUT_MS = 120000;
const MAX_INPUT_BYTES = 16 * 1024;

function httpError(message, status = 503) {
  return Object.assign(new Error(message), { status });
}

function apiBaseUrl() {
  const raw = String(process.env.DIFY_API_BASE_URL || "https://api.dify.ai/v1").trim();
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw httpError("DIFY_API_BASE_URL must be a valid absolute URL", 503);
  }

  if (!["https:", "http:"].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw httpError("DIFY_API_BASE_URL must be HTTP(S) without credentials, query, or fragment", 503);
  }
  if (process.env.NODE_ENV === "production" && parsed.protocol !== "https:") {
    throw httpError("DIFY_API_BASE_URL must use HTTPS in production", 503);
  }

  let path = parsed.pathname.replace(/\/+$/, "");
  if (!path.endsWith("/v1") && !path.endsWith("/v2")) path += "/v1";
  return parsed.origin + path;
}

function apiKeyFor(app) {
  const keyName = app === "workflow" ? "DIFY_WORKFLOW_API_KEY" : "DIFY_CHAT_API_KEY";
  const key = String(process.env[keyName] || "").trim();
  if (!key) throw httpError("Dify " + app + " integration is not configured", 503);
  return key;
}

function validateInputs(inputs = {}) {
  if (!inputs || typeof inputs !== "object" || Array.isArray(inputs) || Object.getPrototypeOf(inputs) !== Object.prototype) {
    throw Object.assign(new Error("inputs must be a JSON object"), { status: 400 });
  }
  let encoded;
  try {
    encoded = JSON.stringify(inputs);
  } catch {
    throw Object.assign(new Error("inputs must be valid JSON"), { status: 400 });
  }
  if (Buffer.byteLength(encoded, "utf8") > MAX_INPUT_BYTES) {
    throw Object.assign(new Error("inputs must not exceed 16 KB"), { status: 413 });
  }
  return inputs;
}

function validateUser(userId) {
  if (typeof userId !== "string" || !userId.trim() || userId.length > 120) {
    throw Object.assign(new Error("A valid authenticated user is required"), { status: 401 });
  }
  return "omnimind:" + userId;
}

async function requestDify(app, endpoint, body) {
  const base = apiBaseUrl();
  const key = apiKeyFor(app);
  let response;
  try {
    response = await fetch(base + "/" + endpoint.replace(/^\/+/, ""), {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + key,
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      redirect: "error",
      signal: AbortSignal.timeout(API_TIMEOUT_MS)
    });
  } catch (error) {
    if (error?.name === "TimeoutError" || error?.name === "AbortError") {
      throw httpError("Dify request timed out", 504);
    }
    throw httpError("Unable to reach the configured Dify API", 502);
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const upstreamMessage = typeof data.message === "string" ? data.message :
      typeof data.error === "string" ? data.error : "Dify returned HTTP " + response.status;
    throw httpError("Dify API error: " + upstreamMessage.replace(/[\r\n\t]/g, " ").slice(0, 300), 502);
  }
  return data;
}

export function difyConfigStatus() {
  const hasBase = Boolean(process.env.DIFY_API_BASE_URL || "https://api.dify.ai/v1");
  return {
    configured: hasBase && Boolean(process.env.DIFY_CHAT_API_KEY || process.env.DIFY_WORKFLOW_API_KEY),
    chatConfigured: hasBase && Boolean(process.env.DIFY_CHAT_API_KEY),
    workflowConfigured: hasBase && Boolean(process.env.DIFY_WORKFLOW_API_KEY)
  };
}

export async function getDifyInfo({ app = "chat" } = {}) {
  if (!["chat", "workflow"].includes(app)) {
    throw Object.assign(new Error("app must be chat or workflow"), { status: 400 });
  }
  const info = await requestDify(app, "info");
  return {
    name: typeof info.name === "string" ? info.name : "Dify application",
    description: typeof info.description === "string" ? info.description : "",
    mode: typeof info.mode === "string" ? info.mode : app,
    tags: Array.isArray(info.tags) ? info.tags.filter(tag => typeof tag === "string").slice(0, 20) : []
  };
}

export async function runDifyChat({ query, conversationId = "", inputs = {}, userId }) {
  if (typeof query !== "string" || !query.trim() || query.length > 12000) {
    throw Object.assign(new Error("query must contain 1–12,000 characters"), { status: 400 });
  }
  if (typeof conversationId !== "string" || conversationId.length > 160) {
    throw Object.assign(new Error("conversationId is invalid"), { status: 400 });
  }
  const data = await requestDify("chat", "chat-messages", {
    inputs: validateInputs(inputs),
    query: query.trim(),
    response_mode: "blocking",
    conversation_id: conversationId,
    user: validateUser(userId)
  });
  return {
    answer: typeof data.answer === "string" ? data.answer : "",
    conversation_id: typeof data.conversation_id === "string" ? data.conversation_id : "",
    message_id: typeof data.message_id === "string" ? data.message_id : "",
    created_at: data.created_at ?? null,
    metadata: data.metadata && typeof data.metadata === "object" ? data.metadata : {},
    mode: "blocking"
  };
}

export async function runDifyWorkflow({ inputs = {}, userId }) {
  const data = await requestDify("workflow", "workflows/run", {
    inputs: validateInputs(inputs),
    response_mode: "blocking",
    user: validateUser(userId)
  });
  return {
    workflow_run_id: typeof data.workflow_run_id === "string" ? data.workflow_run_id : "",
    task_id: typeof data.task_id === "string" ? data.task_id : "",
    status: typeof data.status === "string" ? data.status : "unknown",
    outputs: data.data?.outputs && typeof data.data.outputs === "object" ? data.data.outputs : {},
    error: typeof data.data?.error === "string" ? data.data.error : null,
    elapsed_time: data.elapsed_time ?? null,
    total_tokens: data.total_tokens ?? null,
    mode: "blocking"
  };
}
