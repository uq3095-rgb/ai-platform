import test from "node:test";
import assert from "node:assert/strict";
import {isFreeModelId,isFreeChatModel,normalizeHFModel,listOpenCatalog} from "../src/model-catalog.js";
import {chat,generateWithReplicate,providerStatus,listModels} from "../src/providers.js";
const hf=(overrides={})=>({id:"org/model",tags:["license:apache-2.0"],gated:false,private:false,pipeline_tag:"text-generation",downloads:500,...overrides});
const free=(overrides={})=>({id:"org/model:free",name:"Model",pricing:{prompt:"0",completion:"0",request:"0"},architecture:{output_modalities:["text"]},...overrides});
const response=(body,link=null)=>({ok:true,json:async()=>body,headers:{get:()=>link}});

test("only explicit known free model variants are accepted",()=>{
 assert.ok(isFreeModelId("openrouter/free"));
 assert.ok(isFreeModelId("org/model:free"));
 assert.equal(isFreeModelId("org/model"),false);
 assert.ok(isFreeChatModel(free()));
 assert.equal(isFreeChatModel(free({pricing:{prompt:"0",completion:"0.1"}})),false);
 assert.equal(isFreeChatModel(free({pricing:{prompt:"0"}})),false);
 assert.equal(isFreeChatModel(free({pricing:{prompt:"0",completion:"0",request:"0.1"}})),false);
 assert.equal(isFreeChatModel(free({pricing:{prompt:"",completion:"0"}})),false);
 assert.equal(isFreeChatModel(free({architecture:{output_modalities:["image"]}})),false);
});
test("HF catalog requires clear supported licensing, public non-gated metadata",()=>{
 assert.equal(normalizeHFModel(hf()).license,"apache-2.0");
 for(const bad of [hf({gated:"manual"}),hf({private:true}),hf({tags:["license:other"]}),hf({tags:[]}),hf({tags:["license:mit","license:apache-2.0"]}),hf({id:"https://example.org/model"})])assert.equal(normalizeHFModel(bad),null);
 assert.equal(normalizeHFModel(hf(),"mit"),null);
});
test("HF search forwards bounded filters and opaque continuation, not secrets",async()=>{
 const data=await listOpenCatalog({source:"huggingface",search:"qwen & test",task:"text-generation"},async(url,opts)=>{
  assert.equal(url.origin,"https://huggingface.co");assert.equal(url.pathname,"/api/models");
  assert.equal(url.searchParams.get("search"),"qwen & test");
  assert.equal(url.searchParams.get("filter"),"license:apache-2.0");
  assert.equal(url.searchParams.get("pipeline_tag"),"text-generation");
  assert.equal(url.searchParams.get("limit"),"50");
  assert.equal(opts.headers.Authorization,undefined);
  return response([hf(),hf({id:"org/private",private:true})],'<https://huggingface.co/api/models?cursor=abc123>; rel="next"');
 });
 assert.equal(data.models.length,1);assert.equal(data.next_cursor,"abc123");
});
test("catalog ignores external links and validates filters",async()=>{
 const data=await listOpenCatalog({source:"huggingface",cursor:"abc"},async url=>{
  assert.equal(url.searchParams.get("cursor"),"abc");
  return response([hf()],'<https://example.org/api/models?cursor=unsafe>; rel="next"');
 });
 assert.equal(data.next_cursor,null);
 await assert.rejects(listOpenCatalog({source:"other"},()=>{throw new Error("must not fetch")}),{status:400});
 await assert.rejects(listOpenCatalog({source:"huggingface",task:"unknown"},()=>{throw new Error("must not fetch")}),{status:400});
});
test("openrouter source filters free text entries and paginates",async()=>{
 const all=Array.from({length:52},(_,i)=>free({id:"org/model"+String(i).padStart(2,"0")+":free"}));
 all.push(free({id:"org/paid",pricing:{prompt:"1",completion:"1"}}));
 const fetcher=async(url,opts)=>{assert.equal(url,"https://openrouter.ai/api/v1/models");assert.equal(opts.headers.Authorization,undefined);return response({data:all});};
 const page=await listOpenCatalog({source:"openrouter"},fetcher);
 assert.equal(page.total,52);assert.equal(page.models.length,50);assert.equal(page.next_cursor,"50");
 const next=await listOpenCatalog({source:"openrouter",cursor:page.next_cursor},fetcher);
 assert.equal(next.models.length,2);assert.equal(next.next_cursor,null);
});
test("free chat provider refuses paid IDs before network request",async()=>{
 await assert.rejects(chat({provider:"openrouter-free",model:"org/paid",messages:[{role:"user",content:"hello"}]}),{status:400});
});
test("free chat requests official endpoint without paid fallback or requested plugins",async()=>{
 const prevFetch=globalThis.fetch, prevKey=process.env.OPENROUTER_API_KEY, prevBase=process.env.OPENROUTER_BASE_URL;
 process.env.OPENROUTER_API_KEY="test-fixture-not-a-key";
 process.env.OPENROUTER_BASE_URL="https://example.org";
 try{
  globalThis.fetch=async(url,opts)=>{
   assert.equal(url,"https://openrouter.ai/api/v1/chat/completions");
   const request=JSON.parse(opts.body);
   assert.equal(request.model,"org/model:free");assert.equal(request.models,undefined);assert.deepEqual(request.plugins,[]);
   return response({choices:[{message:{content:"fixture"}}]});
  };
  const result=await chat({provider:"openrouter-free",model:"org/model:free",messages:[{role:"user",content:"hello"}]});
  assert.equal(result.text,"fixture");assert.equal(result.provider,"openrouter-free");
 }finally{
  globalThis.fetch=prevFetch;
  if(prevKey===undefined)delete process.env.OPENROUTER_API_KEY;else process.env.OPENROUTER_API_KEY=prevKey;
  if(prevBase===undefined)delete process.env.OPENROUTER_BASE_URL;else process.env.OPENROUTER_BASE_URL=prevBase;
 }
});

test("deployment free-only guard blocks paid providers and media before any call",async()=>{
 const previous=process.env.FREE_ONLY_MODE;
 process.env.FREE_ONLY_MODE="1";
 try{
  for(const provider of ["huggingface","openrouter","openai","anthropic","google","compatible","unknown"]){
   await assert.rejects(chat({provider,model:"org/model",messages:[{role:"user",content:"hello"}]}),{status:403});
  }
  await assert.rejects(generateWithReplicate({model:"org/model",input:{prompt:"hello"}}),{status:403});
  await assert.rejects(chat({provider:"retired-provider",model:"any",messages:[{role:"user",content:"hello"}]}),{status:400});
  assert.deepEqual(Object.keys(providerStatus()),["openrouter-free","cloudflare-free"]);
  const originalKey=process.env.OPENROUTER_API_KEY;
  try{delete process.env.OPENROUTER_API_KEY;assert.ok((await listModels()).every(model=>["openrouter-free","cloudflare-free"].includes(model.provider)));}
  finally{if(originalKey!==undefined)process.env.OPENROUTER_API_KEY=originalKey;}
 }finally{if(previous===undefined)delete process.env.FREE_ONLY_MODE;else process.env.FREE_ONLY_MODE=previous;}
});
