import sharp from "sharp";
import { afterEach, expect, it, vi } from "vitest";
import { preparePhoto, signPhotoRead, signPhotoUpload } from "@/modules/media/storage";

vi.mock("server-only", () => ({}));
afterEach(() => vi.unstubAllEnvs());

it("signs the exact size and MIME type for short-lived private staging", async () => {
  vi.stubEnv("MEDIA_S3_ENDPOINT", "https://s3.example.test");
  vi.stubEnv("MEDIA_S3_REGION", "us-east-1");
  vi.stubEnv("MEDIA_S3_BUCKET", "test-private");
  vi.stubEnv("MEDIA_S3_KEY_ID", "test-key");
  vi.stubEnv("MEDIA_S3_APPLICATION_KEY", "test-secret");
  const upload = new URL(await signPhotoUpload("staging/example", "image/jpeg", 512, 60));
  expect(upload.pathname).toBe("/test-private/staging/example");
  expect(upload.searchParams.get("X-Amz-SignedHeaders")?.split(";")).toEqual(["content-length", "content-type", "host"]);
  expect(upload.searchParams.get("X-Amz-Expires")).toBe("60");
  const photo = new URL(await signPhotoRead("weddings/example/photo.jpg"));
  expect(photo.searchParams.get("response-cache-control")).toBe("private, no-store");
  expect(photo.searchParams.get("X-Amz-Expires")).toBe("60");
});

it("normalizes images, strips metadata, bounds preview size and rejects mislabeled data", async () => {
  const image = await sharp({ create: { width: 840, height: 420, channels: 3, background: "orange" } })
    .withMetadata().jpeg().toBuffer();
  const result = await preparePhoto(image, "image/jpeg", 1_000_000);
  expect(result).toMatchObject({ width: 840, height: 420 });
  expect((await sharp(result.original).metadata()).exif).toBeUndefined();
  expect(await sharp(result.thumbnail).metadata()).toMatchObject({ width: 420, height: 210, format: "jpeg" });
  await expect(preparePhoto(image, "image/png", 1_000_000)).rejects.toMatchObject({ code: "INVALID_IMAGE" });
  await expect(preparePhoto(image, "image/jpeg", 1)).rejects.toMatchObject({ code: "INVALID_IMAGE" });
});
