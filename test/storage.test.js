import test from "node:test";
import assert from "node:assert/strict";
import { isAllowedMediaSource, mediaStorageReady } from "../src/storage.js";

test("media source allowlist accepts HTTPS Replicate delivery hosts", () => {
  assert.equal(isAllowedMediaSource("https://replicate.delivery/file.webp"), true);
  assert.equal(isAllowedMediaSource("https://cdn.replicate.delivery/file.mp4"), true);
});

test("media source allowlist rejects untrusted schemes and hosts", () => {
  assert.equal(isAllowedMediaSource("http://replicate.delivery/file.webp"), false);
  assert.equal(isAllowedMediaSource("https://example.com/file.webp"), false);
  assert.equal(isAllowedMediaSource("https://replicate.delivery.example.com/file.webp"), false);
  assert.equal(isAllowedMediaSource("not-a-url"), false);
});

test("media storage reports disabled unless bucket credentials are configured", () => {
  if (!process.env.MEDIA_STORAGE_BUCKET || !process.env.MEDIA_STORAGE_ACCESS_KEY_ID || !process.env.MEDIA_STORAGE_SECRET_ACCESS_KEY) {
    assert.equal(mediaStorageReady(), false);
  }
});
