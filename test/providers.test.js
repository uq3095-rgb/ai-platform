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
  await assert.rejects(chat({ messages: [] }), /messages must contain/);
  await assert.rejects(chat({ messages: [{ role: "user", content: "hello" }], temperature: 3 }), /temperature/);
  await assert.rejects(chat({ messages: [{ role: "user", content: "hello" }], max_tokens: 0 }), /max_tokens/);
  await assert.rejects(chat({ messages: [{ role: "tool", content: "hello" }] }), /supported role/);
});
