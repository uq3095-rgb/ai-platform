// These models are explicit public ONNX releases that can run in a browser.
// Loading is opt-in; inference does not send the conversation to our API.
export const LOCAL_MODELS = Object.freeze({
  small: Object.freeze({id:"HuggingFaceTB/SmolLM2-135M-Instruct",label:"SmolLM2 135M",sizeMB:137,dtype:"q8",language:"English"}),
  multilingual: Object.freeze({id:"onnx-community/Qwen2.5-0.5B-Instruct",label:"Qwen2.5 0.5B",sizeMB:512,dtype:"q8",language:"Multilingual"})
});

export function extractLocalReply(result) {
  let entry = result?.[0];
  if (Array.isArray(entry)) entry=entry[0];
  const value=entry?.generated_text;
  const text=typeof value==="string"?value:
    Array.isArray(value)&&value.at(-1)?.role==="assistant"?value.at(-1).content:"";
  if(typeof text!=="string"||!text.trim())throw new Error("The local model returned no text");
  return text.trim();
}
export function normalizeLocalMessages(input) {
  if(!Array.isArray(input)||!input.length)throw new Error("Enter a prompt");
  const messages=[];
  let remaining=4000;
  for(const message of input.slice(-8).reverse()){
    if(!["user","assistant"].includes(message?.role)||typeof message.content!=="string")throw new Error("Invalid local conversation");
    const content=message.content.trim().slice(0,Math.min(1200,remaining));
    if(content)messages.unshift({role:message.role,content});
    remaining-=content.length;
    if(remaining<=0)break;
  }
  // A truncated context must start with the user and end with their latest turn.
  while(messages.length&&messages[0].role!=="user")messages.shift();
  if(messages.at(-1)?.role!=="user")throw new Error("Enter a user message");
  return messages;
}
export function createLocalEngine(loadRuntime) {
  let pipeline=null;
  let key=null;
  let busy=false;
  return {
    async load(modelKey,onProgress=()=>{}){
      if(busy)throw new Error("Model is busy");
      const model=Object.hasOwn(LOCAL_MODELS,modelKey)?LOCAL_MODELS[modelKey]:null;
      if(!model)throw new Error("Unsupported local model");
      if(pipeline&&key===modelKey)return model;
      busy=true;
      try {
        if(pipeline?.dispose)await pipeline.dispose();
        pipeline=null;key=null;
        const runtime=await loadRuntime();
        runtime.env.allowLocalModels=false;
        runtime.env.useBrowserCache=true;
        if(runtime.env.backends?.onnx?.wasm)runtime.env.backends.onnx.wasm.numThreads=1;
        pipeline=await runtime.pipeline("text-generation",model.id,{
          device:"wasm",dtype:model.dtype,progress_callback:onProgress
        });
        key=modelKey;
        return model;
      } finally {busy=false;}
    },
    async generate(messages){
      if(!pipeline||busy)throw new Error("Load a local model before sending a message");
      const context=normalizeLocalMessages(messages);
      busy=true;
      try {
        const prompt=pipeline.tokenizer.apply_chat_template(context,{tokenize:false,add_generation_prompt:true});
        const result=await pipeline(prompt,{max_new_tokens:128,return_full_text:false,do_sample:false});
        return extractLocalReply(result);
      } finally {busy=false;}
    }
  };
}
