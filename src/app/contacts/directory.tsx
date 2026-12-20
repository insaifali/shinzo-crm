import Link from "next/link";
import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/shell/app-shell";
import { can } from "@/core/permissions";
import { tenantDb } from "@/server/db";
import { scope, ownership } from "@/server/modules/contacts/access";
import { filters, stages } from "@/lib/validation/people";
import { Card, Avatar, Badge, Button, Input, Select, EmptyState } from "@/components/ui";
import { Editor } from "./forms";
import { Profile, CompanyFields, context, link, row, wrap } from "./shared";

export type Query = Promise<Record<string, string | string[] | undefined>>;
export default async function Contacts({ searchParams }: { searchParams: Query }) {
  return <Directory query={searchParams} />;
}
export async function Directory({ query, company = false }: { query: Query; company?: boolean }) {
  const ctx = await context();
  const parsed = filters.safeParse(await query);
  if (!parsed.success) notFound();
  const { q, stage, page, owner } = parsed.data;
  const org = ctx.organizationId;
  const db = tenantDb(org);
  const visible = scope(ctx);
  const base = { archivedAt: null, ownerId: owner === "none" ? null : owner || undefined };
  const search = { contains: q, mode: "insensitive" as const };
  const options = { skip: (page - 1) * 20, take: 21 };
  const title = company ? "Companies" : "Contacts";
  const path = company ? "/companies" : "/contacts";
  const write = can(ctx.grants, "contacts.write");
  const members = await db.membership.findMany({
    where: {
      status: "ACTIVE",
      ...("ownerId" in visible
        ? { id: ctx.membershipId }
        : ctx.grants.get("contacts.read") === "team" && ctx.teamId
          ? { teamId: ctx.teamId }
          : {}),
    },
    select: { id: true, user: { select: { displayName: true } } },
  });
  const records = company
    ? (
        await db.company.findMany({
          ...options,
          where: { ...base, AND: [visible, { OR: [{ name: search }, { domain: search }] }] },
          orderBy: [{ name: "asc" }, { id: "asc" }],
          include: ownership,
        })
      ).map((c) => ({
        id: c.id,
        title: c.name,
        detail: c.domain,
        owner: c.owner?.user.displayName,
        stage: "Company",
      }))
    : (
        await db.contact.findMany({
          ...options,
          where: {
            ...base,
            lifecycleState: stage || undefined,
            AND: [
              visible,
              {
                OR: [
                  { firstName: search },
                  { lastName: search },
                  { identities: { some: { organizationId: org, normalizedIdentifier: search } } },
                ],
              },
            ],
          },
          orderBy: [{ firstName: "asc" }, { id: "asc" }],
          include: {
            ...ownership,
            identities: { where: { organizationId: org }, orderBy: { isPrimary: "desc" }, take: 1 },
          },
        })
      ).map((c) => ({
        id: c.id,
        title: [c.firstName, c.lastName].join(" "),
        detail: c.identities[0]?.normalizedIdentifier,
        owner: c.owner?.user.displayName,
        stage: c.lifecycleState,
      }));
  const url = (n: number) => path + "?" + new URLSearchParams({ q, owner, stage, page: String(n) });
  return (
    <AppShell ctx={ctx} active={title}>
      <main id="main" className={wrap}>
        <header className={row}>
          <h1 className="text-3xl font-semibold">{title}</h1>
          <div className="flex flex-wrap gap-4">
            {!company && write && (
              <Link className={link} href="/contacts/import">
                Import CSV
              </Link>
            )}
            {!company && can(ctx.grants, "contacts.merge") && (
              <Link className={link} href="/contacts/merge">
                Merge review
              </Link>
            )}
            <Link className={link} href={company ? "/contacts" : "/companies"}>
              {company ? "Contacts" : "Companies"}
            </Link>
          </div>
        </header>
        {write && (
          <details className="bg-accent-soft rounded-lg p-4">
            <summary className="text-accent cursor-pointer py-2 font-semibold">
              ＋ New {company ? "company" : "contact"}
            </summary>
            <Editor
              org={org}
              action={company ? { op: "company", requestId: randomUUID() } : { op: "create" }}
              label={company ? "Create company" : "Create contact"}
            >
              {company ? <CompanyFields /> : <Profile ctx={ctx} />}
            </Editor>
          </details>
        )}
        <Card
          title={company ? "Company directory" : "People"}
          aside={<Badge tone="violet">Page {page}</Badge>}
        >
          <form className="mb-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Input
              aria-label="Search"
              name="q"
              maxLength={100}
              defaultValue={q}
              placeholder={company ? "Name or domain" : "Name, email or phone"}
            />
            <Select name="owner" aria-label="Owner" defaultValue={owner}>
              <option value="">All owners</option>
              <option value="none">Unassigned</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.user.displayName}
                </option>
              ))}
            </Select>
            {!company && (
              <Select name="stage" aria-label="Lifecycle" defaultValue={stage}>
                <option value="">All stages</option>
                {stages.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
            )}
            <Button type="submit">Search</Button>
          </form>
          {!records.length && (
            <EmptyState title="No results">
              <Link className={link} href={path}>
                Clear filters
              </Link>
            </EmptyState>
          )}
          {records.slice(0, 20).map((c) => (
            <Link
              key={c.id}
              href={path + "/" + c.id}
              className="border-border hover:bg-surface-2 flex flex-wrap items-center gap-3 border-t py-4"
            >
              <Avatar name={c.title} />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{c.title}</p>
                <p className="text-muted text-sm">{c.detail}</p>
              </div>
              <span className="text-muted text-sm">{c.owner ?? "Unassigned"}</span>
              <Badge tone={company ? "sky" : c.stage === "CUSTOMER" ? "green" : "amber"}>
                {c.stage}
              </Badge>
            </Link>
          ))}
          <nav className={row}>
            {page > 1 && (
              <Link className={link} href={url(page - 1)}>
                Previous
              </Link>
            )}
            {records.length > 20 && (
              <Link className={link} href={url(page + 1)}>
                Next
              </Link>
            )}
          </nav>
        </Card>
      </main>
    </AppShell>
  );
}
