import { cloudflareStatus, cloudflareChatModels, runCloudflareModel } from "./cloudflare-ai.js";
import { isFreeModelId, isFreeChatModel } from "./model-catalog.js";
const env = process.env;
export const freeOnlyMode = () => env.FREE_ONLY_MODE === "1";
const requirePaidEnabled = () => {
  if (freeOnlyMode()) throw Object.assign(new Error("This deployment only permits free inference"), {status:403});
};

export const providerStatus = () => freeOnlyMode() ? {"openrouter-free":Boolean(env.OPENROUTER_API_KEY),"cloudflare-free":cloudflareStatus()} : ({
  openrouter: Boolean(env.OPENROUTER_API_KEY),
  "openrouter-free": Boolean(env.OPENROUTER_API_KEY),
  "cloudflare-free": cloudflareStatus(),
  openai: Boolean(env.OPENAI_API_KEY),
  anthropic: Boolean(env.ANTHROPIC_API_KEY),
  google: Boolean(env.GOOGLE_API_KEY),
  compatible: Boolean(env.OPENAI_COMPATIBLE_BASE_URL && env.OPENAI_COMPATIBLE_API_KEY),
  replicate: Boolean(env.REPLICATE_API_TOKEN),
  fal: Boolean(env.FAL_KEY),
  huggingface: Boolean(env.HF_TOKEN)
});

export const featuredModels = [
  { id:"openrouter/free", name:"Free Models Router", provider:"openrouter-free", modalities:["text"], kind:"chat" },
  { id:"openai/gpt-4.1", name:"GPT-4.1", provider:"openrouter", modalities:["text","reasoning","vision"], kind:"chat" },
  { id:"anthropic/claude-sonnet-4", name:"Claude Sonnet", provider:"openrouter", modalities:["text","reasoning","vision"], kind:"chat" },
  { id:"google/gemini-2.5-pro", name:"Gemini Pro", provider:"openrouter", modalities:["text","reasoning","vision"], kind:"chat" },
  { id:"x-ai/grok-3", name:"Grok", provider:"openrouter", modalities:["text","reasoning","vision"], kind:"chat" },
  { id:"meta-llama/llama-4-maverick", name:"Llama 4 Maverick", provider:"openrouter", modalities:["text","vision"], kind:"chat" },
  { id:"deepseek/deepseek-r1", name:"DeepSeek R1", provider:"openrouter", modalities:["text","reasoning"], kind:"chat" },
  { id:"qwen/qwen3-235b-a22b", name:"Qwen 3", provider:"openrouter", modalities:["text","reasoning"], kind:"chat" },
  { id:"deepseek-ai/DeepSeek-V4.1-Flash", name:"DeepSeek V4.1 Flash · Open weights", provider:"huggingface", modalities:["text","reasoning"], kind:"chat" },
  { id:"meta-llama/Llama-3.1-8B-Instruct", name:"Llama 3.1 8B Instruct · Open weights", provider:"huggingface", modalities:["text"], kind:"chat" }
];

export async function listModels({ modality } = {}) {
  let models = [...featuredModels,...cloudflareChatModels()];
  if (!freeOnlyMode() && env.HF_TOKEN) {
    try {
      const response = await fetch(`${env.HF_BASE_URL || "https://router.huggingface.co/v1"}/models`, {
        headers: { Authorization: `Bearer ${env.HF_TOKEN}` },
        signal: AbortSignal.timeout(15000)
      });
      if (response.ok) {
        const body = await response.json();
        const dynamic = (body.data || []).map(m => ({
          id:m.id, name:m.id, provider:"huggingface",
          modalities:m.architecture?.input_modalities || ["text"],
          context_length:m.context_length, pricing:m.pricing,
          kind:"chat", source:"huggingface"
        }));
        const byId = new Map([...models,...dynamic].map(m => [m.provider+":"+m.id,m]));
        models = [...byId.values()];
      }
    } catch (error) {
      // Keep curated open-weight models available when discovery is temporarily offline.
    }
  }
  if (env.OPENROUTER_API_KEY) {
    try {
      const response = await fetch(`${env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1"}/models`, {
        headers: { Authorization: `Bearer ${env.OPENROUTER_API_KEY}` },
        signal: AbortSignal.timeout(15000)
      });
      if (response.ok) {
        const body = await response.json();
        const dynamic = (body.data || []).map(m => ({
          id:m.id, name:m.name || m.id, provider:"openrouter",
          modalities:m.architecture?.input_modalities || ["text"],
          context_length:m.context_length, pricing:m.pricing,
          kind:"chat", source:"openrouter"
        }));
        if (!env.OPENROUTER_BASE_URL || env.OPENROUTER_BASE_URL.replace(/\/$/,"") === "https://openrouter.ai/api/v1") {
          dynamic.push(...(body.data || []).filter(isFreeChatModel).map(m=>({
            id:m.id,name:m.name||m.id,provider:"openrouter-free",modalities:["text"],kind:"chat",source:"openrouter"
          })));
        }
        const byId = new Map([...models,...dynamic].map(m => [m.provider+":"+m.id,m]));
        models = [...byId.values()];
      }
    } catch (error) {
      // Keep the curated registry available when discovery is temporarily offline.
    }
  }
  if (freeOnlyMode()) models = models.filter(m => ["openrouter-free","cloudflare-free"].includes(m.provider));
  if (modality) models = models.filter(m => (m.modalities || []).includes(modality));
  return models;
}

