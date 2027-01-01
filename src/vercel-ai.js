/** An opt-in Vercel AI Gateway adapter restricted to a single $0-priced endpoint.
 * Provider terms allow retention of prompts and responses. Never send secrets.
 * The operator must first verify the team's free tier, disable auto-reload,
 * confirm routing rules and successfully run a live synthetic test.
 */
const base="https://ai-gateway.vercel.sh/v1";
const modelId="nvidia/nemotron-3.5-lightning-free";
const error=(message,status)=>Object.assign(new Error(message),{status});
export const vercelFreeReady=()=>Boolean(process.env.AI_GATEWAY_API_KEY)&&process.env.VERCEL_AI_FREE_VERIFIED==="1";
export const vercelFreeModels=()=>vercelFreeReady()?[{id:modelId,name:"Nemotron 3.5 Lightning Free",provider:"vercel-free",modalities:["text"],kind:"chat"}]:[];
function zero(value){return typeof value==="string"&&/^0(?:\.0+)?$/.test(value)||typeof value==="number"&&value===0;}
export async function runVercelFree({model,messages,temperature,max_tokens},fetcher=fetch){
 if(model!==modelId)throw error("Only the verified zero-price Nemotron endpoint is permitted",400);
 if(!vercelFreeReady())throw error("Vercel AI requires free-account verification and a successful live test",503);
 if(!Array.isArray(messages)||!messages.length||messages.length>40||
    messages.some(m=>!m||!["user","assistant","system"].includes(m.role)||typeof m.content!=="string"||m.content.length>12000)||
    messages.reduce((n,m)=>n+m.content.length,0)>32000)throw error("Invalid cloud chat messages",400);
 if(!Number.isInteger(max_tokens)||max_tokens<1||!Number.isFinite(temperature)||temperature<0||temperature>2)throw error("Invalid generation parameters",400);
 // The public model endpoint is verified every time without an API key.
 let metadata;
 try{
  const response=await fetcher(base+"/models/"+modelId+"/endpoints",{signal:AbortSignal.timeout(10000),redirect:"error"});
  if(!response.ok)throw new Error("Metadata unavailable");
  metadata=(await response.json()).data;
 }catch{throw error("Could not verify the current zero-price model",503);}
 if(metadata?.id!==modelId||!Array.isArray(metadata.endpoints)||metadata.endpoints.length!==1||
    metadata.endpoints[0].provider_name!=="nvidia"||
    !["prompt","completion","internal_reasoning","input_cache_read","web_search","image","image_output"].every(k=>zero(metadata.endpoints[0].pricing?.[k])))throw error("Current model pricing or routing is not verified as zero",403);
 let response,body;
 try{
  response=await fetcher(base+"/chat/completions",{
   method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+process.env.AI_GATEWAY_API_KEY},
   redirect:"error",signal:AbortSignal.timeout(90000),
   body:JSON.stringify({model:modelId,messages:messages.map(({role,content})=>({role,content})),temperature,max_tokens:Math.min(max_tokens,2048),stream:false,providerOptions:{gateway:{only:["nvidia"]}}})
  });
  body=await response.json().catch(()=>null);
 }catch{throw error("Vercel cloud inference is temporarily unavailable",502);}
 if(!response.ok){
  if(response.status===403||response.status===402)throw error("Vercel free access requires verification or available free quota; no paid fallback",403);
  if(response.status===429)throw error("Free model rate limit reached",429);
  throw error("Cloud inference failed; no paid fallback",502);
 }
 const text=body?.choices?.[0]?.message?.content;
 if(typeof text!=="string"||!text.trim())throw error("The model returned an empty response",502);
 return {text,model:modelId,provider:"vercel-free",usage:body.usage};
}
