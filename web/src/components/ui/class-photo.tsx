import Image from "next/image";
import Link from "next/link";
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

export function ClassCard({ slug, name, count }: { slug: string; name: string; count: number }) {
  return (
    <Link href={`/classes/${slug}`} className="card card-link group block h-full overflow-hidden">
      <ClassPhoto slug={slug} sizes="(min-width: 1024px) 22vw, 50vw" decorative />
      <span className="block p-3">
        <span className="block font-medium [overflow-wrap:anywhere]">{name}</span>
        <span className="tabular block text-sm text-muted">
          {count} {count === 1 ? "medicine" : "medicines"}
        </span>
      </span>
    </Link>
  );
}
