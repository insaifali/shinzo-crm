import type { CSSProperties, ReactNode } from "react";

/** Primitives built on the design tokens. Extend here; never hard-code colours in pages. */

export type Hue = "mint" | "amber" | "sky" | "pink" | "violet" | "coral" | "green";
export type Tone = Hue | "neutral" | "accent";

const toneClass: Record<Tone, string> = {
  neutral: "bg-surface-2 text-muted",
  accent: "bg-accent-soft text-accent",
  mint: "bg-mint-soft text-mint",
  amber: "bg-amber-soft text-amber",
  sky: "bg-sky-soft text-sky",
  pink: "bg-pink-soft text-pink",
  violet: "bg-violet-soft text-violet",
  coral: "bg-coral-soft text-coral",
  green: "bg-green-soft text-green",
};

/** Text colour per hue (full class names so Tailwind can see them). */
export const hueText: Record<Hue, string> = {
  mint: "text-mint",
  amber: "text-amber",
  sky: "text-sky",
  pink: "text-pink",
  violet: "text-violet",
  coral: "text-coral",
  green: "text-green",
};

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${toneClass[tone]}`}
    >
      {children}
    </span>
  );
}

/** Entrance-animated card. `index` staggers cards that appear together. */
export function Card({
  title,
  subtitle,
  aside,
  children,
  index = 0,
  className = "",
}: {
  title: string;
  subtitle?: string;
  aside?: ReactNode;
  children: ReactNode;
  index?: number;
  className?: string;
}) {
  return (
    <section
      style={{ "--i": index } as CSSProperties}
      className={`lift stagger animate-fade-up border-border bg-surface shadow-card min-w-0 rounded-lg border p-5 ${className}`}
    >
      <header className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">{title}</h2>
          {subtitle ? <p className="text-muted text-sm">{subtitle}</p> : null}
        </div>
        {aside}
      </header>
      {children}
    </section>
  );
}

export function IconTile({ hue, children }: { hue: Hue; children: ReactNode }) {
  return (
    <span
      aria-hidden
      className={`grid size-10 shrink-0 place-items-center rounded-md ${toneClass[hue]}`}
    >
      {children}
    </span>
  );
}

export function StatusDot({ ok }: { ok: boolean | null }) {
  const color =
    ok === null
      ? "bg-border-strong text-border-strong"
      : ok
        ? "bg-green text-green"
        : "bg-amber text-amber";
  const label = ok === null ? "Not set up yet" : ok ? "OK" : "Needs attention";
  return (
    <span
      role="img"
      aria-label={label}
      className={`inline-block size-2 shrink-0 rounded-full ${color} ${ok ? "animate-pulse-ring" : ""}`}
    />
  );
}
