import test from "node:test";
import assert from "node:assert/strict";
import { hubSpotStatus, searchHubSpotRecords } from "../src/hubspot.js";

test("HubSpot adapter is disabled without a server-side token", async () => {
  const previous = process.env.HUBSPOT_ACCESS_TOKEN;
  delete process.env.HUBSPOT_ACCESS_TOKEN;
  try {
    assert.equal(hubSpotStatus().configured, false);
    await assert.rejects(searchHubSpotRecords({ objectType: "contacts" }), { status: 503 });
  } finally {
    if (previous !== undefined) process.env.HUBSPOT_ACCESS_TOKEN = previous;
  }
});

test("HubSpot adapter restricts object types and query size before network access", async () => {
  const previous = process.env.HUBSPOT_ACCESS_TOKEN;
  process.env.HUBSPOT_ACCESS_TOKEN = "test-private-app-token";
  const previousFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error("fetch should not run"); };
  try {
    await assert.rejects(searchHubSpotRecords({ objectType: "users" }), { status: 400 });
    await assert.rejects(searchHubSpotRecords({ objectType: "contacts", query: "x".repeat(201) }), { status: 400 });
    await assert.rejects(searchHubSpotRecords({ objectType: "contacts", limit: 51 }), { status: 400 });
    assert.equal(called, false);
  } finally {
    globalThis.fetch = previousFetch;
    if (previous === undefined) delete process.env.HUBSPOT_ACCESS_TOKEN;
    else process.env.HUBSPOT_ACCESS_TOKEN = previous;
  }
});

test("HubSpot search sends the token server-side and returns a bounded, normalized result", async () => {
  const previous = {
    token: process.env.HUBSPOT_ACCESS_TOKEN,
    portal: process.env.HUBSPOT_PORTAL_ID
  };
  const previousFetch = globalThis.fetch;
  process.env.HUBSPOT_ACCESS_TOKEN = "test-private-app-token";
  process.env.HUBSPOT_PORTAL_ID = "123456";
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url, options };
    return {
      ok: true,
      json: async () => ({
        total: 1,
        results: [{
          id: "42",
          properties: {
            email: "person@example.test",
            firstname: "Ada",
            lastname: "Lovelace",
            ignored_secret: "must-not-be-returned"
          }
        }]
      })
    };
  };
  try {
    const result = await searchHubSpotRecords({ objectType: "contacts", query: "Ada", limit: 10 });
    assert.equal(request.url, "https://api.hubapi.com/crm/v3/objects/contacts/search");
    assert.equal(request.options.headers.Authorization, "Bearer test-private-app-token");
    assert.deepEqual(JSON.parse(request.options.body), {
      limit: 10,
      properties: ["email", "firstname", "lastname", "company", "lifecyclestage"],
      query: "Ada"
    });
    assert.equal(result.total, 1);
    assert.equal(result.results[0].properties.firstname, "Ada");
    assert.equal(Object.hasOwn(result.results[0].properties, "ignored_secret"), false);
    assert.equal(result.results[0].url, "https://app.hubspot.com/contacts/123456/record/0-1/42?utm_source=omnimind&utm_medium=crm_integration");
  } finally {
    globalThis.fetch = previousFetch;
    if (previous.token === undefined) delete process.env.HUBSPOT_ACCESS_TOKEN;
    else process.env.HUBSPOT_ACCESS_TOKEN = previous.token;
    if (previous.portal === undefined) delete process.env.HUBSPOT_PORTAL_ID;
    else process.env.HUBSPOT_PORTAL_ID = previous.portal;
  }
});

test("HubSpot API errors never reveal credentials or upstream response bodies", async () => {
  const previous = process.env.HUBSPOT_ACCESS_TOKEN;
  const previousFetch = globalThis.fetch;
  process.env.HUBSPOT_ACCESS_TOKEN = "must-not-leak";
  globalThis.fetch = async () => ({ ok: false, status: 401, text: async () => "must-not-leak" });
  try {
    await assert.rejects(searchHubSpotRecords({ objectType: "deals" }), error => {
      assert.equal(error.status, 503);
      assert.doesNotMatch(error.message, /must-not-leak/);
      return true;
    });
  } finally {
    globalThis.fetch = previousFetch;
    if (previous === undefined) delete process.env.HUBSPOT_ACCESS_TOKEN;
    else process.env.HUBSPOT_ACCESS_TOKEN = previous;
  }
});
