import test from "node:test";
import assert from "node:assert/strict";
import { featuredModels, providerStatus } from "../src/providers.js";

test("featured model registry includes major model families", () => {
  const ids = featuredModels.map(m => m.id);
  assert(ids.some(id => id.includes("openai/")));
  assert(ids.some(id => id.includes("anthropic/")));
  assert(ids.some(id => id.includes("google/")));
  assert(ids.some(id => id.includes("meta-llama/")));
});

test("provider status never returns secret values", () => {
  const status = providerStatus();
  for (const value of Object.values(status)) assert.equal(typeof value, "boolean");
});
