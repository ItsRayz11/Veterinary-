import Image from "next/image";
import type { UniversityBrief } from "@/lib/api";
import { CategoryIcon } from "./icons";
import { LinkList } from "./visual";

/** Schools as compact rows. The section heading names the country, so a row does not repeat it. */
export function UniversityList({ items }: { items: UniversityBrief[] }) {
  return (
    <LinkList
      columns={3}
      items={items.map((u) => ({
        href: `/universities/${u.slug}`,
        title: u.name,
        desc: u.city || undefined,
        lead: (
          <span className="relative flex h-11 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface-2">
            {u.image ? (
              <Image src={u.image.url} alt="" fill sizes="56px" className="object-contain" />
            ) : (
              <CategoryIcon category="universities" size={20} className="text-text-2" />
            )}
          </span>
        ),
      }))}
    />
  );
}
