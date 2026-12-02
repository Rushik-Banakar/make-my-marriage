import { isIP } from "node:net";
import type { NextRequest } from "next/server";
import { ZodError } from "zod";
import { readAuthEnvironment } from "@/lib/auth/config";
import { getSession } from "@/lib/auth/server";
import { readJsonBody, RequestBodyError } from "@/lib/http/json-body";
import { apiError, apiSuccess } from "@/lib/http/responses";
import { withRequestLog } from "@/lib/http/request-log";
import { listAlbums, organizerPhoto, readAlbum, saveAlbum } from "@/modules/media/albums";
import { MediaError } from "@/modules/media/errors";
import { galleryLimit, guestAlbums, guestAssets, guestPhoto, requestGalleryCode, revokeGallerySession, verifyGalleryCode } from "@/modules/media/gallery";
import { completePhotoUpload, deletePhoto, issuePhotoUpload } from "@/modules/media/uploads";

type Params = { weddingId: string; albumId?: string; photoId?: string };
export type MediaParams = { params: Promise<Params> };
type Action = "albums" | "album" | "asset" | "intent" | "complete" | "delete";
type GuestAction = "challenge" | "verify" | "albums" | "assets" | "photo" | "logout";

function errorResponse(error: unknown) {
  if (error instanceof ZodError) return apiError(422, "VALIDATION_FAILED", error.issues[0].message);
  if (error instanceof MediaError || error instanceof RequestBodyError) return apiError(error.status, error.code, error.message);
  return apiError(503, "MEDIA_UNAVAILABLE", "Private photos are temporarily unavailable.");
}

function verifyOrigin(request: Request) {
  const config = readAuthEnvironment();
  if (!config || request.headers.get("origin") !== new URL(config.BETTER_AUTH_URL).origin)
    throw new MediaError(403, "INVALID_ORIGIN", "Open this form from the wedding website.");
}

function signedPhoto(url: string, query: URLSearchParams) {
  return query.get("image") === "1"
    ? new Response(null, { status: 307, headers: { Location: url, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } })
    : apiSuccess({ url });
}

export function memberMediaRequest(request: Request, context: MediaParams, action: Action) {
  return withRequestLog(request, "media." + action, async () => {
    try {
      const session = await getSession(request.headers);
      if (!session) return apiError(401, "AUTH_REQUIRED", "Sign in to open wedding albums.");
      const { weddingId, albumId = "", photoId = "" } = await context.params;
      const actor = session.user.id;
      if (request.method === "GET") {
        const query = new URL(request.url).searchParams;
        if (action === "albums") return apiSuccess(await listAlbums(weddingId, actor));
        if (action === "album") return apiSuccess(await readAlbum(weddingId, actor, albumId, query.get("after") ?? undefined));
        if (action === "asset") return signedPhoto(await organizerPhoto(weddingId, actor, photoId, query.get("thumb") === "1"), query);
      }
      verifyOrigin(request);
      if (action === "delete") return apiSuccess(await deletePhoto(weddingId, actor, photoId));
      const body = await readJsonBody(request);
      if (action === "intent") return apiSuccess(await issuePhotoUpload(weddingId, actor, body, request.headers.get("Idempotency-Key")), undefined, { status: 201 });
      if (action === "complete") return apiSuccess(await completePhotoUpload(weddingId, actor, body));
      return apiSuccess(await saveAlbum(weddingId, actor, body, action === "album" ? albumId : undefined),
        undefined, { status: action === "album" ? 200 : 201 });
    } catch (error) { return errorResponse(error); }
  });
}

function galleryCookie() {
  const secure = readAuthEnvironment()?.BETTER_AUTH_URL.startsWith("https:") === true;
  return { secure, name: secure ? "__Host-wedding-gallery" : "wedding-gallery" };
}

function setGalleryCookie(response: Response, token: string, maxAge: number) {
  const { secure, name } = galleryCookie();
  response.headers.set("Set-Cookie", `${name}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? "; Secure" : ""}`);
  return response;
}

export async function galleryRequest(request: NextRequest, action: GuestAction, id?: string) {
  let response: Response;
  try {
    const token = request.cookies.get(galleryCookie().name)?.value;
    const query = request.nextUrl.searchParams;
    if (request.method !== "GET") verifyOrigin(request);
    if (action === "challenge" || action === "verify") {
      const ip = process.env.VERCEL === "1" ? request.headers.get("x-vercel-forwarded-for")?.trim() : undefined;
      await galleryLimit(action, ip && isIP(ip) ? ip : "unknown", action === "challenge" ? 25 : 60, 15 * 60_000);
    }
    switch (action) {
      case "challenge":
        response = apiSuccess(await requestGalleryCode(await readJsonBody(request, 1024)), undefined, { status: 202 });
        break;
      case "verify": {
        const verified = await verifyGalleryCode(await readJsonBody(request, 512));
        response = setGalleryCookie(apiSuccess({ verified: true, expiresAt: verified.expiresAt.toISOString() }),
          verified.token, Math.max(0, Math.floor((+verified.expiresAt - Date.now()) / 1000)));
        break;
      }
      case "albums": response = apiSuccess(await guestAlbums(token)); break;
      case "assets": response = apiSuccess(await guestAssets(token, id!, query.get("after") ?? undefined)); break;
      case "photo": response = signedPhoto(await guestPhoto(token, id!, query.get("thumb") === "1"), query); break;
      case "logout":
        await revokeGallerySession(token);
        response = setGalleryCookie(apiSuccess({ revoked: true }), "", 0);
        break;
    }
  } catch (error) { response = errorResponse(error); }
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}
