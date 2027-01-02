import test from "node:test";
import assert from "node:assert/strict";
import { chat, featuredModels, listModels, providerStatus } from "../src/providers.js";

test("provider status exposes boolean readiness only", () => {
  const status = providerStatus();
  for (const name of ["openrouter","openai","anthropic","google","compatible","replicate","fal","huggingface"]) {
    assert.equal(typeof status[name], "boolean");
  }
});

test("curated model registry is populated and filterable", async () => {
  assert.ok(featuredModels.length >= 5);
  const textModels = await listModels({ modality: "text" });
  assert.ok(textModels.length > 0);
  assert.ok(textModels.every(model => model.modalities.includes("text")));
});

test("chat rejects malformed input before making provider requests", async () => {
  await assert.rejects(chat({ provider:"unsupported-provider", messages:[{role:"user",content:"hello"}] }), {status:400});
  await assert.rejects(chat({ messages: [] }), /messages must contain/);
  await assert.rejects(chat({ messages: [{ role: "user", content: "hello" }], temperature: 3 }), /temperature/);
  await assert.rejects(chat({ messages: [{ role: "user", content: "hello" }], max_tokens: 0 }), /max_tokens/);
  await assert.rejects(chat({ messages: [{ role: "tool", content: "hello" }] }), /supported role/);
});

test("Hugging Face adapter calls the OpenAI-compatible router", async () => {
  const previousToken = process.env.HF_TOKEN;
  const previousFetch = globalThis.fetch;
  process.env.HF_TOKEN = "hf-test-token";
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url, options };
    return { ok:true, json:async()=>({choices:[{message:{content:"HF adapter works"}}],usage:{total_tokens:7}}) };
  };
  try {
    const result = await chat({
      provider:"huggingface",
      model:"deepseek-ai/DeepSeek-V4.1-Flash",
      messages:[{role:"user",content:"Reply with a short test phrase"}]
    });
    assert.equal(request.url,"https://router.huggingface.co/v1/chat/completions");
    assert.equal(request.options.headers.Authorization,"Bearer hf-test-token");
    assert.equal(JSON.parse(request.options.body).model,"deepseek-ai/DeepSeek-V4.1-Flash");
    assert.equal(result.text,"HF adapter works");
    assert.equal(result.provider,"huggingface");
  } finally {
    globalThis.fetch = previousFetch;
    if (previousToken === undefined) delete process.env.HF_TOKEN;
    else process.env.HF_TOKEN = previousToken;
  }
});
