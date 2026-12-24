/** Openly licensed photo with the credit its licence asks for. */
export interface ArticleImage {
  url: string;
  alt: string;
  page_url: string;
  credit: string;
  license: string;
  license_url: string;
}
export interface ArticleSummary {
  slug: string;
  title: string;
  excerpt: string;
  category: string;
  tags: string[];
  author: string;
  published_at: string | null;
  updated_at: string;
  meta_title: string;
  meta_description: string;
  canonical_url: string;
  ai_assisted: boolean;
  medical: boolean;
  /** "automatic": published by the newsroom after its own checks, not approved by a person. */
  review?: "editor" | "automatic";
  image?: ArticleImage | null;
}
export interface ArticleDetail extends ArticleSummary {
  body: string;
  references: string[];
  related: ArticleSummary[];
}

/** Same text on the server and in the browser, whatever their time zones. */
export const articleDate = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      })
    : "";

/** "www.uvas.edu.pk" -> "uvas.edu.pk"; the address itself when it cannot be parsed. */
export function siteName(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
