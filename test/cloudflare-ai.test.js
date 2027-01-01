import test from "node:test";
import assert from "node:assert/strict";
import {cloudflareModels,cloudflareStatus,runCloudflareModel,buildCloudflareInput} from "../src/cloudflare-ai.js";
import {chat,listModels,providerStatus} from "../src/providers.js";
const keyNames=["CLOUDFLARE_ACCOUNT_ID","CLOUDFLARE_AI_TOKEN","CLOUDFLARE_AI_FREE_PLAN_CONFIRMED","CLOUDFLARE_AI_TESTED_MODELS","FREE_ONLY_MODE"];
function envScope(fn){return async()=>{const before=Object.fromEntries(keyNames.map(k=>[k,process.env[k]]));try{for(const k of keyNames)delete process.env[k];await fn();}finally{for(const k of keyNames)if(before[k]===undefined)delete process.env[k];else process.env[k]=before[k];}};}
function configure(ids){Object.assign(process.env,{CLOUDFLARE_ACCOUNT_ID:"a".repeat(32),CLOUDFLARE_AI_TOKEN:"mock-key",CLOUDFLARE_AI_FREE_PLAN_CONFIRMED:"1",CLOUDFLARE_AI_TESTED_MODELS:ids.join(","),FREE_ONLY_MODE:"1"});}
const chatId="@cf/qwen/qwen3-30b-a3b-fp8";
test("disabled until plan, key and exact tested model are configured",envScope(async()=>{
 assert.equal(cloudflareStatus(),false);
 let calls=0;const fetcher=async()=>{calls++;};
 await assert.rejects(runCloudflareModel({model:chatId,task:"chat",input:{}},fetcher),{status:503});
 configure([chatId]);delete process.env.CLOUDFLARE_AI_FREE_PLAN_CONFIRMED;
 await assert.rejects(runCloudflareModel({model:chatId,task:"chat",input:{}},fetcher),{status:503});
 assert.equal(calls,0);assert.equal(cloudflareModels().every(m=>!m.available),true);
}));
test("cloud route pins origin, caps tokens and disallows caller-supplied model URLs",envScope(async()=>{
 configure([chatId]); let payload;
 const result=await runCloudflareModel({model:chatId,task:"chat",input:{messages:[{role:"user",content:"مرحبا"}],max_tokens:99999,plugins:["paid"]}},async(url,opts)=>{
  assert.equal(url,"https://api.cloudflare.com/client/v4/accounts/"+"a".repeat(32)+"/ai/run/"+chatId);
  assert.equal(opts.redirect,"error");assert.equal(opts.headers.Authorization,"Bearer mock-key");payload=JSON.parse(opts.body);
  return {ok:true,json:async()=>({success:true,result:{response:"مرحباً"}})};
 });
 assert.equal(result.text,"مرحباً");assert.equal(payload.max_tokens,4096);assert.equal(payload.plugins,undefined);
 await assert.rejects(runCloudflareModel({model:"https://example.com/model",task:"chat",input:{}},()=>assert.fail()),{status:400});
 await assert.rejects(runCloudflareModel({model:chatId,task:"image",input:{}},()=>assert.fail()),{status:400});
 assert.ok((await listModels()).some(m=>m.id===chatId&&m.provider==="cloudflare-free"));
 assert.equal(providerStatus()["cloudflare-free"],true);
}));
test("translation, embedding, image and audio are validated and normalized",envScope(async()=>{
 const ids=["@cf/meta/m2m100-1.2b","@cf/baai/bge-m3","@cf/black-forest-labs/flux-1-schnell","@cf/openai/whisper-large-v3-turbo"];configure(ids);
 const cases=[
  [ids[0],"translation",{text:"Hello",source_lang:"en",target_lang:"ar"},{translated_text:"مرحباً"},{text:"مرحباً"}],
  [ids[1],"embedding",{text:"Hello"},{data:[[0.1,0.2]]},{dimensions:2,vector:[0.1,0.2]}],
  [ids[2],"image",{prompt:"a blue cup"},{image:"YWJj"},{image:"YWJj",mimeType:"image/jpeg"}],
  [ids[3],"transcription",{audio:"YWJj"},{text:"Hello"},{text:"Hello"}]
 ];
 for(const [model,task,input,raw,expected] of cases){const out=await runCloudflareModel({model,task,input},async()=>({ok:true,json:async()=>({success:true,result:raw})}));assert.deepEqual(out,expected);}
 assert.throws(()=>buildCloudflareInput("transcription",{audio:"bad!"}),{status:400});
 assert.throws(()=>buildCloudflareInput("translation",{text:"hello",source_lang:"en",target_lang:"en"}),{status:400});
}));
test("quota and provider errors never fall back to another service or reveal credentials",envScope(async()=>{
 configure([chatId]);let calls=0;
 const req={model:chatId,task:"chat",input:{messages:[{role:"user",content:"hello"}]}};
 await assert.rejects(runCloudflareModel(req,async()=>{calls++;return{ok:false,status:429,json:async()=>({errors:[{message:"secret"}]})}}),{status:429,message:"Cloud provider daily quota or rate limit reached"});
 assert.equal(calls,1);
}));
