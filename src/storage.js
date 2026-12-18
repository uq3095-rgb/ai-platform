import { randomUUID } from "node:crypto";
import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const env = process.env;
const bucket = env.MEDIA_STORAGE_BUCKET || "";
const configured = Boolean(bucket && env.MEDIA_STORAGE_ACCESS_KEY_ID && env.MEDIA_STORAGE_SECRET_ACCESS_KEY);
const client = configured ? new S3Client({
  region: env.MEDIA_STORAGE_REGION || "auto",
  endpoint: env.MEDIA_STORAGE_ENDPOINT || undefined,
  forcePathStyle: env.MEDIA_STORAGE_FORCE_PATH_STYLE === "1",
  credentials: {
    accessKeyId: env.MEDIA_STORAGE_ACCESS_KEY_ID,
    secretAccessKey: env.MEDIA_STORAGE_SECRET_ACCESS_KEY
  }
}) : null;

const maxBytes = Math.max(1, Number(env.MEDIA_MAX_FILE_MB || 25)) * 1024 * 1024;
const allowedTypes = /^(image\/(png|jpeg|webp|gif|avif)|audio\/(mpeg|mp4|wav|ogg|webm|aac|flac)|video\/(mp4|webm|quicktime))$/i;

function allowedSource(value) {
  let url;
  try { url = new URL(value); } catch { return false; }
  if (url.protocol !== "https:") return false;
  const hosts = (env.MEDIA_SOURCE_HOSTS || "replicate.delivery")
    .split(",").map(x => x.trim().toLowerCase()).filter(Boolean);
  const host = url.hostname.toLowerCase();
  return hosts.some(domain => host === domain || host.endsWith(`.${domain}`));
}

async function readLimited(response) {
  const declared = Number(response.headers.get("content-length") || 0);
  if (declared > maxBytes) throw new Error("Generated media exceeds the configured storage size limit");
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Media provider returned an empty response");
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error("Generated media exceeds the configured storage size limit");
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, total);
}

function extension(type) {
  const value = type.split(";")[0].trim().toLowerCase();
  return ({
    "image/jpeg":"jpg", "image/png":"png", "image/webp":"webp", "image/gif":"gif", "image/avif":"avif",
    "audio/mpeg":"mp3", "audio/mp4":"m4a", "audio/wav":"wav", "audio/ogg":"ogg", "audio/webm":"weba", "audio/aac":"aac", "audio/flac":"flac",
    "video/mp4":"mp4", "video/webm":"webm", "video/quicktime":"mov"
  })[value] || "bin";
}

export function mediaStorageReady() { return Boolean(client); }

export async function persistMediaOutput(output, { userId, externalId }) {
  if (!client || output == null) return output;
  if (typeof output === "string") {
    if (!allowedSource(output)) return output;
    const response = await fetch(output, { redirect: "error", signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(`Media download failed with HTTP ${response.status}`);
    const type = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!allowedTypes.test(type)) throw new Error(`Unsupported generated media type: ${type || "unknown"}`);
    const body = await readLimited(response);
    const key = `generated/${userId || "anonymous"}/${externalId}/${randomUUID()}.${extension(type)}`;
    await client.send(new PutObjectCommand({
      Bucket: bucket, Key: key, Body: body, ContentType: type,
      ContentLength: body.length,
      Metadata: { "external-job-id": String(externalId || "").slice(0, 200) }
    }));
    return { __omnimind_storage_key: key, contentType: type, size: body.length };
  }
  if (Array.isArray(output)) {
    return Promise.all(output.map(item => persistMediaOutput(item, { userId, externalId })));
  }
  if (typeof output === "object") {
    const entries = await Promise.all(Object.entries(output).map(async ([key, value]) => [
      key, await persistMediaOutput(value, { userId, externalId })
    ]));
    return Object.fromEntries(entries);
  }
  return output;
}

export async function resolveMediaOutput(output) {
  if (!client || output == null) return output;
  if (Array.isArray(output)) return Promise.all(output.map(resolveMediaOutput));
  if (typeof output === "object") {
    if (typeof output.__omnimind_storage_key === "string") {
      const url = await getSignedUrl(client, new GetObjectCommand({
        Bucket: bucket, Key: output.__omnimind_storage_key
      }), { expiresIn: Math.min(3600, Math.max(60, Number(env.MEDIA_SIGNED_URL_TTL_SECONDS || 900))) });
      return { url, contentType: output.contentType, size: output.size, persisted: true };
    }
    const entries = await Promise.all(Object.entries(output).map(async ([key, value]) => [key, await resolveMediaOutput(value)]));
    return Object.fromEntries(entries);
  }
  return output;
}

export { allowedSource as isAllowedMediaSource };
