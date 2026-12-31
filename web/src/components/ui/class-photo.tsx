import Image from "next/image";
import credits from "@/lib/image-credits.json";
import { IconChip } from "./icons";

interface Credit {
  file: string;
  /** What the photograph shows; a class is an idea, so the picture is only an example of it. */
  alt: string;
  page: string;
  credit: string;
  license: string;
  license_url: string;
}

export const CLASS_PHOTOS = (credits as { classes: Record<string, Credit> }).classes;

/** Openly licensed photograph for a drug class (see /credits), or the class icon without one. */
export function ClassPhoto({
  slug,
  sizes,
  priority = false,
  decorative = false,
  className = "aspect-[16/9]",
}: {
  slug: string;
  sizes: string;
  priority?: boolean;
  /** The class name is written beside it (a card), so the picture adds nothing for a screen reader. */
  decorative?: boolean;
  className?: string;
}) {
  const c = CLASS_PHOTOS[slug];
  if (!c)
    return (
      <span
        className={`tone-blue flex items-center justify-center bg-[var(--tone-bg)] ${className}`}
      >
        <IconChip category="classes" size="lg" />
      </span>
    );
  return (
    <span className={`relative block overflow-hidden bg-surface-2 ${className}`}>
      <Image
        src={c.file}
        alt={decorative ? "" : c.alt}
        fill
        sizes={sizes}
        priority={priority}
        className="object-cover"
      />
    </span>
  );
}
