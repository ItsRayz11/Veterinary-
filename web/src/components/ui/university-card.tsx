import Image from "next/image";
import type { UniversityBrief } from "@/lib/api";
import { IconChip } from "./icons";

/** Openly licensed logo or photo when one is stored, otherwise the academic-building icon. */
export function UniversityImageBox({
  uni,
  sizes = "(min-width: 1024px) 30vw, (min-width: 640px) 45vw, 90vw",
  priority = false,
}: {
  uni: Pick<UniversityBrief, "name" | "image">;
  sizes?: string;
  priority?: boolean;
}) {
  if (!uni.image) {
    return (
      <span className="tone-blue flex h-full w-full items-center justify-center bg-[var(--tone-bg)]">
        <IconChip category="universities" size="lg" />
      </span>
    );
  }
  return (
    <Image
      src={uni.image.url}
      alt={`${uni.name}, image`}
      fill
      sizes={sizes}
      priority={priority}
      className="object-contain p-2"
    />
  );
}
