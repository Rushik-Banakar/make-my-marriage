import "server-only";
import { Readable } from "node:stream";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import sharp from "sharp";
import { MediaError } from "@/modules/media/errors";
import { uploadBytes } from "@/modules/media/schema";

export const uploadSeconds = 180;
export const photoSeconds = 60;
export const previewAllowance = 1024 * 1024;

export function mediaStorageConfig() {
  const { MEDIA_S3_ENDPOINT: endpoint, MEDIA_S3_REGION: region, MEDIA_S3_BUCKET: bucket,
    MEDIA_S3_KEY_ID: accessKeyId, MEDIA_S3_APPLICATION_KEY: secretAccessKey } = process.env;
  if (!endpoint || !region || !bucket || !accessKeyId || !secretAccessKey || !URL.canParse(endpoint)) return null;
  const url = new URL(endpoint);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash || url.pathname !== "/" ||
    (url.protocol !== "https:" && !(url.protocol === "http:" && local && process.env.VERCEL !== "1"))) return null;
  return { endpoint, region, bucket, accessKeyId, secretAccessKey };
}

let cached: { key: string; client: S3Client } | undefined;
function storage() {
  const config = mediaStorageConfig();
  if (!config) throw new MediaError(503, "STORAGE_UNAVAILABLE", "Private photo storage has not been configured.");
  const { bucket, ...settings } = config;
  const { accessKeyId, secretAccessKey, endpoint, region } = settings;
  const key = JSON.stringify(settings);
  if (cached?.key !== key) {
    cached?.client.destroy();
    cached = { key, client: new S3Client({ endpoint, region, credentials: { accessKeyId, secretAccessKey },
      forcePathStyle: true, maxAttempts: 2, requestChecksumCalculation: "WHEN_REQUIRED", responseChecksumValidation: "WHEN_REQUIRED" }) };
  }
  return { client: cached.client, Bucket: bucket };
}

export async function signPhotoUpload(Key: string, ContentType: string, ContentLength: number, expiresIn: number) {
  const { client, Bucket } = storage();
  return getSignedUrl(client, new PutObjectCommand({ Bucket, Key, ContentType, ContentLength }), {
    expiresIn, signableHeaders: new Set(["content-type", "content-length"]),
  });
}

export async function signPhotoRead(Key: string) {
  const { client, Bucket } = storage();
  return getSignedUrl(client, new GetObjectCommand({ Bucket, Key, ResponseCacheControl: "private, no-store",
    ResponseContentType: "image/jpeg" }), { expiresIn: photoSeconds });
}

export async function readStagedPhoto(Key: string, size: number, mime: string) {
  const { client, Bucket } = storage();
  const controller = AbortSignal.timeout(12000);
  const object = await client.send(new GetObjectCommand({ Bucket, Key }), { abortSignal: controller });
  if (!(object.Body instanceof Readable)) throw new Error("Photo content unavailable.");
  const bad = () => new MediaError(422, "INVALID_UPLOAD", "Uploaded size or file type does not match the selected photo.");
  if (object.ContentLength !== size || object.ContentType !== mime || size > uploadBytes) {
    object.Body.destroy();
    throw bad();
  }
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of object.Body) {
    length += chunk.length;
    if (length > size) throw bad();
    chunks.push(chunk);
  }
  if (length !== size) throw bad();
  return Buffer.concat(chunks);
}

export async function preparePhoto(input: Buffer, mime: string, reserved: number) {
  const invalid = () => new MediaError(422, "INVALID_IMAGE", "Choose a readable JPEG, PNG, or WebP photo within the upload limits.");
  try {
    const image = sharp(input, { limitInputPixels: 24_000_000, failOn: "warning" });
    const metadata = await image.metadata();
    if (metadata.format !== (mime === "image/jpeg" ? "jpeg" : mime.slice(6)) || (metadata.pages ?? 1) !== 1)
      throw invalid();
    const photo = await image.clone().rotate().resize({ width: 2200, height: 2200, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 80 }).toBuffer({ resolveWithObject: true });
    const thumbnail = await image.rotate().resize({ width: 420, height: 420, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 75 }).toBuffer();
    if (photo.data.length + thumbnail.length > reserved) throw invalid();
    return { original: photo.data, thumbnail, width: photo.info.width, height: photo.info.height };
  } catch { throw invalid(); }
}

export async function storePhoto(Key: string, Body: Buffer) {
  const { client, Bucket } = storage();
  await client.send(new PutObjectCommand({ Bucket, Key, Body, ContentType: "image/jpeg" }),
    { abortSignal: AbortSignal.timeout(12000) });
}

export async function removeObject(Key: string) {
  const { client, Bucket } = storage();
  await client.send(new DeleteObjectCommand({ Bucket, Key }), { abortSignal: AbortSignal.timeout(8000) });
}
