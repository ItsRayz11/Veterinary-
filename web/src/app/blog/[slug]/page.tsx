import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { ArticleBody } from "@/components/article-body";
import { ArticleFigure } from "@/components/article-image";
import { JsonLd } from "@/components/json-ld";
import { HelpTip } from "@/components/ui/help-tip";
import { Breadcrumbs } from "@/components/ui/primitives";
import { apiGet } from "@/lib/api";
import { articleDate, siteName, type ArticleDetail } from "@/lib/content";
import { SITE_URL } from "@/lib/site";

// Built on first visit, then cached and rebuilt at most hourly (on-demand ISR, docs/HOSTING.md).
export const revalidate = 3600;

export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: PageProps<"/blog/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const a = await apiGet<ArticleDetail>(`/articles/${slug}/`);
  return {
    title: a.meta_title,
    description: a.meta_description || undefined,
    alternates: { canonical: a.canonical_url || `/blog/${a.slug}` },
    openGraph: {
      type: "article",
      title: a.title,
      description: a.excerpt || undefined,
      // This object replaces the site-wide one, so the default picture has to be named here.
      images: a.image ? [{ url: a.image.url, alt: a.image.alt }] : ["/opengraph-image"],
    },
  };
}

export default async function ArticlePage({ params }: PageProps<"/blog/[slug]">) {
  const { slug } = await params;
  const a = await apiGet<ArticleDetail>(`/articles/${slug}/`);
  const automatic = a.review === "automatic";
  return (
    <article className="mx-auto max-w-3xl space-y-6">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Article",
          headline: a.title,
          author: { "@type": automatic ? "Organization" : "Person", name: a.author },
          datePublished: a.published_at,
          dateModified: a.updated_at,
          mainEntityOfPage: `${SITE_URL}/blog/${a.slug}`,
          ...(a.image ? { image: a.image.url } : {}),
          ...(a.references.length ? { citation: a.references } : {}),
        }}
      />
      <Breadcrumbs
        items={[
          { label: "Home", href: "/" },
          { label: "Articles", href: "/blog" },
          { label: a.title },
        ]}
      />
      <header className="space-y-3">
        <h1 className="break-words text-[28px] leading-tight sm:text-[40px]">{a.title}</h1>
        {a.excerpt && <p className="text-[17px] leading-relaxed text-text-2">{a.excerpt}</p>}
        <p className="text-sm text-muted">
          {[
            a.author,
            articleDate(a.published_at),
            a.category,
            a.ai_assisted && "Written with AI assistance",
          ]
            .filter(Boolean)
            .join(" · ")}{" "}
          {(a.medical || a.ai_assisted) && (
            <HelpTip label="How this article was checked">
              {a.medical &&
                "A veterinarian reviewer checked the clinical content. It does not replace clinical judgement or the product label. "}
              {a.ai_assisted &&
                (automatic
                  ? "Written with AI from the sources below and published after automatic fact checks. No person reviewed it, so confirm dates and requirements in the original."
                  : "Drafted with AI assistance and approved by an editor.")}
            </HelpTip>
          )}
        </p>
      </header>
      {a.image && <ArticleFigure image={a.image} />}
      <div className="max-w-[68ch] text-[17px]">
        <ArticleBody text={a.body} />
      </div>
      {a.references.length > 0 && (
        <section aria-labelledby="refs" className="border-t border-border pt-5">
          <h2 id="refs" className="text-lg font-medium">
            {automatic ? "Read the original" : "References"}
          </h2>
          <ul className="mt-2 divide-y divide-border">
            {a.references.map((r) => (
              <li key={r}>
                <a
                  href={r}
                  rel="noopener noreferrer nofollow"
                  target="_blank"
                  className="flex min-h-11 items-start gap-3 py-3 text-sm hover:text-primary"
                >
                  <ExternalLink size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
                  <span className="min-w-0">
                    <span className="font-medium text-primary">{siteName(r)}</span>
                    <span className="block break-all text-xs text-muted">{r}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      {a.related.length > 0 && (
        <section aria-labelledby="related" className="border-t border-border pt-5">
          <h2 id="related" className="text-lg font-medium">
            Related articles
          </h2>
          <ul className="mt-2 divide-y divide-border">
            {a.related.map((r) => (
              <li key={r.slug}>
                <Link href={`/blog/${r.slug}`} className="block py-3 hover:text-primary">
                  <span className="font-medium">{r.title}</span>
                  <span className="block text-sm text-muted">{articleDate(r.published_at)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
