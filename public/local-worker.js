import { createLocalEngine } from "./local-engine.js";
// Only the official, pinned Transformers.js release is imported on user opt-in.
const engine=createLocalEngine(()=>import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1"));
self.addEventListener("message",async event=>{
 const {type,model,messages}=event.data||{};
 try{
  if(type==="load"){
   const loaded=await engine.load(model,p=>self.postMessage({type:"progress",status:p.status,file:p.file,progress:p.progress}));
   self.postMessage({type:"ready",model:loaded.label});
  }else if(type==="generate"){
   self.postMessage({type:"reply",text:await engine.generate(messages)});
  }
 }catch(error){
  self.postMessage({type:"error",message:String(error?.message||"Local inference failed").slice(0,250)});
 }
});
