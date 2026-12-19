import { SignOutButton } from "@clerk/nextjs";
import Link from "next/link";
import { Brand } from "./shell/brand";
import { ThemeToggle } from "./theme-toggle";
import { AccountForm } from "./account-forms";
import type { companies } from "@/server/auth/context";

export const field =
  "mt-1 block min-h-11 w-full rounded-md border border-border-strong bg-surface px-3 text-text";
export const panel =
  "animate-fade-up space-y-4 rounded-xl border border-border bg-surface p-5 shadow-card";

export function CompanyHeader({
  options,
  active,
}: {
  options: Awaited<ReturnType<typeof companies>>;
  active?: string;
}) {
  const current = options.find((m) => m.organization.id === active)?.organization;
  const logo = current?.logoPng
    ? "data:image/png;base64," + Buffer.from(current.logoPng).toString("base64")
    : current?.logoUrl;
  return (
    <header className="border-border flex flex-wrap justify-between gap-4 border-b pb-5">
      <div className="space-y-2">
        <Brand
          companyName={current?.name ?? (options.length ? "Choose a company" : "Company access")}
          logoUrl={logo}
        />
        {options.length > 1 || (!current && options.length > 0) ? (
          <AccountForm action="switch" submit="Open company">
            <select
              aria-label="Company"
              required
              name="organizationId"
              className={field}
              defaultValue={active ?? ""}
            >
              <option value="" disabled>
                Choose a company
              </option>
              {options.map(({ organization: o }) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </AccountForm>
        ) : null}
      </div>
      <nav className="flex items-start gap-3 text-sm">
        <Link className="text-accent py-3 font-semibold" href="/account">
          My account
        </Link>
        <ThemeToggle />
        <SignOutButton>
          <button className="min-h-11">Sign out</button>
        </SignOutButton>
      </nav>
    </header>
  );
}
