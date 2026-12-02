export class MediaError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

export const mediaMissing = () => new MediaError(404, "MEDIA_UNAVAILABLE", "Album or photo unavailable.");
