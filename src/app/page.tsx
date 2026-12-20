import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Check, MessageCircle } from "lucide-react";
import { getAuthSubject } from "@/server/auth/context";
import { configurationStatus } from "@/server/env";
import { ShinzoMark } from "@/components/shell/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { Trend } from "@/components/overview";
import { Badge, IconTile } from "@/components/ui";

export default async function Home() {
  if (configurationStatus().auth && (await getAuthSubject())) redirect("/dashboard");
  return (
    <div className="landing min-h-[calc(100dvh-53px)]">
      <header className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-6 md:px-8">
        <div className="flex items-center gap-2 font-semibold tracking-tight">
          <ShinzoMark />
          Shinzo CRM
        </div>
        <div className="flex items-center gap-4">
          <ThemeToggle />
          <Link
            className="border-border-strong bg-surface hidden min-h-11 items-center rounded-md border px-5 text-sm font-semibold sm:flex"
            href="/sign-in"
          >
            Sign in
          </Link>
        </div>
      </header>
      <main
        id="main"
        className="mx-auto grid min-h-[72dvh] max-w-7xl items-center gap-12 px-5 py-12 md:px-8 lg:grid-cols-2"
      >
        <section className="animate-fade-up">
          <Badge tone="mint">CRM for service teams</Badge>
          <h1 className="mt-6 text-[clamp(2.75rem,5.4vw,5.25rem)] leading-[1.04] font-semibold tracking-[-.06em]">
            Every inquiry
            <br />
            has a <span className="text-pink">next step.</span>
          </h1>
          <p className="text-muted mt-6 max-w-md text-lg leading-relaxed">
            Keep conversations, deals and follow-ups together. Shinzo reminds your team when to act.
            You decide what to say.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/sign-in"
              className="press bg-accent text-accent-on inline-flex min-h-12 items-center gap-4 rounded-md px-6 font-semibold"
            >
              Sign in <ArrowRight size={18} />
            </Link>
            <Link
              href="/sign-up"
              className="press border-border-strong bg-surface inline-flex min-h-12 items-center rounded-md border px-6 font-semibold"
            >
              Create account
            </Link>
          </div>
        </section>
        <section
          aria-label="Sample workspace"
          className="animate-scale-in border-border bg-rail shadow-lift min-w-0 space-y-3 rounded-xl border p-3 sm:p-5"
        >
          <div className="flex items-center gap-2 px-1 pb-1 text-sm font-semibold">
            <span className="bg-mint size-2 rounded-full" /> Weekly overview
          </div>
          <Trend />
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              ["New inquiry", "Menu photography", MessageCircle, "sky"] as const,
              ["Follow-up due", "Send proposal", Check, "amber"] as const,
            ].map(([title, summary, Icon, hue]) => (
              <div
                key={String(title)}
                className="lift border-border bg-surface flex items-center gap-3 rounded-lg border p-3"
              >
                <IconTile hue={hue}>
                  <Icon size={18} />
                </IconTile>
                <div>
                  <p className="text-muted text-xs">{String(title)}</p>
                  <p className="text-sm font-semibold">{String(summary)}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
