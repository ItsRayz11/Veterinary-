import type { Metadata } from "next";
import Link from "next/link";
import { apiGet } from "@/lib/api";
import type { ArticleSummary } from "@/lib/content";
import { ArticleList } from "@/components/article-list";
import { Breadcrumbs, EmptyState, PageHeader } from "@/components/ui/primitives";

// Cached and rebuilt at most hourly: crawlers and visitors are served the saved page, so
// they never wake the API or use function CPU (docs/HOSTING.md).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Articles",
  description: "Articles on veterinary medicines, study and practice from the VetSphere community.",
  alternates: { canonical: "/blog" },
};

export default async function BlogIndex() {
  const { results } = await apiGet<{ results: ArticleSummary[] }>("/articles/");
  return (
    <div className="space-y-6">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Articles" }]} />
      <PageHeader
        title="Articles"
        lead="News, events and admissions for vets, students and livestock professionals, with a link to every source."
      />
      {results.length === 0 ? (
        <EmptyState title="No articles published yet.">
          <Link href="/blog/submit" className="underline">
            Submit the first one
          </Link>
          . An editor reviews every submission.
        </EmptyState>
      ) : (
        <ArticleList articles={results} />
      )}
      <p className="border-t border-border pt-4 text-sm text-text-2">
        Have something to share?{" "}
        <Link href="/blog/submit" className="text-primary underline">
          Write an article
        </Link>
      </p>
    </div>
  );
}
