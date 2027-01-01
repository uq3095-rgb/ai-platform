import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

test("local browser chat requires explicit loading and handles a real pipeline reply",async()=>{
 const html=await readFile(new URL("../public/index.html",import.meta.url),"utf8");
 const ids=["localChatPanel","localModel","localStatus","localProgress","localLoad","localStop","localSend","localClear","localPrompt","localLog","localForm"];
 const elements=new Map();
 class Element{
   constructor(){this.handlers={};this.children=[];this.classList={add(){},remove(){}};this.value="";this.textContent="";this.disabled=false;}
   addEventListener(t,cb){this.handlers[t]=cb;}
   append(...c){this.children.push(...c);}
   replaceChildren(){this.children=[];}
   scrollIntoView(){}
   focus(){}
   click(){this.handlers.click?.({preventDefault(){}});}
   submit(){this.handlers.submit?.({preventDefault(){}});}
 }
 for(const id of ids){assert.ok(html.includes('id="'+id+'"'));elements.set(id,new Element());}
 const model=elements.get("localModel");model.value="small";
 let created=0, sent=[];
 class WorkerFixture{
  constructor(){created++;this.terminated=false;WorkerFixture.last=this;}
  postMessage(payload){sent.push(payload);}
  terminate(){this.terminated=true;}
 }
 const old={document:globalThis.document,window:globalThis.window,Worker:globalThis.Worker};
 globalThis.document={getElementById:id=>elements.get(id),createElement:()=>new Element()};
 globalThis.window={Worker:WorkerFixture,WebAssembly};
 globalThis.Worker=WorkerFixture;
 try{
  await import("../public/local-chat.js");
  assert.equal(created,0);assert.equal(elements.get("localSend").disabled,true);
  elements.get("localLoad").click();
  assert.equal(created,1);assert.deepEqual(sent[0],{type:"load",model:"small"});
  WorkerFixture.last.onmessage({data:{type:"ready",model:"fixture"}});assert.equal(elements.get("localSend").disabled,false);
  elements.get("localPrompt").value="hello";
  elements.get("localForm").submit();
  assert.equal(sent[1].type,"generate");assert.deepEqual(sent[1].messages,[{role:"user",content:"hello"}]);
  WorkerFixture.last.onmessage({data:{type:"reply",text:"generated fixture"}});
  assert.equal(elements.get("localLog").children.length,2);
  assert.equal(elements.get("localLog").children[1].children[1].textContent,"generated fixture");
  elements.get("localStop").click();
  assert.equal(WorkerFixture.last.terminated,true);assert.equal(elements.get("localSend").disabled,true);
 }finally{Object.assign(globalThis,old);}
});
