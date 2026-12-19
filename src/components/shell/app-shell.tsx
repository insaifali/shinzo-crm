import { Bell, Search } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ThemeToggle } from "../theme-toggle";
import { hueText } from "../ui";
import { Brand } from "./brand";
import { NAV } from "./nav";

/**
 * Layout from reference 01: navigation rail on the left, search + actions on top.
 * Desktop: full sidebar. Tablet: icons only. Mobile: bottom tab bar.
 * PHASE 4 filters NAV by the signed-in user's grants (server-side) and wires real links.
 */
export function AppShell({
  companyName,
  logoUrl,
  active,
  previewOnly = false,
  children,
}: {
  companyName: string;
  logoUrl?: string | null;
  active: string;
  /** Starter preview: modules not built yet are shown but disabled */
  previewOnly?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-[calc(100dvh-53px)]">
      <aside className="border-border bg-rail sticky top-0 hidden h-dvh w-20 shrink-0 flex-col border-r md:flex xl:w-64">
        <div className="flex h-16 items-center px-5">
          <span className="xl:hidden">
            <Brand companyName={companyName} logoUrl={logoUrl} compact />
          </span>
          <span className="hidden xl:block">
            <Brand companyName={companyName} logoUrl={logoUrl} />
          </span>
        </div>
        <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 py-2">
          <ul className="space-y-1">
            {NAV.map((item, i) => {
              const isActive = item.label === active;
              const Icon = item.icon;
              const base =
                "group flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors duration-200";
              const content = (
                <>
                  <Icon
                    aria-hidden
                    className={`size-5 shrink-0 transition-transform duration-300 group-hover:scale-110 ${
                      isActive ? "" : hueText[item.hue]
                    }`}
                  />
                  <span className="hidden truncate xl:inline">{item.label}</span>
                  {previewOnly && !isActive ? (
                    <span className="bg-surface-2 text-muted ml-auto hidden rounded-full px-1.5 text-[10px] xl:inline">
                      Phase {item.phase}
                    </span>
                  ) : null}
                </>
              );
              return (
                <li
                  key={item.label}
                  style={{ "--i": i } as React.CSSProperties}
                  className="stagger animate-fade-up"
                >
                  {previewOnly ? (
                    <span
                      aria-disabled
                      title={`${item.label} — built in Phase ${item.phase}`}
                      className={`${base} ${isActive ? "bg-accent text-accent-on" : "text-muted cursor-not-allowed"}`}
                    >
                      {content}
                    </span>
                  ) : (
                    <Link
                      href={item.href}
                      aria-current={isActive ? "page" : undefined}
                      className={`${base} ${isActive ? "bg-accent text-accent-on shadow-card" : "text-muted hover:bg-surface-2 hover:text-text"}`}
                    >
                      {content}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-border bg-bg/80 sticky top-0 z-20 flex h-16 items-center gap-3 border-b px-4 backdrop-blur sm:px-6">
          <span className="md:hidden">
            <Brand companyName={companyName} logoUrl={logoUrl} />
          </span>
          <label className="relative hidden max-w-xl flex-1 sm:block">
            <span className="sr-only">Search</span>
            <Search
              aria-hidden
              className="text-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            />
            <input
              type="search"
              placeholder="Search contacts, deals, quotations…"
              disabled={previewOnly}
              className="border-border bg-surface placeholder:text-muted h-10 w-full rounded-md border pr-3 pl-9 text-sm disabled:cursor-not-allowed"
            />
          </label>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden sm:inline-flex">
              <ThemeToggle />
            </span>
            <button
              type="button"
              aria-label="Notifications"
              className="press border-border bg-surface text-muted hover:text-text relative grid size-10 place-items-center rounded-md border"
            >
              <Bell aria-hidden className="size-4" />
              <span className="bg-coral absolute top-2 right-2 size-2 rounded-full" />
            </button>
          </div>
        </header>

        <div className="flex-1 px-4 py-6 pb-24 sm:px-6 md:pb-8">{children}</div>
      </div>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Main"
        className="border-border bg-rail/95 fixed inset-x-0 bottom-0 z-30 border-t backdrop-blur md:hidden"
      >
        <ul className="grid grid-cols-5">
          {NAV.filter((n) =>
            ["Dashboard", "Inbox", "Leads", "Deals", "Tasks"].includes(n.label),
          ).map((item) => {
            const Icon = item.icon;
            const isActive = item.label === active;
            return (
              <li key={item.label}>
                <span
                  aria-disabled={previewOnly || undefined}
                  className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] ${isActive ? "text-accent" : "text-muted"}`}
                >
                  <Icon aria-hidden className={`size-5 ${isActive ? "" : hueText[item.hue]}`} />
                  {item.label}
                </span>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
