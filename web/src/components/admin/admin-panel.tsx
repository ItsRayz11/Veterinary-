"use client";

import {
  ChevronRight,
  ExternalLink,
  LayoutDashboard,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SessionSkeleton } from "@/components/session-skeleton";
import { Alert } from "@/components/ui/primitives";
import { apiFetch, apiSend } from "@/lib/client-api";
import { STAFF_ROLES, notifyAuthChanged, useUser } from "@/lib/use-user";
import { AiTab } from "./ai-tab";
import { CatalogsTab } from "./catalogs-tab";
import { ContentTab } from "./content-tab";
import { CoverageTab, MissesTab } from "./coverage-tab";
import { MarketTab } from "./market-tab";
import { SchedulesTab } from "./schedules-tab";
import { AutomationTab } from "./automation-tab";
import { ErrorsTab } from "./errors-tab";
import { NewsroomTab } from "./newsroom-tab";
import { NotificationsTab } from "./notifications-tab";
import { ImportsTab } from "./imports-tab";
import { ListingsTab } from "./listings-tab";
import { NAV, canSee, parseSection, type SectionKey } from "./nav";
import { Overview } from "./overview";
import { SECTION_HELP } from "./section-help";
import { HelpTip } from "@/components/ui/help-tip";
import { PipelineTab } from "./pipeline-tab";
import { SourcesTab } from "./sources-tab";
import { AuditLogTab, PricesTab, QuestionReportsTab, ReviewQueueTab } from "./tabs";

export interface Summary {
  review_queue: Record<string, number>;
  price_submissions_pending: number;
  question_reports_open: number;
  listings_pending?: number;
  articles_in_review?: number;
  articles_published?: number;
  prices_recent_7d?: number;
  catalogs_pending?: number;
  suppliers_pending?: number;
  offers_pending?: number;
  leads_new?: number;
  ai_month_calls?: number;
  ai_month_cost_usd?: string;
  admin_url?: string; // from the API, so a private ADMIN_URL never ships in the public bundle
  role: string;
  can_approve_clinical: boolean;
}

