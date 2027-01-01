/**
 * Managed Workers AI integration. No inference without an explicitly verified Free
 * Workers account, an account-scoped inference token, and a tested model allowlist.
 * The account's Free plan must enforce the daily hard cap; no paid fallback.
 */
const registry = Object.freeze([
  {id:"@cf/qwen/qwen3-30b-a3b-fp8",name:"Qwen3 30B A3B",task:"chat"},
  {id:"@cf/zai-org/glm-4.7-flash",name:"GLM 4.7 Flash",task:"chat"},
  {id:"@cf/qwen/qwen2.5-coder-32b-instruct",name:"Qwen2.5 Coder 32B",task:"chat"},
  {id:"@cf/openai/gpt-oss-20b",name:"GPT-OSS 20B",task:"chat"},
  {id:"@cf/qwen/qwen3.8-27b",name:"Qwen3.8 27B",task:"chat"},
  {id:"@cf/meta/m2m100-1.2b",name:"M2M100 1.2B",task:"translation"},
  {id:"@cf/baai/bge-m3",name:"BGE-M3",task:"embedding"},
  {id:"@cf/black-forest-labs/flux-1-schnell",name:"FLUX.1 Schnell",task:"image"},
  {id:"@cf/openai/whisper-large-v3-turbo",name:"Whisper Large v3 Turbo",task:"transcription"}
].map(Object.freeze));
const error=(message,status=400)=>Object.assign(new Error(message),{status});
const configured=()=>process.env.CLOUDFLARE_AI_FREE_PLAN_CONFIRMED==="1" &&
  /^[a-f0-9]{32}$/i.test(process.env.CLOUDFLARE_ACCOUNT_ID||"") &&
  Boolean(process.env.CLOUDFLARE_AI_TOKEN);
export function cloudflareModels(){
  const tested=new Set((process.env.CLOUDFLARE_AI_TESTED_MODELS||"").split(",").map(x=>x.trim()));
  return registry.map(m=>({...m,available:!!configured()&&tested.has(m.id)}));
}
export function cloudflareStatus(){return cloudflareModels().some(m=>m.available&&m.task==="chat");}
export function cloudflareChatModels(){return cloudflareModels().filter(m=>m.available&&m.task==="chat").map(m=>({...m,provider:"cloudflare-free",modalities:["text"],kind:"chat"}));}
const validText=(value,max=6000)=>typeof value==="string"&&value.trim().length>0&&value.length<=max;
const language=value=>typeof value==="string"&&/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/.test(value);
export function buildCloudflareInput(task,input={}){
  if(!input||typeof input!=="object"||Array.isArray(input))throw error("Invalid model input");
  if(task==="chat"){
    const {messages,temperature=0.4,max_tokens=512}=input;
    if(!Array.isArray(messages)||messages.length<1||messages.length>40||
      messages.some(m=>!m||!["system","user","assistant"].includes(m.role)||!validText(m.content,12000))||
      messages.reduce((n,m)=>n+m.content.length,0)>32000)throw error("Invalid or oversized cloud chat history");
    if(!Number.isFinite(temperature)||temperature<0||temperature>2||!Number.isInteger(max_tokens)||max_tokens<1)throw error("Invalid generation parameters");
    return {messages:messages.map(({role,content})=>({role,content})),temperature,max_tokens:Math.min(max_tokens,4096),stream:false};
  }
  if(task==="translation"){
    if(!validText(input.text)||!language(input.source_lang)||!language(input.target_lang)||input.source_lang===input.target_lang)throw error("Provide text, distinct source and target language codes");
    return {text:input.text,source_lang:input.source_lang,target_lang:input.target_lang};
  }
  if(task==="embedding"){
    if(!validText(input.text))throw error("Provide text for the embedding");
    return {text:[input.text]};
  }
  if(task==="image"){
    if(!validText(input.prompt,1500))throw error("Provide a short image prompt");
    return {prompt:input.prompt,steps:4};
  }
  if(task==="transcription"){
    if(typeof input.audio!=="string"||input.audio.length<4||input.audio.length>1500000||!(/^[A-Za-z0-9+/]+={0,2}$/).test(input.audio)||input.audio.length%4!==0)throw error("Provide a small base64-encoded audio file");
    if(input.language&&!language(input.language))throw error("Invalid transcription language");
    return {audio:input.audio,task:"transcribe",...(input.language?{language:input.language}:{})};
  }
  throw error("Unsupported cloud task");
}
export async function runCloudflareModel({model,task,input},fetcher=fetch){
  const selected=cloudflareModels().find(m=>m.id===model&&m.task===task);
  if(!selected)throw error("Model is not permitted for this task");
  if(!selected.available)throw error("Cloud model is not configured and verified on a free account",503);
  const payload=buildCloudflareInput(task,input),account=process.env.CLOUDFLARE_ACCOUNT_ID;
  // All supported IDs come from the literal registry. No URL or endpoint override.
  const response=await fetcher("https://api.cloudflare.com/client/v4/accounts/"+account+"/ai/run/"+selected.id,{
    method:"POST",headers:{Authorization:"Bearer "+process.env.CLOUDFLARE_AI_TOKEN,"Content-Type":"application/json"},body:JSON.stringify(payload),signal:AbortSignal.timeout(90000),redirect:"error"
  });
  const body=await response.json().catch(()=>null);
  if(!response.ok||body?.success===false||!body?.result){
    const quota=[402,429].includes(response.status);
    throw error(quota?"Cloud provider daily quota or rate limit reached":"Cloud inference failed; no paid fallback was attempted",quota?429:502);
  }
  const result=body.result;
  if(task==="chat"){
    const text=result.response||result.choices?.[0]?.message?.content;
    if(typeof text!=="string"||!text.trim())throw error("Cloud model returned no text",502);
    return {text,model:selected.id,provider:"cloudflare-free",usage:result.usage};
  }
  if(task==="translation"){
    if(!validText(result.translated_text,24000))throw error("Translation returned no text",502);
    return {text:result.translated_text};
  }
  if(task==="transcription"){
    if(typeof result.text!=="string")throw error("Transcription returned no text",502);
    return {text:result.text};
  }
  if(task==="embedding"){
    const vector=result.data?.[0];
    if(!Array.isArray(vector)||!vector.length||vector.length>8192||!vector.every(Number.isFinite))throw error("Invalid embedding response",502);
    return {dimensions:vector.length,vector};
  }
  if(task==="image"){
    if(typeof result.image!=="string"||!result.image.length||result.image.length>5000000||!(/^[A-Za-z0-9+/]+={0,2}$/).test(result.image))throw error("Invalid generated image",502);
    return {image:result.image,mimeType:"image/jpeg"};
  }
}
