"use client";

export class GalleryRequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function galleryApi<T>(url: string, method = "GET", data?: unknown, key?: string): Promise<T> {
  const response = await fetch(url, { method, cache: "no-store", headers: {
    ...(data === undefined ? {} : { "Content-Type": "application/json" }),
    ...(key ? { "Idempotency-Key": key } : {}),
  }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new GalleryRequestError(response.status, payload?.error?.message ?? "Could not open private photos. Try again.");
  return payload.data as T;
}

export const mediaMessage = (error: unknown) => error instanceof Error ? error.message : "Something went wrong. Try again.";