export function AdminPanel() {
  const user = useUser();
  const router = useRouter();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [tab, setTabState] = useState<SectionKey>("overview");
  const [collapsed, setCollapsed] = useState(false);
  const sheet = useRef<HTMLDialogElement>(null);
  const [find, setFind] = useState("");
  const [version, setVersion] = useState(0);
  const staff = !!user && STAFF_ROLES.has(user.role);
  const role = user?.role ?? "";

  useEffect(() => {
    if (!staff) return;
    let live = true;
    apiFetch<Summary>("/staff/summary").then((s) => live && setSummary(s));
    return () => {
      live = false;
    };
  }, [staff, version]);

  // Deep links: ?section=queue (the old ?tab=queue still works); back/forward move between sections.
  useEffect(() => {
    if (!role) return;
    const read = () => {
      const q = new URLSearchParams(window.location.search);
      setTabState(parseSection(q.get("section") ?? q.get("tab"), role));
    };
    read();
    try {
      setCollapsed(localStorage.getItem("admin-nav-collapsed") === "1");
    } catch {
      /* storage unavailable: default layout */
    }
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, [role]);

  // The section sheet belongs to the narrow layout: a modal left open would keep the page inert.
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 64rem)");
    const onChange = () => desktop.matches && sheet.current?.close();
    desktop.addEventListener("change", onChange);
    return () => desktop.removeEventListener("change", onChange);
  }, []);

  if (user === undefined) return <SessionSkeleton className="h-32 w-full" />;
  if (staff && user.mfa_enabled && !user.mfa_verified)
    return (
      <>
        <h1 className="sr-only">Review panel</h1>
        <Alert tone="warn" title="Two-factor authentication needed">
          Two-factor is on for your account. Sign out and sign in again, then enter your code, or{" "}
          <Link href="/settings" className="underline">
            turn it off in your account
          </Link>
          .
        </Alert>
      </>
    );
  if (!staff)
    return (
      <>
        <h1 className="sr-only">Review panel</h1>
        <Alert tone="warn" title="Staff only">
          This panel is for reviewers, editors, moderators and admins.{" "}
          {!user && (
            <Link href="/login?next=/admin-panel" className="underline">
              Sign in
            </Link>
          )}
        </Alert>
      </>
    );

  const isModerator = user.role === "moderator" || user.role === "admin";
  const queueTotal = summary ? Object.values(summary.review_queue).reduce((a, b) => a + b, 0) : 0;
  const counts: Partial<Record<SectionKey, number | undefined>> = {
    queue: queueTotal,
    listings: summary?.listings_pending,
    prices: summary?.price_submissions_pending,
    reports: summary?.question_reports_open,
    content: summary?.articles_in_review,
    market: summary?.offers_pending,
    catalogs: (summary?.catalogs_pending ?? 0) + (summary?.suppliers_pending ?? 0) || undefined,
  };
  const refresh = () => setVersion((v) => v + 1);
  const setTab = (k: SectionKey) => {
    setTabState(k);
    sheet.current?.close();
    const u = new URL(window.location.href);
    u.searchParams.delete("tab");
    u.searchParams.set("section", k);
    window.history.pushState(null, "", u);
    window.scrollTo({ top: 0 });
  };
  const toggleCollapsed = () => {
    setCollapsed((c) => {
      try {
        localStorage.setItem("admin-nav-collapsed", c ? "0" : "1");
      } catch {
        /* ignore */
      }
      return !c;
    });
  };
  const needle = find.trim().toLowerCase();
  const groups = NAV.map((g) => ({
    ...g,
    items: g.items.filter(
      (i) =>
        canSee(i, user.role) && (!needle || `${i.label} ${g.label}`.toLowerCase().includes(needle)),
    ),
  })).filter((g) => g.items.length);
  const current = NAV.flatMap((g) => g.items.map((i) => ({ g, i }))).find((x) => x.i.key === tab);
  const CurrentIcon = current?.i.icon ?? LayoutDashboard;
  const djangoAdmin = `${process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000"}${summary?.admin_url ?? "/admin/"}`;

  const nav = (rail: boolean) => (
    <nav
      aria-label="Admin sections"
      className="flex flex-col gap-3 p-4 lg:h-full lg:overflow-y-auto lg:p-2"
    >
      {!rail && (
        <label className="relative block">
          <span className="sr-only">Find a section</span>
          <Search
            aria-hidden
            className="pointer-events-none absolute left-3 top-3.5 size-4 lg:left-2 lg:top-3 text-muted"
          />
          <input
            type="search"
            value={find}
            onChange={(e) => setFind(e.target.value)}
            placeholder="Find a section"
            maxLength={40}
            className="min-h-11 w-full rounded-md border border-border bg-transparent pl-9 pr-2 text-sm lg:min-h-10 lg:pl-8"
          />
        </label>
      )}
      {groups.map((g) => (
        <div key={g.label}>
          {!rail && <p className="pb-2 text-sm text-muted lg:px-2 lg:pb-1 lg:text-xs">{g.label}</p>}
          <ul className="grid grid-cols-2 gap-2 lg:block lg:space-y-0.5">
            {g.items.map((i) => {
              const Icon = i.icon;
              const n = counts[i.key];
              const active = tab === i.key;
              return (
                <li key={i.key}>
                  <button
                    type="button"
                    onClick={() => setTab(i.key)}
                    aria-current={active ? "page" : undefined}
                    title={rail ? i.label : undefined}
                    className={`flex min-h-12 w-full items-center gap-2 rounded-md border px-3 py-1.5 text-left text-sm leading-tight lg:min-h-10 lg:border-0 lg:px-2 lg:py-0 ${rail ? "justify-center" : ""} ${active ? "border-primary bg-primary/10 font-medium text-primary" : "border-border hover:bg-black/5"}`}
                  >
                    <Icon aria-hidden className="size-4 shrink-0" />
                    {rail ? (
                      <span className="sr-only">
                        {i.label}
                        {n ? `, ${n} waiting` : ""}
                      </span>
                    ) : (
                      <span className="min-w-0 flex-1 lg:truncate">{i.label}</span>
                    )}
                    {!rail && n ? (
                      <span className="rounded-full bg-primary/15 px-1.5 text-xs">
                        {n.toLocaleString()}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {!groups.length && <p className="px-2 text-sm text-muted">No section matches.</p>}
      <div className="mt-auto border-t border-border pt-2">
        <a
          href={djangoAdmin}
          title={rail ? "Database editor" : undefined}
          className={`flex min-h-11 items-center gap-2 rounded-md px-2 text-sm lg:min-h-10 hover:bg-black/5 ${rail ? "justify-center" : ""}`}
        >
          <ExternalLink aria-hidden className="size-4 shrink-0" />
          {rail ? <span className="sr-only">Database editor</span> : "Database editor (advanced)"}
        </a>
      </div>
    </nav>
  );

  const signOut = async () => {
    await apiSend("POST", "/auth/logout");
    notifyAuthChanged();
    router.push("/login?next=/admin-panel");
    router.refresh();
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight lg:text-2xl">Review panel</h1>
          <p className="text-xs text-muted">
            {user.username} ({user.role})
            {summary &&
              !summary.can_approve_clinical &&
              " · clinical sign-off needs a veterinarian reviewer"}
          </p>
        </div>
        <button
          type="button"
          onClick={signOut}
          className="ml-auto min-h-11 shrink-0 rounded-md lg:min-h-10 border border-border px-3 text-sm hover:bg-black/5"
        >
          Sign out
        </button>
      </div>

      {/* Phones and tablets: where you are, always in reach, and the way to every other section. */}
      <div className="chrome-bar sticky top-0 z-20 -mx-4 flex items-center gap-3 border-b px-4 py-2 sm:-mx-6 sm:px-6 lg:hidden">
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => sheet.current?.showModal()}
          className="neo flex min-h-12 min-w-0 flex-1 items-center gap-2.5 rounded-[var(--radius-md)] px-3 text-left"
        >
          <CurrentIcon aria-hidden className="size-5 shrink-0 text-primary" />
          <span className="min-w-0 flex-1 text-[0.9375rem] font-medium leading-tight [overflow-wrap:anywhere]">
            <span className="sr-only">Section: </span>
            {current?.i.label ?? "Dashboard"}
          </span>
          {counts[tab] ? (
            <span className="rounded-full bg-primary/15 px-2 text-xs">
              {counts[tab]!.toLocaleString()}
            </span>
          ) : null}
          <span className="sr-only">All sections</span>
          <Menu aria-hidden className="size-5 shrink-0 text-muted" />
        </button>
        <HelpTip key={tab} label={`About ${current?.i.label ?? "Dashboard"}`}>
          {SECTION_HELP[tab]}
        </HelpTip>
      </div>
      <dialog
        ref={sheet}
        aria-label="Admin sections"
        onClick={(e) => {
          if (e.target === e.currentTarget) sheet.current?.close();
        }}
        className="sheet fixed inset-x-0 bottom-0 top-auto m-0 max-h-[85dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-[var(--radius-xl)] border-t border-border bg-surface p-0 pb-[env(safe-area-inset-bottom)] text-text backdrop:bg-black/40"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-surface px-4 py-2">
          <p className="text-base font-medium">Sections</p>
          <button
            type="button"
            onClick={() => sheet.current?.close()}
            aria-label="Close"
            className="-mr-2 inline-flex size-11 items-center justify-center rounded-md text-muted hover:bg-surface-2"
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>
        {nav(false)}
      </dialog>

      <div className="flex items-start gap-4">
        <aside
          className={`sticky top-2 hidden h-[calc(100vh-1rem)] shrink-0 flex-col overflow-hidden rounded-lg border border-border bg-surface lg:flex ${collapsed ? "w-14" : "w-60"}`}
        >
          <div className="min-h-0 flex-1 overflow-hidden">{nav(collapsed)}</div>
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="flex min-h-10 w-full items-center justify-center border-t border-border text-muted hover:bg-black/5"
          >
            {collapsed ? (
              <PanelLeftOpen aria-hidden className="size-4" />
            ) : (
              <PanelLeftClose aria-hidden className="size-4" />
            )}
          </button>
        </aside>

        <main className="min-w-0 flex-1 space-y-3">
          <nav
            aria-label="Breadcrumb"
            className="hidden flex-wrap items-center gap-1 text-xs text-muted lg:flex"
          >
            <span>Admin</span>
            {current && tab !== "overview" && (
              <>
                <ChevronRight aria-hidden className="size-3" />
                <span>{current.g.label}</span>
                <ChevronRight aria-hidden className="size-3" />
                <span aria-current="page" className="text-foreground">
                  {current.i.label}
                </span>
              </>
            )}
          </nav>
          {/* Phones show the section's name and its (?) in the bar above. */}
          <h2 className="sr-only lg:hidden">{current?.i.label ?? "Dashboard"}</h2>
          <h2 className="hidden text-lg font-semibold lg:block">
            {current?.i.label ?? "Dashboard"}{" "}
            <HelpTip key={tab} label={`About ${current?.i.label ?? "Dashboard"}`}>
              {SECTION_HELP[tab]}
            </HelpTip>
          </h2>
          <div>
            {tab === "overview" && (
              <Overview
                summary={summary}
                isModerator={isModerator}
                go={setTab}
                databaseUrl={djangoAdmin}
              />
            )}
            {tab === "pipeline" && (
              <PipelineTab
                isAdmin={user.role === "admin"}
                canApprove={summary?.can_approve_clinical ?? false}
                onChanged={refresh}
              />
            )}
            {tab === "queue" && (
              <ReviewQueueTab
                counts={summary?.review_queue ?? {}}
                canApprove={summary?.can_approve_clinical ?? false}
                onChanged={refresh}
              />
            )}
            {tab === "imports" && <ImportsTab onChanged={refresh} />}
            {tab === "listings" && isModerator && <ListingsTab onChanged={refresh} />}
            {tab === "prices" && isModerator && <PricesTab onChanged={refresh} />}
            {tab === "reports" && isModerator && <QuestionReportsTab onChanged={refresh} />}
            {tab === "sources" && user.role === "admin" && <SourcesTab />}
            {tab === "coverage" && <CoverageTab />}
            {tab === "misses" && <MissesTab />}
            {tab === "content" && <ContentTab />}
            {tab === "schedules" && <SchedulesTab />}
            {tab === "market" && isModerator && <MarketTab admin={user.role === "admin"} />}
            {tab === "catalogs" && isModerator && <CatalogsTab admin={user.role === "admin"} />}
            {tab === "ai" && user.role === "admin" && <AiTab />}
            {tab === "newsroom" && (
              <NewsroomTab isAdmin={user.role === "admin"} isModerator={isModerator} />
            )}
            {tab === "automation" && <AutomationTab />}
            {tab === "errors" && <ErrorsTab />}
            {tab === "notifications" && <NotificationsTab isAdmin={user.role === "admin"} />}
            {tab === "audit" && user.role === "admin" && <AuditLogTab />}
          </div>
        </main>
      </div>
    </div>
  );
}