async function jsonRequest(url, options = {}) {
  const response = await fetch(url, { ...options, signal: options.signal || AbortSignal.timeout(90000) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data.error?.message || data.message || `Provider returned HTTP ${response.status}`;
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  return data;
}

export async function chat({ provider = freeOnlyMode() ? "openrouter-free" : "openrouter", model, messages, temperature = 0.7, max_tokens = 2048 }) {
  const supportedProviders = ["openrouter-free","cloudflare-free","openrouter","openai","anthropic","google","huggingface","compatible"];
  if (!supportedProviders.includes(provider)) {
    if (freeOnlyMode()) requirePaidEnabled();
    throw Object.assign(new Error("Unsupported AI provider"),{status:400});
  }
  if (!["openrouter-free","cloudflare-free"].includes(provider)) requirePaidEnabled();
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > 80) throw new Error("messages must contain between 1 and 80 items");
  if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) throw new Error("temperature must be between 0 and 2");
  if (!Number.isInteger(max_tokens) || max_tokens < 1 || max_tokens > 32768) throw new Error("max_tokens must be between 1 and 32768");
  const normalized = messages.map(m => ({ role:m.role, content:m.content }));
  if (normalized.some(m => !["system","user","assistant"].includes(m.role) || typeof m.content !== "string" || m.content.length > 100000)) {
    throw new Error("Each message requires a supported role and string content");
  }

  if (provider === "cloudflare-free") return runCloudflareModel({model,task:"chat",input:{messages:normalized,temperature,max_tokens}});

  if (provider === "anthropic") {
    if (!env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not configured");
    const system = normalized.filter(m => m.role === "system").map(m => m.content).join("\n");
    const data = await jsonRequest(`${env.ANTHROPIC_BASE_URL || "https://api.anthropic.com"}/v1/messages`, {
      method:"POST", headers:{"content-type":"application/json","x-api-key":env.ANTHROPIC_API_KEY,"anthropic-version":"2023-06-01"},
      body:JSON.stringify({ model:model || env.ANTHROPIC_DEFAULT_MODEL, max_tokens, temperature, system:system || undefined, messages:normalized.filter(m => m.role !== "system") })
    });
    return { text:(data.content || []).filter(x => x.type === "text").map(x => x.text).join("\n"), usage:data.usage, provider };
  }

  if (provider === "google") {
    if (!env.GOOGLE_API_KEY) throw new Error("GOOGLE_API_KEY is not configured");
    const selected = model || env.GOOGLE_DEFAULT_MODEL;
    if (!selected) throw new Error("Select a Gemini model");
    const system = normalized.filter(m => m.role === "system").map(m => m.content).join("\n");
    const contents = normalized.filter(m => m.role !== "system").map(m => ({ role:m.role === "assistant" ? "model" : "user", parts:[{text:m.content}] }));
    const data = await jsonRequest(`${env.GOOGLE_BASE_URL || "https://generativelanguage.googleapis.com/v1beta"}/models/${encodeURIComponent(selected)}:generateContent?key=${encodeURIComponent(env.GOOGLE_API_KEY)}`, {
      method:"POST", headers:{"content-type":"application/json"},
      body:JSON.stringify({ ...(system ? {systemInstruction:{parts:[{text:system}]}} : {}), contents, generationConfig:{temperature,maxOutputTokens:max_tokens} })
    });
    return { text:(data.candidates?.[0]?.content?.parts || []).map(x => x.text || "").join(""), usage:data.usageMetadata, provider };
  }

  let base, key, selected, label;
  if (provider === "openrouter-free") {
    selected=model || "openrouter/free";
    if (!isFreeModelId(selected)) throw Object.assign(new Error("Select an explicit free OpenRouter model"),{status:400});
    // This route is intentionally pinned to the official endpoint and never requests paid fallback models or plugins.
    base="https://openrouter.ai/api/v1"; key=env.OPENROUTER_API_KEY; label="OpenRouter Free";
  } else if (provider === "huggingface") {
    base=env.HF_BASE_URL || "https://router.huggingface.co/v1"; key=env.HF_TOKEN; selected=model || "deepseek-ai/DeepSeek-V4.1-Flash"; label="Hugging Face Inference Providers";
  } else if (provider === "openai") {
    base=env.OPENAI_BASE_URL || "https://api.openai.com/v1"; key=env.OPENAI_API_KEY; selected=model || env.OPENAI_DEFAULT_MODEL; label="OpenAI";
  } else if (provider === "compatible") {
    base=env.OPENAI_COMPATIBLE_BASE_URL; key=env.OPENAI_COMPATIBLE_API_KEY; selected=model || env.OPENAI_COMPATIBLE_DEFAULT_MODEL; label=env.OPENAI_COMPATIBLE_NAME || "Compatible provider";
  } else {
    base=env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1"; key=env.OPENROUTER_API_KEY; selected=model; label="OpenRouter";
  }
  if (!key || !base) throw new Error(`${label} is not configured`);
  if (!selected) throw new Error("Select a model before sending a message");
  const data = await jsonRequest(`${base.replace(/\/$/,"")}/chat/completions`, {
    method:"POST", headers:{"content-type":"application/json",Authorization:`Bearer ${key}`, ...(provider === "openrouter" ? {"HTTP-Referer":env.APP_ORIGIN || "http://localhost:3000","X-Title":"Omnimind AI Platform"} : {})},
    body:JSON.stringify({model:selected,messages:normalized,temperature,max_tokens,...(provider==="openrouter-free"?{plugins:[]}: {})})
  });
  return { text:data.choices?.[0]?.message?.content || "", usage:data.usage, provider, model:selected };
}

export async function generateWithReplicate({ model, input, webhook }) {
  requirePaidEnabled();
  if (!env.REPLICATE_API_TOKEN) throw new Error("REPLICATE_API_TOKEN is not configured");
  if (!/^[\w.-]+\/[\w.-]+(?::[a-f0-9]{64})?$/.test(model || "")) throw new Error("model must be an owner/model slug or versioned model");
  const [slug, version] = model.split(":");
  const url = version
    ? `${env.REPLICATE_API_BASE_URL || "https://api.replicate.com/v1"}/predictions`
    : `${env.REPLICATE_API_BASE_URL || "https://api.replicate.com/v1"}/models/${slug}/predictions`;
  const body = {input:input || {}, ...(version ? {version} : {}), ...(webhook ? {webhook,webhook_events_filter:["start","completed"]} : {})};
  const data = await jsonRequest(url, {
    method:"POST", headers:{"content-type":"application/json",Authorization:`Bearer ${env.REPLICATE_API_TOKEN}`},
    body:JSON.stringify(body)
  });
  return { id:data.id, status:data.status, urls:data.urls, output:data.output || null };
}

export async function getReplicatePrediction(id) {
  if (!env.REPLICATE_API_TOKEN) throw new Error("REPLICATE_API_TOKEN is not configured");
  if (!/^[a-z0-9]{10,40}$/i.test(id || "")) throw new Error("Invalid Replicate prediction ID");
  return jsonRequest(`${env.REPLICATE_API_BASE_URL || "https://api.replicate.com/v1"}/predictions/${encodeURIComponent(id)}`, {
    headers:{Authorization:`Bearer ${env.REPLICATE_API_TOKEN}`}
  });
}
