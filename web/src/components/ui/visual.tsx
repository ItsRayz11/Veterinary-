import { HelpTip } from "./help-tip";
import Link from "next/link";
import { ArrowRight, Landmark } from "lucide-react";
import type { ReactNode } from "react";
import { CalcArt } from "./calc-art";
import { CollapsibleRows } from "./collapsible-rows";
import { CountryMap } from "./country-map";
import { Flag, flagAccent } from "./flag";
import { CategoryIcon, IconChip, type CategoryName, type Tone } from "./icons";
import type { LucideIcon } from "lucide-react";

/** Page `h1` with a category icon chip, matching the detail-page headers. */
export function PageTitle({
  category,
  children,
  help,
  helpLabel = "About this page",
}: {
  category: CategoryName;
  children: ReactNode;
  /** Longer explanation, shown in a "(?)" popover instead of a paragraph under the title. */
  help?: ReactNode;
  helpLabel?: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <IconChip category={category} size="md" />
      <h1 className="text-[32px] sm:text-[40px]">{children}</h1>
      {help && <HelpTip label={helpLabel}>{help}</HelpTip>}
    </div>
  );
}

/** Chips shown on a phone before "Show all", and the count at which that starts to be worth it. */
const PHONE_CHIPS = 8;

/** Links or filters as chips: an equal two-column grid on phones, wrapped on wider screens. */
export function LinkChips({
  label,
  items,
}: {
  label: string;
  items: { href: string; label: string; icon?: ReactNode; current?: boolean }[];
}) {
  return (
    <nav aria-label={label}>
      <CollapsibleRows count={items.length} limit={PHONE_CHIPS + 2}>
        <ul className="chips">
          {items.map((i) => (
            <li key={i.href} className="min-w-0 max-w-full">
              <Link
                href={i.href}
                aria-current={i.current ? "page" : undefined}
                className={`neo flex h-full min-h-11 max-w-full items-center gap-2 rounded-[var(--radius-md)] px-3 py-1 text-sm leading-tight sm:inline-flex ${
                  i.current ? "border-primary font-medium text-primary" : ""
                }`}
              >
                {i.icon}
                <span className="min-w-0 break-words">{i.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </CollapsibleRows>
    </nav>
  );
}

const COLUMNS = {
  1: "",
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-2 lg:grid-cols-3",
} as const;

interface LinkRow {
  href: string;
  title: string;
  /** One short line; it wraps rather than being cut. */
  desc?: string;
  category?: CategoryName;
  /** Replaces the category icon, e.g. with a flag or a small photo. */
  lead?: ReactNode;
  end?: ReactNode;
}

/**
 * The site's list of links: two-line rows on one surface, one column on phones. `collapse` keeps a
 * long list to its first rows on phones, with a button for the rest.
 */
export function LinkList({
  items,
  columns = 1,
  collapse = false,
  className = "",
}: {
  items: LinkRow[];
  columns?: keyof typeof COLUMNS;
  collapse?: boolean;
  className?: string;
}) {
  const list = (
    <ul className={`card link-list grid overflow-hidden ${COLUMNS[columns]} ${className}`}>
      {items.map((i) => (
        // The line is a shadow so that the card's own edge clips it under the last row.
        <li key={i.href} className="min-w-0 shadow-[0_1px_0_0_var(--border)]">
          <Link
            href={i.href}
            className={`flex h-full items-center gap-3 px-3 py-2 transition-colors hover:bg-surface-2 focus-visible:-outline-offset-2 active:bg-surface-2 ${
              i.desc || i.lead || i.category ? "min-h-14" : "min-h-12"
            }`}
          >
            {i.lead ??
              (i.category && (
                <span className="icon-chip size-10 rounded-lg" aria-hidden="true">
                  <CategoryIcon category={i.category} size={18} />
                </span>
              ))}
            <span className="min-w-0 flex-1">
              <span className="block break-words text-[0.9375rem] font-medium leading-5">
                {i.title}
              </span>
              {i.desc && (
                <span className="tabular block break-words text-[0.8125rem] leading-[1.125rem] text-muted">
                  {i.desc}
                </span>
              )}
            </span>
            {i.end && <span className="tabular shrink-0 text-[0.8125rem] text-muted">{i.end}</span>}
            <ArrowRight size={16} aria-hidden="true" className="shrink-0 text-muted" />
          </Link>
        </li>
      ))}
    </ul>
  );
  return collapse ? <CollapsibleRows count={items.length}>{list}</CollapsibleRows> : list;
}

/** Compact row of links to tools or indexes that apply to the page. Only generic, always-valid links. */
export function RelatedResources({
  items,
}: {
  items: { href: string; label: string; category: CategoryName }[];
}) {
  return (
    <LinkChips
      label="Related resources"
      items={items.map(({ category, ...i }) => ({
        ...i,
        icon: <CategoryIcon category={category} size={16} className="text-muted" />,
      }))}
    />
  );
}

/** Section title with an optional category glyph and a trailing action link. */
export function SectionHeader({
  id,
  title,
  action,
}: {
  id: string;
  title: string;
  action?: { href: string; label: string };
}) {
  return (
    <div className="mb-2 flex items-center justify-between gap-3">
      <h2 id={id} className="text-lg font-medium">
        {title}
      </h2>
      {action && (
        <Link
          href={action.href}
          className="inline-flex min-h-11 shrink-0 items-center gap-1 text-sm text-primary underline-offset-4 hover:underline"
        >
          {action.label}
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}

/** Small label for a metadata fact (type, year, status). Neutral by default. */
export function MetadataBadge({
  children,
  tone,
  icon: Icon,
}: {
  children: ReactNode;
  tone?: Tone;
  icon?: LucideIcon;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-2 py-0.5 text-xs font-medium ${
        tone ? `tone-${tone} bg-[var(--tone-bg)] text-[var(--tone)]` : "bg-surface-2 text-muted"
      }`}
    >
      {Icon && <Icon size={12} aria-hidden="true" />}
      {children}
    </span>
  );
}

/** Calculators as rows with their own small drawing. */
export function CalculatorList({
  items,
  columns = 3,
}: {
  items: readonly { slug: string; title: string; short: string }[];
  columns?: keyof typeof COLUMNS;
}) {
  return (
    <LinkList
      columns={columns}
      items={items.map((c) => ({
        href: `/calculators/${c.slug}`,
        title: c.title,
        desc: c.short,
        lead: (
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-2">
            <CalcArt slug={c.slug} className="h-7 w-8" />
          </span>
        ),
      }))}
    />
  );
}

/**
 * Country header: flag, name, regulator and real catalogue figures. A count of zero is left out (the
 * page says below what is still in preparation), and the outline map is for wider screens.
 */
export function CountryHero({
  iso2,
  name,
  regulator,
  currency,
  productCount,
  universityCount,
}: {
  iso2: string;
  name: string;
  regulator?: string;
  currency?: string;
  productCount: number;
  universityCount?: number;
}) {
  const accent = flagAccent(iso2);
  return (
    <section className="glass relative overflow-hidden rounded-[var(--radius-xl)] p-4 sm:p-6">
      {accent && (
        <span
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-1"
          style={{ background: accent }}
        />
      )}
      <div className="grid items-center gap-6 md:grid-cols-[1fr_auto]">
        <div>
          <div className="flex items-center gap-4">
            <Flag iso2={iso2} name={name} className="h-12 w-[4.5rem]" />
            <div className="min-w-0">
              <h1 className="text-[32px] sm:text-[40px]">{name}</h1>
              {regulator && (
                <p className="mt-1 flex items-center gap-1.5 text-sm text-muted">
                  <Landmark size={14} aria-hidden="true" />
                  {regulator}
                </p>
              )}
            </div>
          </div>
          <dl className="mt-4 grid grid-cols-3 gap-3 empty:hidden sm:max-w-md">
            {productCount > 0 && (
              <div>
                <dt className="text-xs text-muted">Products</dt>
                <dd className="text-xl font-medium">{productCount.toLocaleString("en")}</dd>
              </div>
            )}
            {!!universityCount && (
              <div className="relative">
                <dt className="text-xs text-muted">Vet schools</dt>
                <dd className="text-xl font-medium">
                  <Link
                    href={`/universities?country=${iso2}`}
                    className="text-primary underline underline-offset-4 after:absolute after:inset-0 after:content-['']"
                  >
                    {universityCount}
                    <span className="sr-only"> veterinary schools, view list</span>
                  </Link>
                </dd>
              </div>
            )}
            {currency && (productCount > 0 || !!universityCount) && (
              <div>
                <dt className="text-xs text-muted">Prices in</dt>
                <dd className="text-xl font-medium">{currency}</dd>
              </div>
            )}
          </dl>
        </div>
        <figure className="hidden w-full max-w-[22rem] md:block">
          <CountryMap iso2={iso2} name={name} />
          <figcaption className="mt-1 text-center text-xs text-muted">
            Outline: Natural Earth, public domain.{" "}
            <Link href="/credits" className="underline">
              Credits
            </Link>
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
