"use client";

import { useState } from "react";
import { HelpTip } from "@/components/ui/help-tip";
import { ProductArt } from "@/components/ui/product-art";

/**
 * The pack pictures from the product's official label, shown from the regulator's own server (not
 * copied, not resized through the image optimiser). Falls back to the drawn placeholder.
 */
export function ProductPhotos({
  name,
  photos,
  credit,
  source,
  forms,
}: {
  name: string;
  photos: string[];
  credit: string;
  source: string;
  forms: string[];
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const [chosen, setChosen] = useState(photos[0]);
  const shown = photos.filter((p) => !failed.includes(p));
  if (!shown.length) return <ProductArt forms={forms} />;
  const main = shown.includes(chosen) ? chosen : shown[0];
  const fail = (url: string) => setFailed((f) => (f.includes(url) ? f : [...f, url]));
  // A picture can fail before the page is interactive, when onError is not listening yet.
  const check = (url: string) => (img: HTMLImageElement | null) => {
    if (img?.complete && img.naturalWidth === 0) fail(url);
  };
  return (
    <figure className="w-full shrink-0 space-y-2 sm:w-80">
      <a
        href={main}
        target="_blank"
        rel="noopener noreferrer nofollow"
        className="card flex h-60 items-center justify-center overflow-hidden bg-white p-3"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={main}
          src={main}
          alt={`${name} pack, from the official label`}
          referrerPolicy="no-referrer"
          className="max-h-full max-w-full object-contain"
          ref={check(main)}
          onError={() => fail(main)}
        />
      </a>
      {shown.length > 1 && (
        <div className="flex gap-2">
          {shown.map((p, i) => (
            <button
              key={p}
              type="button"
              aria-label={`Show picture ${i + 1} of ${shown.length}`}
              aria-pressed={p === main}
              onClick={() => setChosen(p)}
              className={`flex size-14 items-center justify-center overflow-hidden rounded-[var(--radius-md)] border bg-white p-1 ${
                p === main ? "border-primary" : "border-border"
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={p}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                className="max-h-full max-w-full object-contain"
                ref={check(p)}
                onError={() => fail(p)}
              />
            </button>
          ))}
        </div>
      )}
      <figcaption className="flex items-center gap-1 text-xs text-muted">
        Official label picture
        <HelpTip label="About this picture">
          Picture: {credit}. Pack design can differ by country and size.{" "}
          <a href={source} target="_blank" rel="noopener noreferrer nofollow" className="underline">
            Open the label
          </a>
        </HelpTip>
      </figcaption>
    </figure>
  );
}
