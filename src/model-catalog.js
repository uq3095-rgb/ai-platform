const HF_ENDPOINT = "https://huggingface.co/api/models";
const OR_ENDPOINT = "https://openrouter.ai/api/v1/models";
const PAGE_SIZE = 50;

export const OPEN_LICENSES = Object.freeze([
  "apache-2.0", "mit", "bsd-2-clause", "bsd-3-clause", "isc",
  "mpl-2.0", "gpl-2.0", "gpl-3.0", "agpl-3.0", "lgpl-2.1", "lgpl-3.0", "cc0-1.0"
]);
export const TASKS = Object.freeze([
  "text-generation", "text2text-generation", "question-answering", "summarization",
  "translation", "feature-extraction", "sentence-similarity", "text-classification",
  "image-text-to-text", "visual-question-answering", "text-to-image", "image-to-image",
  "image-classification", "object-detection", "text-to-video", "image-to-video",
  "automatic-speech-recognition", "text-to-speech", "audio-to-audio", "audio-classification"
]);

function invalid(message) { return Object.assign(new Error(message), {status:400}); }

export function isFreeModelId(id) {
  return typeof id === "string" && (id === "openrouter/free" || /^[a-z0-9_.-]+\/[a-z0-9_.-]+:free$/i.test(id));
}
const isZero = value => (typeof value === "number" || (typeof value === "string" && value.trim() !== "")) && Number(value) === 0;
export function isFreeChatModel(model) {
  // Do not infer price from a name, nor treat an unknown price as zero.
  const pricing = model?.pricing;
  return isFreeModelId(model?.id) && model.id !== "openrouter/free" &&
    pricing && isZero(pricing.prompt) && isZero(pricing.completion) &&
    Object.values(pricing).every(isZero) &&
    (!model.architecture?.output_modalities || model.architecture.output_modalities.includes("text"));
}
export function normalizeHFModel(model, license = "all") {
  const id = model?.id ?? model?.modelId;
  if (typeof id !== "string" || !/^[\w.-]+\/[\w.-]+$/.test(id) || model.private || model.gated || model.disabled) return null;
  const licenses = Array.isArray(model.tags) ? model.tags.filter(t => typeof t === "string" && t.startsWith("license:")).map(t => t.slice(8)) : [];
  if (typeof model.cardData?.license === "string") licenses.push(model.cardData.license);
  const unique = [...new Set(licenses)];
  // Ambiguous, restricted and missing licenses are omitted, not guessed.
  if (unique.length !== 1 || !OPEN_LICENSES.includes(unique[0]) || (license !== "all" && unique[0] !== license)) return null;
  return {id, name:id, source:"huggingface", task:model.pipeline_tag || "other",
    license:unique[0], downloads:Number.isFinite(model.downloads) ? model.downloads : null,
    access:"catalog", url:`https://huggingface.co/${id.split("/").map(encodeURIComponent).join("/")}`};
}
function nextCursor(link) {
  for (const part of (link || "").split(",")) {
    const match = part.match(/<([^>]+)>\s*;\s*rel="?next"?/i);
    if (!match) continue;
    try {
      const url = new URL(match[1]);
      if (url.origin === new URL(HF_ENDPOINT).origin && url.pathname === new URL(HF_ENDPOINT).pathname) {
        const cursor = url.searchParams.get("cursor");
        if (cursor && cursor.length <= 4096) return cursor;
      }
    } catch { /* Ignore invalid links. */ }
  }
  return null;
}
async function getJson(fetcher, url) {
  const response = await fetcher(url, {headers:{accept:"application/json"}, signal:AbortSignal.timeout(12000), redirect:"error"});
  if (!response.ok) throw Object.assign(new Error("Catalog source is temporarily unavailable"), {status:502});
  return {body:await response.json(), link:response.headers?.get("link")};
}

export async function listOpenCatalog({source="huggingface", search="", task="all", license="apache-2.0", cursor=""} = {}, fetcher=fetch) {
  if (![source, search, task, license, cursor].every(v => typeof v === "string")) throw invalid("Invalid catalog filters");
  search=search.trim();
  if (search.length > 120 || cursor.length > 4096) throw invalid("Catalog filter too long");
  if (source === "openrouter") {
    if (cursor && !/^\d{1,6}$/.test(cursor)) throw invalid("Invalid catalog cursor");
    const {body} = await getJson(fetcher, OR_ENDPOINT);
    if (!Array.isArray(body.data)) throw Object.assign(new Error("Unexpected OpenRouter catalog response"), {status:502});
    const records = body.data.filter(isFreeChatModel)
      .filter(m => !search || (m.id+" "+(m.name||"")).toLowerCase().includes(search.toLowerCase()))
      .sort((a,b)=>a.id.localeCompare(b.id));
    const offset=Number(cursor||0);
    const models=records.slice(offset,offset+PAGE_SIZE).map(m=>({
      id:m.id, name:m.name||m.id, source:"openrouter", task:"text-generation",
      license:null, access:"free-inference", url:"https://openrouter.ai/"+m.id.split("/").map(encodeURIComponent).join("/")
    }));
    return {models, next_cursor:offset+PAGE_SIZE<records.length?String(offset+PAGE_SIZE):null, total:records.length};
  }
  if (source !== "huggingface" || (task !== "all" && !TASKS.includes(task)) ||
      (license !== "all" && !OPEN_LICENSES.includes(license))) throw invalid("Unsupported catalog filters");
  const url=new URL(HF_ENDPOINT);
  url.searchParams.set("sort","downloads");
  url.searchParams.set("direction","-1");
  url.searchParams.set("limit",String(PAGE_SIZE));
  url.searchParams.set("full","true");
  url.searchParams.set("gated","false");
  if (search) url.searchParams.set("search",search);
  if (task !== "all") url.searchParams.set("pipeline_tag",task);
  if (license !== "all") url.searchParams.set("filter","license:"+license);
  if (cursor) url.searchParams.set("cursor",cursor);
  const {body, link}=await getJson(fetcher,url);
  if (!Array.isArray(body)) throw Object.assign(new Error("Unexpected Hugging Face catalog response"),{status:502});
  const models=body.map(m=>normalizeHFModel(m,license)).filter(Boolean);
  return {models, next_cursor:nextCursor(link), total:null};
}
