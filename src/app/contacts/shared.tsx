import { notFound } from "next/navigation";
import Link from "next/link";
import { workspaceContext } from "@/components/shell/app-shell";
import { can } from "@/core/permissions";
import { tenantDb } from "@/server/db";
import { AppError } from "@/server/errors";
import { scope, type Ctx } from "@/server/modules/contacts/access";
import { Input, Select } from "@/components/ui";
import { channels, stages } from "@/lib/validation/people";
export const wrap = "mx-auto max-w-5xl space-y-5 break-words";
export const link = "text-accent inline-block py-3 font-semibold underline";
export const row = "flex flex-wrap items-center justify-between gap-3";
export async function context(
  cap: "contacts.read" | "contacts.write" | "contacts.merge" = "contacts.read",
) {
  const ctx = await workspaceContext();
  if (!can(ctx.grants, "contacts.read") || !can(ctx.grants, cap)) notFound();
  return ctx;
}
export function missing(error: unknown): never {
  if (error instanceof AppError && error.status === 404) notFound();
  throw error;
}
export function Heading({ company = false, title }: { company?: boolean; title: string }) {
  return (
    <header className={row}>
      <h1 className="text-3xl font-semibold">{title}</h1>
      <Link className={link} href={company ? "/companies" : "/contacts"}>
        All {company ? "companies" : "contacts"}
      </Link>
    </header>
  );
}
export function IdentityFields({ add = false }: { add?: boolean }) {
  return (
    <>
      <label>
        Email
        <Input type="email" name="email" />
      </label>
      <label>
        Phone
        <Input type="tel" name="phone" />
      </label>
      {add && (
        <label>
          Number type
          <Select name="channel">
            <option>PHONE</option>
            <option>WHATSAPP</option>
            <option>SMS</option>
          </Select>
        </label>
      )}
      <label className="text-muted py-3 text-sm sm:col-span-2">
        <input type="checkbox" required name="verified" value="confirmed" /> I verified the email or
        phone details entered above. Provide at least one.
      </label>
    </>
  );
}
export function CompanyFields({ item }: { item?: { name: string; domain: string | null } }) {
  return (
    <>
      <label>
        Company name
        <Input name="name" defaultValue={item?.name} required maxLength={200} />
      </label>
      <label>
        Domain
        <Input name="domain" defaultValue={item?.domain ?? ""} placeholder="example.com" />
      </label>
    </>
  );
}
export async function Profile({
  ctx,
  item,
}: {
  ctx: Ctx;
  item?: {
    firstName: string;
    lastName: string | null;
    jobTitle: string | null;
    companyId: string | null;
    preferredChannel: string | null;
    lifecycleState: string;
  };
}) {
  const companies = await tenantDb(ctx.organizationId).company.findMany({
    where: { ...scope(ctx), archivedAt: null },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  return (
    <>
      <label>
        First name
        <Input name="firstName" required maxLength={100} defaultValue={item?.firstName} />
      </label>
      <label>
        Last name
        <Input name="lastName" maxLength={100} defaultValue={item?.lastName ?? ""} />
      </label>
      <label>
        Job title
        <Input name="jobTitle" maxLength={150} defaultValue={item?.jobTitle ?? ""} />
      </label>
      <label>
        Company
        <Select name="companyId" defaultValue={item?.companyId ?? ""}>
          <option value="">No company</option>
          {companies.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </label>
      <label>
        Preferred channel
        <Select name="preferredChannel" defaultValue={item?.preferredChannel ?? ""}>
          <option value="">No preference</option>
          {channels.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </Select>
      </label>
      {item ? (
        <label>
          Lifecycle
          <Select name="lifecycleState" defaultValue={item.lifecycleState}>
            {stages.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        </label>
      ) : (
        <IdentityFields />
      )}
    </>
  );
}
