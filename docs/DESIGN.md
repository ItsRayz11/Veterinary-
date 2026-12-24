# Design system: "the formulary"

The web app looks like a well-made reference book, not a marketing site. Colour carries meaning
(review status, safety); photographs carry the richness; the chrome stays quiet.

## Direction

- **Product:** veterinary drug reference (generics, brands, manufacturers by country), dose
  calculators and study tools, for vets and students. Every clinical statement shows its source
  and review status.
- **Character:** exact, unhurried, field-ready.
- **World:** the dispensary and the printed formulary: label stock, ink, the brand teal.
- **Moments:** licensed species photographs (homepage strip) and the one-litre dilution jar, which
  runs the calculator's own code on round numbers (labelled an example; never a product or a dose).
- **Signature:** the review mark. Filled dot = clinically reviewed, hollow ring = not yet reviewed.
  `.review-mark` (with `data-reviewed="false"` for the ring); used in `StatusBadge`, the homepage
  legend and the footer. Do not use it as decoration.

## Tokens (`web/src/app/globals.css`)

| Role                                        | Light                       | Dark                        |
| ------------------------------------------- | --------------------------- | --------------------------- |
| Page `--bg`                                 | #f6f7f7                     | #0d1213                     |
| Card `--surface`                            | #ffffff                     | #131a1b                     |
| Raised / input `--surface-2`                | #eef1f1                     | #1b2425                     |
| Border `--border`                           | #dde3e3                     | #2a3537                     |
| Text `--text` / `--text-2` / `--text-muted` | #121a1c / #3e4b51 / #56646b | #e9eff0 / #b9c5c8 / #94a3a7 |
| Accent `--primary`                          | #0b6e6e                     | #4fb8b3                     |

`src/lib/contrast.test.ts` enforces 4.5:1 for every text pair in both themes. Add new pairs there.

- **Type:** IBM Plex Sans (interface, tabular figures), Newsreader (every `h1`, set globally),
  IBM Plex Mono (formulas, codes). Self-hosted in `web/src/app/fonts` (SIL OFL). Weights 400/500,
  600 only for the wordmark. Sentence case, no uppercase tracked labels.
- **Radius:** 6 (badges) / 10 (controls) / 14 (cards) / 18 (panels, sheets).
- **Depth:** hairline borders; one small neutral shadow on light, none on dark.
- **Icons:** lucide, 16-20px, stroke 1.5, neutral (`.icon-chip` is grey, never tinted).
- **Legacy class names** `.glass`, `.neo`, `.neo-inset`, `.prism-edge` still exist so older
  pages adopt the system; they now render flat. Prefer `.card` and the `Button` component (`ui/forms.tsx`).

## Layout

- Content width `max-w-6xl` (1152px), page padding 16 / 24px.
- Desktop: top nav from `lg`. Phones: four tabs plus **More** (bottom sheet, `mobile-more.tsx`),
  never more than five targets. The footer site map (`SITE_MAP` in `app-shell.tsx`) feeds both.
- Design the phone first. Species are a swiped strip (`.rail`, `species-rail.tsx`) up to `lg`, then a
  grid; the country map is for `md` and up.
- Show what exists. A count of zero is left out, and an empty section is not advertised: it is named
  once, quietly, as "in preparation". The menu still lists every section.
- Lists of equal items are rows (icon, title, one line, arrow), not identical tall cards
  (`LinkList` in `ui/visual.tsx`).
- Tables never scroll sideways on phones. `DataTable` with `columns` turns each row into a titled
  block with labelled values below `sm`; pass `rows` and a table over 12 rows gets "Show all". Empty
  cells are left out. Admin tables use the
  same component; a cell of buttons gets the `row-actions` class (full width, 44px targets).
- The admin panel has no site header. On phones and tablets a sticky bar names the open section and
  opens the list of all sections as a sheet; the sidebar starts at 64rem. Dialogs are bottom sheets
  on phones (`.dialog-sheet`) with one scroll area and their buttons pinned (`.dialog-actions`).
- Filters and sibling links are chips (`LinkChips`): one swiped line on phones with the current one
  first, wrapped from `sm`.
- Breadcrumbs are one back link to the parent page on phones and the full trail from `sm`.
- The footer's site map is for `md` and up; phones have the same links under **More**.
- Text boxes use 16px text below `lg`, because iOS zooms the page into anything smaller. Buttons,
  chips and rows are at least 44px tall; links inside a table block are at least 32px.

## Motion

One curve (`--ease-out: cubic-bezier(0.22, 1, 0.36, 1)`), durations 140 / 200 / 420ms. Hover is a
colour or border step; press is a 0.97-0.985 scale. No looping motion.

- **Entrance:** one per page at most (homepage hero `.rise` + `.rail-in`; photos never fade, they are the largest paint).
- **Scroll-linked (`.settle`, `.bar`, `.rail-photo`):** movement only, **never opacity**, so text is
  readable at every scroll position and in captures. CSS `animation-timeline` behind `@supports`;
  other browsers show the final state. Use it once or twice on a page, not on every section.
- **Direct:** the dilution jar (`dilution-demo.tsx`) follows the visitor's own slider.
- **Reduced motion:** scroll-linked motion is off; the hero entrance becomes a fade.
