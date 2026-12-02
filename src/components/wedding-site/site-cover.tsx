"use client";

export function SiteCover({ url, description }: { url: string; description: string }) {
  // The browser requests the owner-approved image directly.
  // eslint-disable-next-line @next/next/no-img-element
  return <img key={url} src={url} alt={description} referrerPolicy="no-referrer"
    ref={image => {
      // A failed request can finish before React attaches the error handler.
      if (image?.complete && image.naturalWidth === 0) image.hidden = true;
    }}
    onError={event => { event.currentTarget.hidden = true; }} />;
}
