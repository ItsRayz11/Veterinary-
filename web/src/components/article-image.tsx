import Image from "next/image";
import type { ArticleImage } from "@/lib/content";

/** Openly licensed photo for an article card (credit is on the article page). */
export function ArticleThumb({
  image,
  sizes,
  priority = false,
  className = "",
}: {
  image: ArticleImage;
  sizes: string;
  priority?: boolean;
  className?: string;
}) {
  return (
    <span className={`relative block overflow-hidden bg-surface-2 ${className}`}>
      <Image
        src={image.url}
        alt=""
        fill
        sizes={sizes}
        priority={priority}
        className="object-cover"
      />
    </span>
  );
}

/** Photo at the top of an article with the credit its licence requires. */
export function ArticleFigure({ image }: { image: ArticleImage }) {
  const link = "underline underline-offset-2 hover:text-primary";
  return (
    <figure className="-mx-4 sm:mx-0">
      <span className="relative block aspect-[3/2] overflow-hidden bg-surface-2 sm:aspect-[16/9] sm:rounded-[var(--radius-lg)]">
        <Image
          src={image.url}
          alt={image.alt}
          fill
          priority
          sizes="(min-width: 768px) 768px, 100vw"
          className="object-cover"
        />
      </span>
      <figcaption className="mt-2 break-words px-4 text-xs text-muted sm:px-0">
        Illustration photo:{" "}
        <a href={image.page_url} target="_blank" rel="noopener noreferrer" className={link}>
          {image.credit || "Wikimedia Commons"}
        </a>
        {image.license && ", "}
        {image.license_url ? (
          <a href={image.license_url} target="_blank" rel="noopener noreferrer" className={link}>
            {image.license}
          </a>
        ) : (
          image.license
        )}
      </figcaption>
    </figure>
  );
}
