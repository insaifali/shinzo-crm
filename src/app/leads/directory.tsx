import Link from "next/link";
import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { workspaceContext, AppShell } from "@/components/shell/app-shell";
import { can } from "@/core/permissions";
import { filters, statuses } from "@/lib/validation/leads";
import { tenantDb } from "@/server/db";
import { scope } from "@/server/modules/contacts/access";
import { list } from "@/server/modules/leads/service";
import { Card, Avatar, Badge, Button, Input, Select, EmptyState } from "@/components/ui";
import { wrap, row, link } from "../contacts/shared";
import { LeadForm } from "./controls";

export type Query = Promise<Record<string, string | string[] | undefined>>;
export async function Directory({ query, queue = false }: { query: Query; queue?: boolean }) {
  const ctx = await workspaceContext();
  const parsed = filters.safeParse(await query);
  if (
    !parsed.success ||
    !can(ctx.grants, "leads.read") ||
    (queue && !can(ctx.grants, "leads.assign"))
  )
    notFound();
  const f = parsed.data;
  const org = ctx.organizationId;
  const db = tenantDb(org);
  const write = !queue && can(ctx.grants, "leads.write") && can(ctx.grants, "contacts.read");
  const [leads, sources, people, company] = await Promise.all([
    list(ctx, f, queue),
    db.leadSource.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    write
      ? db.contact.findMany({
          where: { ...scope(ctx), archivedAt: null },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            identities: {
              where: { organizationId: org },
              take: 1,
              select: { normalizedIdentifier: true },
            },
          },
          orderBy: { firstName: "asc" },
        })
      : [],
    db.organization.findUniqueOrThrow({ where: { id: org }, select: { defaultCurrency: true } }),
  ]);
  const page = (n: number) =>
    (queue ? "/leads/unassigned" : "/leads") +
    "?" +
    new URLSearchParams({
      q: f.q,
      source: f.source ?? "",
      owner: f.owner ?? "",
      status: f.status ?? "",
      page: String(n),
    });
  return (
    <AppShell ctx={ctx} active="Leads">
      <main id="main" className={wrap}>
        <header className={row}>
          <h1 className="text-3xl font-semibold">{queue ? "Unassigned leads" : "Leads"}</h1>
          <nav className="flex flex-wrap gap-4">
            {queue ? (
              <Link className={link} href="/leads">
                All leads
              </Link>
            ) : (
              can(ctx.grants, "leads.assign") && (
                <Link className={link} href="/leads/unassigned">
                  Unassigned queue
                </Link>
              )
            )}
            {can(ctx.grants, "org.settings.manage") && (
              <Link className={link} href="/leads/routing">
                Routing rules
              </Link>
            )}
          </nav>
        </header>
        {write && (
          <details className="bg-accent-soft rounded-lg p-4">
            <summary className="text-accent cursor-pointer py-2 font-semibold">＋ New lead</summary>
            <Link className={link} href="/contacts">
              Create a contact first
            </Link>
            {people.length > 0 && (
              <LeadForm org={org} command={{ requestId: randomUUID() }} label="Create lead">
                <label>
                  Contact
                  <Select required name="contactId">
                    <option value="">Choose a contact</option>
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.firstName} {p.lastName} · {p.identities[0]?.normalizedIdentifier}
                      </option>
                    ))}
                  </Select>
                </label>
                <label>
                  Source
                  <Select name="sourceKey" defaultValue="manual" required>
                    {sources.map((s) => (
                      <option key={s.id} value={s.key}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                </label>
                <label>
                  Service interest
                  <Input name="serviceInterest" maxLength={200} />
                </label>
                <label>
                  Campaign
                  <Input name="campaign" maxLength={200} />
                </label>
                <label>
                  Budget
                  <Input name="budget" inputMode="decimal" placeholder="Optional" />
                </label>
                <label>
                  Currency
                  <Input
                    name="budgetCurrency"
                    defaultValue={company.defaultCurrency}
                    maxLength={3}
                  />
                </label>
                <label>
                  Priority
                  <Select name="priority" defaultValue="NORMAL">
                    {["LOW", "NORMAL", "HIGH", "URGENT"].map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </Select>
                </label>
              </LeadForm>
            )}
          </details>
        )}
        <Card
          title={queue ? "Waiting for an owner" : "Lead directory"}
          aside={<Badge tone="sky">Page {f.page}</Badge>}
        >
          <form className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Input
              aria-label="Search leads"
              name="q"
              placeholder="Name or service"
              defaultValue={f.q}
              maxLength={100}
            />
            <Select name="status" aria-label="Lead status" defaultValue={f.status}>
              <option value="">All statuses</option>
              {statuses.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
            <Select name="source" aria-label="Source" defaultValue={f.source}>
              <option value="">All sources</option>
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
            <Button type="submit">Search</Button>
            {!queue && (
              <label className="py-2">
                <input
                  name="owner"
                  value="mine"
                  type="checkbox"
                  defaultChecked={f.owner === "mine"}
                />{" "}
                My leads only
              </label>
            )}
          </form>
          {!leads.length && (
            <EmptyState title={queue ? "No leads waiting" : "No matching leads"}>
              Check filters or return after your next inquiry.
            </EmptyState>
          )}
          {leads.slice(0, 20).map((l) => (
            <Link
              key={l.id}
              className="border-border hover:bg-surface-2 flex flex-wrap items-center gap-3 border-t py-4"
              href={"/leads/" + l.id}
            >
              <Avatar name={l.contact.firstName} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {l.contact.firstName} {l.contact.lastName}
                </p>
                <p className="text-muted text-sm">
                  {l.source.name} · {l.serviceInterest || "General inquiry"}
                </p>
              </div>
              <span className="text-muted text-sm">
                {l.owner?.user.displayName ?? "Unassigned"}
              </span>
              <Badge
                tone={
                  l.status === "QUALIFIED"
                    ? "green"
                    : l.status === "DISQUALIFIED"
                      ? "coral"
                      : l.status === "CONVERTED"
                        ? "violet"
                        : "amber"
                }
              >
                {l.status}
              </Badge>
            </Link>
          ))}
          <nav className={row}>
            {f.page > 1 && (
              <Link href={page(f.page - 1)} className={link}>
                Previous
              </Link>
            )}
            {leads.length > 20 && (
              <Link href={page(f.page + 1)} className={link}>
                Next
              </Link>
            )}
          </nav>
        </Card>
      </main>
    </AppShell>
  );
}
