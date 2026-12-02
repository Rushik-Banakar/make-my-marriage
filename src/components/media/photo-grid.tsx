"use client";

import { useRef, useState } from "react";
import type { AssetView } from "@/modules/media/schema";

export function PhotoGrid({ photos, access, onRemove }: {
  photos: AssetView[]; access: (id: string) => string; onRemove?: (photo: AssetView) => void;
}) {
  const [selected, setSelected] = useState<AssetView>();
  const viewer = useRef<HTMLDialogElement>(null);
  function open(photo: AssetView) {
    setSelected(photo);
    viewer.current?.showModal();
  }
  return <>
    {photos.length ? <div className="media-photo-grid">
      {photos.map(photo => <article key={photo.id} className="media-photo">
        <button type="button" aria-label={"Open " + photo.title} onClick={() => open(photo)}>
          {/* eslint-disable-next-line @next/next/no-img-element -- authenticated same-origin redirect to private storage */}
          <img src={access(photo.id) + "?thumb=1&image=1"} alt="" loading="lazy" referrerPolicy="no-referrer" />
          <span>{photo.title}</span>
        </button>
        {onRemove && <button type="button" className="account-button subtle" onClick={() => onRemove(photo)}>Remove photo</button>}
      </article>)}
    </div> : <p>No photos in this album yet.</p>}
    <dialog ref={viewer} aria-label="Full-size photo" className="media-lightbox" onClose={() => setSelected(undefined)}>
      <button type="button" className="account-button subtle" onClick={() => viewer.current?.close()} autoFocus>Close photo</button>
      {selected && <figure>
        {/* eslint-disable-next-line @next/next/no-img-element -- authenticated same-origin redirect to private storage */}
        <img src={access(selected.id) + "?image=1"} alt={selected.title} referrerPolicy="no-referrer" />
        <figcaption>{selected.title}</figcaption>
      </figure>}
    </dialog>
  </>;
}
