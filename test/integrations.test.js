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
