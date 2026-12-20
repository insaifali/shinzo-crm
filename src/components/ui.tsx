import {
  cloneElement,
  type CSSProperties,
  type ReactNode,
  type ComponentProps,
  type ReactElement,
} from "react";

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

const variants = {
  primary: "bg-accent text-accent-on",
  secondary: "bg-surface border border-border-strong hover:bg-surface-2",
  ghost: "hover:bg-surface-2",
  danger: "bg-coral text-coral-on",
};
export function Button({
  variant = "primary",
  type = "button",
  className = "",
  ...props
}: ComponentProps<"button"> & { variant?: keyof typeof variants }) {
  return (
    <button
      {...props}
      type={type}
      className={`press inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md px-4 text-sm font-semibold disabled:opacity-60 ${variants[variant]} ${className}`}
    />
  );
}
export const control =
  "min-h-11 w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-text text-sm placeholder:text-muted aria-invalid:border-coral";
export function Input({ className = "", ...props }: ComponentProps<"input">) {
  return <input {...props} className={control + " " + className} />;
}
export function Select({ className = "", ...props }: ComponentProps<"select">) {
  return <select {...props} className={control + " " + className} />;
}
export function Textarea({ className = "", ...props }: ComponentProps<"textarea">) {
  return <textarea rows={4} {...props} className={control + " " + className} />;
}
export function Field({
  label,
  id,
  error,
  children,
}: {
  label: string;
  id: string;
  error?: string;
  children: ReactElement<{ id?: string; "aria-invalid"?: boolean; "aria-describedby"?: string }>;
}) {
  return (
    <div className="grid gap-1 text-sm">
      <label htmlFor={id}>{label}</label>
      {cloneElement(children, {
        id,
        "aria-invalid": !!error,
        "aria-describedby": error ? id + "-error" : undefined,
      })}
      {error && (
        <p role="alert" className="text-coral" id={id + "-error"}>
          {error}
        </p>
      )}
    </div>
  );
}
export function Table({
  caption,
  columns,
  children,
}: {
  caption: string;
  columns: string[];
  children: ReactNode;
}) {
  return (
    <div className="overflow-x-auto" role="region" aria-label={caption} tabIndex={0}>
      <table className="[&_tr]:border-border w-full text-left text-sm [&_td]:p-3 [&_tr]:border-b">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th scope="col" className="text-muted p-3" key={c}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
export function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden
      className="bg-violet-soft text-violet grid size-9 shrink-0 place-items-center rounded-full text-sm font-semibold"
    >
      {name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((s) => s[0])
        .join("")
        .toUpperCase()}
    </span>
  );
}
export function EmptyState({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mx-auto max-w-md py-12 text-center">
      <div aria-hidden className="relative mx-auto mb-6 h-24 w-32">
        <div className="bg-mint-soft absolute top-1 left-4 size-20 rounded-full" />
        <div className="bg-violet-soft absolute top-5 right-3 h-16 w-20 rotate-12 rounded-md" />
        <div className="border-border bg-surface shadow-card absolute top-4 left-5 grid -rotate-6 gap-2 rounded-md border p-3">
          <span className="bg-pink h-2 w-7 rounded-full" />
          <span className="bg-sky h-1 w-14 rounded-full" />
          <span className="bg-mint h-1 w-10 rounded-full" />
        </div>
        <span className="bg-amber absolute top-0 right-2 size-4 rounded-full" />
      </div>
      <h2 className="text-xl font-semibold">{title}</h2>
      <div className="text-muted mt-2 text-sm">{children}</div>
    </section>
  );
}
export function ErrorState({ message, children }: { message: string; children?: ReactNode }) {
  return (
    <section role="alert" className="space-y-3 text-center">
      <h1 className="text-coral text-xl font-semibold">Something went wrong</h1>
      <p>{message}</p>
      {children}
    </section>
  );
}
export function LoadingState() {
  return (
    <div role="status" className="mx-auto max-w-7xl space-y-6 p-6">
      <span className="sr-only">Loading workspace</span>
      <div className="skeleton h-10 w-48 rounded-md" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-32 rounded-lg" />
        ))}
      </div>
      <div className="skeleton h-72 rounded-lg" />
    </div>
  );
}
