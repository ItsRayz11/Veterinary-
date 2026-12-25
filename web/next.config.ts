import type { NextConfig } from "next";
import { adsConfig } from "./src/lib/ads";
import { securityHeaders } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  // e2e/stack.ts runs isolated copies of the build (their own page cache) from another folder.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  images: {
    // Photos never change under the same address: keep each resized copy for 31 days, so repeat
    // visits and crawlers do not use up the free plan's image transformations.
    minimumCacheTTL: 2678400,
    // University photos and logos are openly licensed Wikimedia Commons files, served through
    // /_next/image so the CSP can keep `img-src 'self'`.
    remotePatterns: [
      { protocol: "https", hostname: "upload.wikimedia.org" },
      { protocol: "https", hostname: "thumb.wikimedia.org" },
      // Approved images copied to Cloudflare R2 (public custom domain / r2.dev host, no scheme).
      ...(process.env.NEXT_PUBLIC_R2_PUBLIC_HOST
        ? [{ protocol: "https" as const, hostname: process.env.NEXT_PUBLIC_R2_PUBLIC_HOST }]
        : []),
    ],
  },
  // There are no index pages for these sections (slug routes only). Temporary (307) redirects keep
  // the choice reversible; slug routes such as /drugs/<slug> are unaffected.
  async redirects() {
    return [
      { source: "/drugs", destination: "/classes", permanent: false },
      { source: "/products", destination: "/search", permanent: false },
      { source: "/account", destination: "/settings", permanent: false },
      { source: "/companies", destination: "/search", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders(process.env.NODE_ENV === "production", adsConfig().enabled),
      },
      // The worker must always be revalidated so updates reach users promptly.
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
  // The /api/v1/* bridge to the Django API lives in src/proxy.ts (it also forwards the real
  // client IP for throttling).
  //
  // Pages that take filters in the query string are cached without them; only addresses that carry
  // a filter are rewritten to a per-request copy. Reading searchParams in the main page would make
  // every visit (and every crawler hit) render on the server, which uses up the free hosting plan.
  // The query string passes through to the destination unchanged.
  async rewrites() {
    const q = (key: string) => [{ type: "query" as const, key }];
    return {
      beforeFiles: [
        { source: "/drugs/:slug", has: q("country"), destination: "/drugs/:slug/filtered" },
        { source: "/drugs/:slug", has: q("species"), destination: "/drugs/:slug/filtered" },
        { source: "/countries/:iso2", has: q("page"), destination: "/countries/:iso2/paged" },
        { source: "/universities", has: q("country"), destination: "/universities/by-country" },
        {
          source: "/calculators/dose-calculator",
          has: q("dose"),
          destination: "/calculators/dose-calculator/preset",
        },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
};

export default nextConfig;
