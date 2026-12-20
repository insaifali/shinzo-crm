"use client";
import { MotionConfig } from "motion/react";
import { SignOutButton } from "@clerk/nextjs";
import Link from "next/link";
import { Bell, ChevronDown, Ellipsis, Search } from "lucide-react";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Brand } from "./brand";
import { ThemeToggle } from "../theme-toggle";
import { AccentPicker } from "../accent-picker";
import { Avatar, Button, Input, Select } from "../ui";
import { Dialog } from "../interactive";
import { AccountForm } from "../account-forms";

type Company = { name: string; id: string };
type Item = { label: string; href: string; icon: ReactNode };
type Panel = "Search workspace" | "Notifications" | "Your account" | "Companies" | "More";
type Props = {
  active: string;
  links: Item[];
  name: string;
  choices: Company[];
  company: Company & { logo: string | null };
  notices: { id: string; title: string; unread: boolean }[];
  manage: boolean;
  setup: boolean;
  reduced: boolean;
  children: ReactNode;
};

export function Workspace({
  active,
  links,
  name,
  company,
  choices,
  notices,
  manage,
  setup,
  reduced,
  children,
}: Props) {
  const [panel, setPanel] = useState<Panel>();
  const [query, setQuery] = useState("");
  const close = () => {
    setPanel(undefined);
    setQuery("");
  };
  useEffect(() => {
    const open = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPanel("Search workspace");
      }
    };
    window.addEventListener("keydown", open);
    return () => window.removeEventListener("keydown", open);
  }, []);
  const brand = (
    <button
      type="button"
      className="press flex min-h-11 w-full min-w-0 items-center gap-1 text-left"
      aria-label={"Companies, active company " + company.name}
      onClick={() => setPanel("Companies")}
    >
      <Brand companyName={company.name} logoUrl={company.logo} />
      <ChevronDown className="text-muted size-4 shrink-0" />
    </button>
  );
  const row = (item: Item, rail = false) => (
    <Link
      key={item.href}
      href={item.href}
      prefetch={false}
      onClick={close}
      title={item.label}
      aria-label={item.label}
      aria-current={active === item.label ? "page" : undefined}
      className={
        "press flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors duration-200 " +
        (active === item.label ? "bg-accent text-accent-on" : "hover:bg-surface-2")
      }
    >
      {item.icon}
      <span className={rail ? "hidden xl:block" : ""}>{item.label}</span>
    </Link>
  );
  const short = links.filter((item) =>
    ["Dashboard", "Inbox", "Leads", "Deals", "Tasks"].includes(item.label),
  );
  const navLink = "flex items-center min-h-11 rounded-md px-3 hover:bg-surface-2";
  return (
    <MotionConfig reducedMotion={reduced ? "always" : "user"}>
      <div
        className="workspace flex min-h-[calc(100dvh-53px)]"
        data-motion={reduced ? "reduced" : "full"}
      >
        <aside className="border-border bg-rail sticky top-0 hidden h-dvh w-20 shrink-0 flex-col border-r md:flex xl:w-64">
          <div className="flex h-20 shrink-0 items-center justify-center px-3 xl:justify-start">
            <div className="hidden min-w-0 xl:block">{brand}</div>
            <div className="xl:hidden">
              <Brand companyName={company.name} compact />
            </div>
          </div>
          <nav aria-label="Workspace" className="overflow-y-auto px-4 pb-4">
            <ul className="grid gap-1">
              {links.map((item, i) => (
                <li
                  className="animate-fade-up stagger"
                  style={{ "--i": Math.min(i, 4) } as CSSProperties}
                  key={item.href}
                >
                  {row(item, true)}
                </li>
              ))}
            </ul>
          </nav>
        </aside>
        <div className="min-w-0 flex-1">
          <header className="border-border bg-bg sticky top-0 z-20 flex min-h-18 items-center justify-between gap-2 border-b px-4 py-2 sm:px-6">
            <div className="min-w-0 xl:hidden">{brand}</div>
            <button
              type="button"
              aria-label="Search workspace"
              onClick={() => setPanel("Search workspace")}
              className="press text-muted hover:text-text md:border-border md:bg-surface ml-auto flex min-h-11 min-w-11 items-center justify-center gap-3 rounded-md text-sm md:border md:px-3 xl:ml-0 xl:w-full xl:max-w-md"
            >
              <Search size={18} />
              <span className="hidden md:inline">Search modules</span>
              <kbd className="bg-surface-2 ml-auto hidden rounded-sm px-2 xl:block">⌘ K</kbd>
            </button>
            <div className="flex items-center gap-1 sm:gap-3">
              <div className="hidden lg:block">
                <ThemeToggle />
              </div>
              <button
                className="press hover:bg-surface relative grid size-11 place-items-center rounded-md"
                aria-label="Notifications"
                onClick={() => setPanel("Notifications")}
              >
                <Bell size={19} />
                {notices.some((n) => n.unread) && (
                  <span className="bg-coral absolute top-2 right-2 size-2 rounded-full" />
                )}
              </button>
              <button
                className="press flex min-h-11 min-w-11 items-center justify-center gap-2"
                aria-label="Your account"
                onClick={() => setPanel("Your account")}
              >
                <Avatar name={name} />
                <span className="hidden max-w-36 truncate text-sm font-medium xl:inline">
                  {name}
                </span>
              </button>
            </div>
          </header>
          <div key={active} className="animate-fade-up mx-auto max-w-[1440px] p-4 sm:p-6">
            {children}
          </div>
        </div>
        <nav
          aria-label="Mobile workspace"
          className="border-border bg-rail fixed inset-x-0 bottom-0 z-30 flex border-t pb-[env(safe-area-inset-bottom)] md:hidden"
        >
          {short.map((item) => (
            <Link
              key={item.href}
              prefetch={false}
              href={item.href}
              aria-current={active === item.label ? "page" : undefined}
              className={
                "press flex min-h-16 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium " +
                (active === item.label ? "text-accent" : "text-muted")
              }
            >
              {item.icon}
              {item.label}
            </Link>
          ))}
          <button
            onClick={() => setPanel("More")}
            className="press flex min-h-16 flex-1 flex-col items-center justify-center gap-1 text-[11px]"
          >
            <Ellipsis size={20} />
            More
          </button>
        </nav>
        {panel && (
          <Dialog key={panel} title={panel} onClose={close}>
            {panel === "Companies" && (
              <div className="space-y-3">
                <AccountForm action="switch" submit="Open company">
                  <label>
                    Active company
                    <Select name="organizationId" defaultValue={company.id}>
                      {choices.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </Select>
                  </label>
                </AccountForm>
                <Link href="/account" onClick={close} className={navLink}>
                  Join a company
                </Link>
              </div>
            )}
            {panel === "Your account" && (
              <div className="grid gap-2">
                <p className="font-semibold break-words">{name}</p>
                <Link href="/account" className={navLink} onClick={close}>
                  My account
                </Link>
                {manage && (
                  <Link href="/members" className={navLink} onClick={close}>
                    Manage members
                  </Link>
                )}
                {setup && (
                  <Link href="/setup" className={navLink} onClick={close}>
                    Setup checks
                  </Link>
                )}
                <ThemeToggle />
                <p className="mt-2 text-sm">Accent preview</p>
                <AccentPicker />
                <SignOutButton>
                  <Button variant="secondary">Sign out</Button>
                </SignOutButton>
              </div>
            )}
            {panel === "Notifications" &&
              (notices.length ? (
                <ul>
                  {notices.map((n) => (
                    <li className="border-border border-t py-3" key={n.id}>
                      {n.unread && <span className="text-mint">New · </span>}
                      {n.title}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted">You have no notifications yet.</p>
              ))}
            {(panel === "More" || panel === "Search workspace") && (
              <div className="grid gap-1">
                {panel === "Search workspace" && (
                  <Input
                    aria-label="Filter modules"
                    placeholder="Type a module name"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                )}
                {links
                  .filter((item) => item.label.toLowerCase().includes(query.trim().toLowerCase()))
                  .map((item) => row(item))}
                {!links.some((item) =>
                  item.label.toLowerCase().includes(query.trim().toLowerCase()),
                ) && <p className="text-muted py-4">No matching modules.</p>}
              </div>
            )}
          </Dialog>
        )}
      </div>
    </MotionConfig>
  );
}
