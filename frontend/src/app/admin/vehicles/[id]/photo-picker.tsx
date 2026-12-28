"use client";

import Image from "next/image";
import { Camera, ChevronLeft, ChevronRight, Star, Trash2 } from "lucide-react";
import { preparePhoto } from "@/lib/prepare-photo";
import { useEffect, useRef, useState } from "react";

export type Photo = { src: string } & ({ path: string } | { file: File });

export function PhotoPicker({ photos, change, busy, onBusy }: {
  photos: Photo[];
  change: (next: Photo[]) => void;
  busy: boolean;
  onBusy: (value: boolean) => void;
}) {
  const [error, setError] = useState("");
  const urls = useRef(new Set<string>());
  useEffect(() => {
    const current = urls.current;
    return () => current.forEach(url => URL.revokeObjectURL(url));
  }, []);

  async function add(files: File[]) {
    if (busy || !files.length) return;
    setError("");
    if (files.length + photos.length > 4) {
      setError("Choose up to four photos in total. Remove an existing photo to make room.");
      return;
    }
    onBusy(true);
    try {
      const prepared: File[] = [];
      for (const file of files) prepared.push(await preparePhoto(file));
      const added = prepared.map(file => {
        const src = URL.createObjectURL(file);
        urls.current.add(src);
        return { src, file };
      });
      change([...photos, ...added]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Couldn’t prepare that photo. Choose another image.");
    } finally {
      onBusy(false);
    }
  }

  function move(from: number, to: number) {
    const next = [...photos];
    next.splice(to, 0, ...next.splice(from, 1));
    change(next);
  }

  function remove(index: number) {
    const { src } = photos[index];
    if (urls.current.delete(src)) URL.revokeObjectURL(src);
    change(photos.filter((_, i) => i !== index));
    setError("");
  }

  return (
    <fieldset disabled={busy} className="min-w-0">
      <legend className="text-xl font-extrabold tracking-tight">Photos</legend>
      <p className="mt-1 mb-4 text-sm text-[#60708a]">The first photo is the cover. Use up to four JPG, PNG or WebP files, each up to 15 MB.</p>
      <div className="grid grid-cols-1 gap-3 min-[390px]:grid-cols-2">
        {photos.map((photo, index) => (
          <div key={photo.src} className="min-w-0 overflow-hidden rounded-xl border border-[#e4eaf2]">
            <div className="relative aspect-[16/9] bg-[#f5f7fc]">
              <Image alt={`Car photo ${index + 1}`} src={photo.src} unoptimized fill className="object-contain" />
              {index === 0 && <span className="absolute top-2 left-2 rounded-full bg-[#202d46] px-2.5 py-1 text-xs font-bold text-white">Cover</span>}
            </div>
            <div className="flex items-center justify-around border-t border-[#e4eaf2]">
              {index > 0 && <button type="button" aria-label={`Make photo ${index + 1} cover`} title="Make cover" className="grid size-10 place-items-center hover:bg-[#dfe7ff]" onClick={() => move(index, 0)}>
                <Star size={17} />
              </button>}
              {index > 0 && <button type="button" aria-label={`Move photo ${index + 1} left`} title="Move left" className="grid size-10 place-items-center hover:bg-[#f5f7fc]" onClick={() => move(index, index - 1)}>
                <ChevronLeft size={18} />
              </button>}
              {index < photos.length - 1 && <button type="button" aria-label={`Move photo ${index + 1} right`} title="Move right" className="grid size-10 place-items-center hover:bg-[#f5f7fc]" onClick={() => move(index, index + 1)}>
                <ChevronRight size={18} />
              </button>}
              <button type="button" aria-label={`Remove photo ${index + 1}`} title="Remove photo" className="grid size-10 place-items-center text-red-800 hover:bg-red-50" onClick={() => remove(index)}>
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        ))}
        {photos.length < 4 && <label className="relative flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#a2b1cc] bg-[#f5f7fc] text-sm font-bold hover:bg-[#dfe7ff] focus-within:outline-2 focus-within:outline-[#465fe9]">
          <Camera size={23} />
          <span role="status">{busy ? "Preparing photos…" : "Add photos"}</span>
          <input className="absolute inset-0 h-full w-full cursor-pointer opacity-0" type="file" aria-label="Add photos" multiple
            accept="image/jpeg,image/png,image/webp" onChange={event => {
              const files = Array.from(event.currentTarget.files ?? []);
              event.currentTarget.value = "";
              void add(files);
            }} />
        </label>}
      </div>
      {error && <p role="alert" className="field-error">{error}</p>}
    </fieldset>
  );
}
