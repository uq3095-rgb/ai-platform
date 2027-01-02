import test from "node:test";
import assert from "node:assert/strict";
import { getDifyInfo, runDifyChat, runDifyWorkflow } from "../src/dify.js";

function setEnv(values) {
  const previous = {};
  for (const [key, value] of Object.entries(values)) {
    previous[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  return () => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}

test("Dify chat uses a server-side key and an opaque end-user ID", async () => {
  const restore = setEnv({
    NODE_ENV: "test",
    DIFY_API_BASE_URL: "https://dify.example/v1",
    DIFY_CHAT_API_KEY: "chat-test-secret",
    DIFY_WORKFLOW_API_KEY: undefined
  });
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url, options };
    return {
      ok: true,
      json: async () => ({
        answer: "مرحبا",
        conversation_id: "conv-123",
        message_id: "msg-456",
        metadata: { usage: { total_tokens: 12 } }
      })
    };
  };
  try {
    const result = await runDifyChat({
      query: "اختبار",
      inputs: { language: "ar" },
      conversationId: "",
      userId: "user-uuid"
    });
    assert.equal(request.url, "https://dify.example/v1/chat-messages");
    assert.equal(request.options.headers.Authorization, "Bearer chat-test-secret");
    assert.deepEqual(JSON.parse(request.options.body), {
      inputs: { language: "ar" },
      query: "اختبار",
      response_mode: "blocking",
      conversation_id: "",
      user: "omnimind:user-uuid"
    });
    assert.equal(result.answer, "مرحبا");
    assert.equal(result.conversation_id, "conv-123");
    assert.equal(Object.hasOwn(result, "apiKey"), false);
  } finally {
    globalThis.fetch = originalFetch;
    restore();
  }
});

test("Dify workflow calls the published workflow endpoint with bounded JSON inputs", async () => {
  const restore = setEnv({
    NODE_ENV: "test",
    DIFY_API_BASE_URL: "https://dify.example",
    DIFY_WORKFLOW_API_KEY: "workflow-test-secret"
  });
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url, options };
    return {
      ok: true,
      json: async () => ({
        workflow_run_id: "run-1",
        task_id: "task-1",
        status: "succeeded",
        data: { outputs: { result: "done" } },
        elapsed_time: 1.25,
        total_tokens: 25
      })
    };
  };
  try {
    const result = await runDifyWorkflow({ inputs: { topic: "AI" }, userId: "user-2" });
    assert.equal(request.url, "https://dify.example/v1/workflows/run");
    assert.equal(request.options.headers.Authorization, "Bearer workflow-test-secret");
    assert.equal(JSON.parse(request.options.body).user, "omnimind:user-2");
    assert.equal(result.workflow_run_id, "run-1");
    assert.deepEqual(result.outputs, { result: "done" });
  } finally {
    globalThis.fetch = originalFetch;
    restore();
  }
});

test("Dify info returns only public application metadata", async () => {
  const restore = setEnv({
    NODE_ENV: "test",
    DIFY_API_BASE_URL: "https://dify.example/v1",
    DIFY_CHAT_API_KEY: "chat-test-secret"
  });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ name: "Assistant", description: "Demo", mode: "advanced-chat", tags: ["test"], api_key: "must-not-leak" })
  });
  try {
    const info = await getDifyInfo({ app: "chat" });
    assert.deepEqual(info, { name: "Assistant", description: "Demo", mode: "advanced-chat", tags: ["test"] });
    await assert.rejects(getDifyInfo({ app: "admin" }), /app must be chat or workflow/);
  } finally {
    globalThis.fetch = originalFetch;
    restore();
  }
});

test("Dify refuses insecure HTTP endpoints in production", async () => {
  const restore = setEnv({
    NODE_ENV: "production",
    DIFY_API_BASE_URL: "http://dify.internal/v1",
    DIFY_CHAT_API_KEY: "chat-test-secret"
  });
  try {
    await assert.rejects(getDifyInfo({ app: "chat" }), /must use HTTPS in production/);
  } finally {
    restore();
  }
});

test("Dify validates user input and requires the selected app key", async () => {
  const restore = setEnv({
    NODE_ENV: "test",
    DIFY_API_BASE_URL: "https://dify.example/v1",
    DIFY_CHAT_API_KEY: undefined
  });
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error("should not run"); };
  try {
    await assert.rejects(runDifyChat({ query: "x", userId: "user" }), /query must contain/);
    await assert.rejects(runDifyChat({ query: "valid query", inputs: [], userId: "user" }), /inputs must be a JSON object/);
    await assert.rejects(runDifyChat({ query: "valid query", userId: "user" }), /not configured/);
    assert.equal(called, false);
  } finally {
    globalThis.fetch = originalFetch;
    restore();
  }
});
