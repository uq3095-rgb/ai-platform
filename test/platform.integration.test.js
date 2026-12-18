import test, { after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

process.env.DATABASE_URL ||= "postgresql://postgres:postgres@127.0.0.1:5432/omnimind";
process.env.AUTH_SECRET ||= "ci-test-secret-with-more-than-thirty-two-characters";

const platform = await import("../src/platform.js");

test("protected middleware rejects missing bearer tokens", async () => {
  let nextCalled = false;
  let statusCode = 200;
  let payload;
  const response = { status(code) { statusCode = code; return this; }, json(body) { payload = body; return this; } };
  await platform.authenticate({headers:{}}, response, () => { nextCalled = true; });
  assert.equal(nextCalled, false);
  assert.equal(statusCode, 401);
  assert.equal(payload.error, "Authentication required");
});

test("PostgreSQL migration, account registration, login, sessions and usage metering", async () => {
  await platform.migrate();
  const email = `ci-${randomUUID()}@example.test`;
  const password = "Correct-Horse-Battery-42!";
  const created = await platform.register({email,password,name:"CI Test"});
  assert.equal(created.user.email,email);
  assert.ok(created.token);
  const loggedIn = await platform.login({email,password});
  assert.equal(loggedIn.user.id,created.user.id);
  const sessions = await platform.query("SELECT count(*)::int AS count FROM sessions WHERE user_id=$1",[created.user.id]);
  assert.equal(sessions.rows[0].count,2);
  await platform.recordUsage(created.user.id,{kind:"integration_test",provider:"test",model:"test-model"});
  const usage = await platform.usageSummary(created.user.id);
  assert.equal(usage.used,1);
  assert.equal(usage.plan,"free");
  await platform.query("DELETE FROM users WHERE id=$1",[created.user.id]);
});

after(async()=>{await platform.closeDb();});
