import Link from "next/link";
import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { Columns3, List } from "lucide-react";
import { AppShell, reducedMotion, workspaceContext } from "@/components/shell/app-shell";
import { Button, Input, Select } from "@/components/ui";
import { can } from "@/core/permissions";
import { tenantDb } from "@/server/db";
import { scope } from "@/server/modules/contacts/access";
import { pipeline, deals } from "@/server/modules/deals/read";
import { pipelineQuery } from "@/lib/validation/pipeline";
import { link, row, missing } from "../contacts/shared";
import { Board } from "./board";
import { Editor, ValueFields } from "./forms";

export default async function Deals({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await workspaceContext();
  const parsed = pipelineQuery.safeParse(await searchParams);
  if (!parsed.success || !can(ctx.grants, "deals.read")) notFound();
  const query = parsed.data;
  const org = ctx.organizationId;
  const { all, current } = await pipeline(ctx, query.pipeline).catch(missing);
  const db = tenantDb(org);
  const write = can(ctx.grants, "deals.write") && can(ctx.grants, "contacts.read");
  const [{ items, currency }, contacts, companies, reduced] = await Promise.all([
    deals(ctx, query, current.id),
    write
      ? db.contact.findMany({
          where: { ...scope(ctx), archivedAt: null },
          select: { id: true, firstName: true, lastName: true },
          orderBy: { firstName: "asc" },
        })
      : [],
    write
      ? db.company.findMany({
          where: { ...scope(ctx), archivedAt: null },
          select: { id: true, name: true },
          orderBy: { name: "asc" },
        })
      : [],
    reducedMotion(org),
  ]);
  const url = (view: string) =>
    "/deals?" +
    new URLSearchParams({
      view,
      pipeline: current.id,
      q: query.q,
      stage: query.stage ?? "",
      outcome: query.outcome,
      ...(query.mine ? { mine: "yes" } : {}),
    });
  return (
    <AppShell ctx={ctx} active="Deals">
      <main id="main" className="min-w-0 space-y-5">
        <header className={row}>
          <h1 className="text-3xl font-semibold">Deals</h1>
          <div className="flex flex-wrap items-center gap-3">
            {can(ctx.grants, "org.settings.manage") && (
              <Link className={link} href={"/deals/settings?pipeline=" + current.id}>
                Pipeline settings
              </Link>
            )}
            <nav aria-label="Pipeline view" className="bg-surface flex rounded-md p-1">
              {(["board", "table"] as const).map((v) => (
                <Link
                  key={v}
                  className={
                    "flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-semibold " +
                    (query.view === v ? "bg-accent-soft text-accent" : "text-muted")
                  }
                  aria-current={query.view === v ? "page" : undefined}
                  href={url(v)}
                >
                  {v === "board" ? (
                    <>
                      <Columns3 size={16} />
                      Board
                    </>
                  ) : (
                    <>
                      <List size={16} />
                      Table
                    </>
                  )}
                </Link>
              ))}
            </nav>
          </div>
        </header>
        {write && (
          <details className="bg-accent-soft rounded-lg p-4">
            <summary className="text-accent cursor-pointer py-2 font-semibold">＋ New deal</summary>
            {contacts.length || companies.length ? (
              <Editor org={org} create={{ requestId: randomUUID(), pipelineId: current.id }}>
                <ValueFields currency={currency} />
                <label>
                  Contact
                  <Select name="contactId">
                    <option value="">Choose a contact or company</option>
                    {contacts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.firstName} {c.lastName}
                      </option>
                    ))}
                  </Select>
                </label>
                <label>
                  Company
                  <Select name="companyId">
                    <option value="">No company</option>
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </label>
                <label>
                  Starting stage
                  <Select name="stageId" required>
                    {current.stages
                      .filter((s) => s.stageType === "OPEN")
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </Select>
                </label>
              </Editor>
            ) : (
              <Link href="/contacts" className={link}>
                Create a contact first
              </Link>
            )}
          </details>
        )}
        <form
          key={url(query.view)}
          className="grid min-w-0 items-center gap-2 sm:grid-cols-2 lg:grid-cols-4"
        >
          <input type="hidden" name="view" value={query.view} />
          <Select aria-label="Pipeline" name="pipeline" defaultValue={current.id}>
            {all.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
          <Input
            name="q"
            aria-label="Search deals"
            maxLength={100}
            defaultValue={query.q}
            placeholder="Deal, contact or company"
          />
          <Select aria-label="Stage" name="stage" defaultValue={query.stage}>
            <option value="">All stages</option>
            {current.stages.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
          <Select aria-label="Outcome" name="outcome" defaultValue={query.outcome}>
            <option value="">All outcomes</option>
            <option>OPEN</option>
            <option>WON</option>
            <option>LOST</option>
          </Select>
          <label className="py-2">
            <input type="checkbox" name="mine" value="yes" defaultChecked={!!query.mine} /> My deals
            only
          </label>
          <Button type="submit">Apply filters</Button>
          <Link className={link} href={"/deals?pipeline=" + current.id + "&view=" + query.view}>
            Reset filters
          </Link>
        </form>
        <p className="text-muted text-sm">
          {query.view === "board" ? "Drag the grip or choose Move to… · " : ""}Idle after 7 days
          without activity or updates. Overdue means an open task or close date has passed.
        </p>
        {!items.length && <p role="status">No deals match this view.</p>}
        <Board
          org={org}
          items={items}
          stages={current.stages}
          view={query.view}
          reduced={reduced}
        />
      </main>
    </AppShell>
  );
}
