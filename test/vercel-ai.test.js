import test from "node:test";
import assert from "node:assert/strict";
import {runVercelFree,vercelFreeReady} from "../src/vercel-ai.js";
const model="nvidia/nemotron-3.5-lightning-free",req={model,messages:[{role:"user",content:"مرحبا"}],temperature:0.3,max_tokens:256};
const envScope=fn=>async()=>{const names=["AI_GATEWAY_API_KEY","VERCEL_AI_FREE_VERIFIED"];const before=names.map(k=>process.env[k]);try{for(const k of names)delete process.env[k];await fn();}finally{names.forEach((k,i)=>before[i]===undefined?delete process.env[k]:process.env[k]=before[i]);}};
const config=()=>Object.assign(process.env,{AI_GATEWAY_API_KEY:"fake-test-only",VERCEL_AI_FREE_VERIFIED:"1"});
const details=(pricing={})=>({data:{id:model,endpoints:[{provider_name:"nvidia",pricing:{prompt:"0",completion:"0",internal_reasoning:"0",input_cache_read:"0",web_search:"0",image:"0",image_output:"0",...pricing}}]}});
test("Vercel requires explicit free verification and refuses unknown models",envScope(async()=>{
 process.env.AI_GATEWAY_API_KEY="fake-test-only";
 assert.equal(vercelFreeReady(),false);
 await assert.rejects(runVercelFree(req,()=>assert.fail()),{status:503});
 await assert.rejects(runVercelFree({...req,model:"some/paid-model"},()=>assert.fail()),{status:400});
}));
test("Vercel validates current prices before transmitting prompt and pins provider",envScope(async()=>{
 config();const seen=[];
 const result=await runVercelFree(req,async(url,options)=>{
  seen.push({url,options});
  if(seen.length===1)return {ok:true,json:async()=>details()};
  return {ok:true,json:async()=>({choices:[{message:{content:"مرحباً"}}]})};
 });
 assert.equal(result.text,"مرحباً");
 assert.equal(seen.length,2);
 assert.equal(seen[0].options.headers,undefined);
 assert.equal(seen[1].options.headers.Authorization,"Bearer fake-test-only");
 assert.deepEqual(JSON.parse(seen[1].options.body).providerOptions.gateway.only,["nvidia"]);
}));
test("Vercel blocks nonzero prices without transmitting chat",envScope(async()=>{
 config();let count=0;
 await assert.rejects(runVercelFree(req,async()=>{count++;return{ok:true,json:async()=>details({completion:"0.01"})}}),{status:403});
 assert.equal(count,1);
}));
