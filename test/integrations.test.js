import test from "node:test";
import assert from "node:assert/strict";
import { integrationStatus } from "../src/integrations.js";

test("integration registry reports readiness without exposing credentials", () => {
  const previous = process.env.HUBSPOT_ACCESS_TOKEN;
  delete process.env.HUBSPOT_ACCESS_TOKEN;
  try {
    const items = integrationStatus();
    const hubspot = items.find(item => item.id === "hubspot");
    assert.equal(hubspot.configured, false);
    assert.ok(hubspot.requiredEnvironment.includes("HUBSPOT_ACCESS_TOKEN"));
    assert.equal(Object.hasOwn(hubspot, "token"), false);
    assert.equal(items.some(item => item.id === "vercel"), false);
  } finally {
    if (previous !== undefined) process.env.HUBSPOT_ACCESS_TOKEN = previous;
  }
});

test("integration status validates Open WebUI public URL and reports Dify keys without exposing them", async () => {
  const previous = {
    NODE_ENV: process.env.NODE_ENV,
    OPEN_WEBUI_PUBLIC_URL: process.env.OPEN_WEBUI_PUBLIC_URL,
    DIFY_CHAT_API_KEY: process.env.DIFY_CHAT_API_KEY,
    DIFY_WORKFLOW_API_KEY: process.env.DIFY_WORKFLOW_API_KEY
  };
  process.env.NODE_ENV = "production";
  process.env.OPEN_WEBUI_PUBLIC_URL = "http://open-webui.example";
  process.env.DIFY_CHAT_API_KEY = "dify-chat-secret";
  delete process.env.DIFY_WORKFLOW_API_KEY;
  try {
    const items = integrationStatus();
    const dify = items.find(item => item.id === "dify");
    const webui = items.find(item => item.id === "open-webui");
    assert.equal(dify.chatConfigured, true);
    assert.equal(dify.workflowConfigured, false);
    assert.equal(Object.hasOwn(dify, "apiKey"), false);
    assert.equal(webui.configured, false);
    assert.equal(webui.publicUrl, null);
    process.env.OPEN_WEBUI_PUBLIC_URL = "https://chat.example.com";
    const configured = integrationStatus().find(item => item.id === "open-webui");
    assert.equal(configured.configured, true);
    assert.equal(configured.publicUrl, "https://chat.example.com");
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
