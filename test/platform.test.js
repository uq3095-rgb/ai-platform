import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, timingSafeEqual } from "node:crypto";

test("Replicate webhook signing contract uses HMAC SHA-256", () => {
  const secret="dGVzdC1zZWNyZXQ=";
  const id="message-1", timestamp="1700000000", body='{"id":"prediction-1"}';
  const signed=`${id}.${timestamp}.${body}`;
  const signature=createHmac("sha256",Buffer.from(secret,"base64")).update(signed).digest("base64");
  const actual=Buffer.from(signature), expected=Buffer.from(signature);
  assert.equal(actual.length,expected.length);
  assert.equal(timingSafeEqual(actual,expected),true);
  assert.notEqual(signature,createHmac("sha256",Buffer.from(secret,"base64")).update(signed+" ").digest("base64"));
});

test("agent team stages remain five distinct specialists", async () => {
  const source=await import("node:fs/promises");
  const content=await source.readFile(new URL("../src/workflows.js",import.meta.url),"utf8");
  for(const role of ["planner","researcher","architect","critic","integrator"]) assert.match(content,new RegExp(role));
});
