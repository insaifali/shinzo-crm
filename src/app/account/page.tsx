import { AppShell } from "@/components/shell/app-shell";
import { cookies } from "next/headers";
import Link from "next/link";
import { SignOutButton } from "@clerk/nextjs";
import { ACTIVE_ORG_COOKIE, companies, requireContext, requireUser } from "@/server/auth/context";
import { can } from "@/core/permissions";
import { AppError } from "@/server/errors";
import { AccountForm } from "@/components/account-forms";
import { CompanyHeader, field, panel } from "@/components/company-header";

export default async function Account() {
  const user = await requireUser().catch((error) => {
    if (error instanceof AppError) return null;
    throw error;
  });
  if (!user)
    return (
      <main id="main" className="mx-auto max-w-lg p-6">
        <h1>Shinzo CRM</h1>
        <p>Check that your account is active and your primary email is verified.</p>
        <SignOutButton />
      </main>
    );
  const options = await companies(user.id);
  const wanted = (await cookies()).get(ACTIVE_ORG_COOKIE)?.value;
  const active =
    options.find((m) => m.organization.id === wanted)?.organization.id ??
    (!wanted && options.length === 1 ? options[0]?.organization.id : undefined);
  const ctx = active ? await requireContext() : null;
  const content = (
    <main id="main" className="mx-auto max-w-4xl space-y-6 p-4 md:p-6">
      {!ctx && <CompanyHeader options={options} active={active} />}
      <h1 className="text-3xl font-semibold">Welcome, {user.displayName}</h1>
      {user.isPlatformAdmin && (
        <Link className="text-accent underline" href="/settings/platform">
          Platform settings
        </Link>
      )}
      {ctx && (
        <section className={panel}>
          <h2 className="text-mint text-lg font-semibold">Your company is ready</h2>
          <Link
            href="/dashboard"
            className="bg-accent text-accent-on mr-4 inline-block min-h-11 rounded-md px-4 py-3 font-semibold"
          >
            Open dashboard
          </Link>
          {can(ctx.grants, "members.manage") ? (
            <Link className="inline-block py-3 font-semibold underline" href="/members">
              Manage members and invitations →
            </Link>
          ) : (
            <p>Your company access is active.</p>
          )}
        </section>
      )}
      <div className="grid items-start gap-5 md:grid-cols-2">
        {(!options.length || user.isPlatformAdmin) && (
          <section id="create" className={panel}>
            <h2 className="text-violet text-xl font-semibold">Create a company</h2>
            <AccountForm action="create" submit="Create company">
              <label>
                Company name
                <input className={field} name="name" required maxLength={200} />
              </label>
              <label>
                Time zone
                <input
                  className={field}
                  name="timezone"
                  required
                  defaultValue="Asia/Colombo"
                  list="zones"
                />
                <datalist id="zones">
                  {Intl.supportedValuesOf("timeZone").map((zone) => (
                    <option key={zone} value={zone} />
                  ))}
                </datalist>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label>
                  Currency
                  <input
                    className={field}
                    name="currency"
                    defaultValue="LKR"
                    required
                    maxLength={3}
                  />
                </label>
                <label>
                  Country code
                  <input
                    className={field}
                    name="country"
                    defaultValue="LK"
                    required
                    maxLength={2}
                  />
                </label>
              </div>
              <label>
                Logo (optional PNG, 64 KB, up to 512 × 512)
                <input
                  type="file"
                  className="mt-2 block min-h-11 w-full"
                  accept="image/png"
                  name="logo"
                />
              </label>
              {user.isPlatformAdmin && (
                <label>
                  Invite first owner by email (leave blank to own it yourself)
                  <input className={field} type="email" name="ownerEmail" />
                </label>
              )}
            </AccountForm>
          </section>
        )}
        <section className={panel}>
          <h2 className="text-sky text-xl font-semibold">Join a company</h2>
          <p className="text-muted text-sm">
            Sign in with the email that received your invitation.
          </p>
          <AccountForm action="accept" submit="Accept invitation">
            <label>
              Invitation code
              <input className={field} name="token" required autoComplete="off" maxLength={64} />
            </label>
          </AccountForm>
        </section>
      </div>
    </main>
  );
  return ctx ? (
    <AppShell ctx={ctx} active="My account">
      {content}
    </AppShell>
  ) : (
    content
  );
}
