import test from "node:test";
import assert from "node:assert/strict";
import {createLocalEngine,normalizeLocalMessages,extractLocalReply,LOCAL_MODELS} from "../public/local-engine.js";
test("browser-only local engine does not load runtime before explicit opt-in",async()=>{
 let called=0;
 const engine=createLocalEngine(async()=>{called++;throw new Error("unexpected runtime load");});
 await assert.rejects(engine.generate([{role:"user",content:"hello"}]),/Load a local model/);
 await assert.rejects(engine.load("unknown"),/Unsupported local model/);
 assert.equal(called,0);
});
test("local engine uses pinned public model metadata and actual pipeline output",async()=>{
 let loads=0,opts,generatedFor;const runtime={env:{backends:{onnx:{wasm:{}}}},pipeline:async(task,id,options)=>{
  assert.equal(task,"text-generation");assert.equal(id,LOCAL_MODELS.small.id);opts=options;
  const pipeline=async(prompt,options)=>{generatedFor=prompt;assert.equal(options.return_full_text,false);return [{generated_text:"mock pipeline result"}]};
  pipeline.tokenizer={apply_chat_template:(messages,options)=>{assert.ok(options.add_generation_prompt);return messages.at(-1).content}};
  return pipeline;
 }};
 const engine=createLocalEngine(async()=>{loads++;return runtime});
 await engine.load("small");await engine.load("small");
 assert.equal(loads,1);assert.equal(opts.device,"wasm");assert.equal(opts.dtype,"q8");assert.equal(runtime.env.backends.onnx.wasm.numThreads,1);
 assert.equal(await engine.generate([{role:"user",content:"input prompt"}]),"mock pipeline result");assert.equal(generatedFor,"input prompt");
});
test("local engine bounds conversation and rejects invalid messages",()=>{
 assert.equal(normalizeLocalMessages([{role:"user",content:"a".repeat(4000)}])[0].content.length,1200);
 assert.throws(()=>normalizeLocalMessages([{role:"system",content:"bad"}]),/Invalid local conversation/);
 assert.throws(()=>normalizeLocalMessages([{role:"assistant",content:"bad"}]),/Enter a user message/);
 assert.equal(extractLocalReply([{generated_text:[{role:"user",content:"question"},{role:"assistant",content:"answer"}]}]),"answer");
 assert.throws(()=>extractLocalReply([{generated_text:""}]),/no text/);
});
