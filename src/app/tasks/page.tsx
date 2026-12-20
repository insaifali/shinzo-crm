import Link from "next/link";
import { notFound } from "next/navigation";
import { workspaceContext, AppShell } from "@/components/shell/app-shell";
import { Badge, Card } from "@/components/ui";
import { can } from "@/core/permissions";
import { taskFilter } from "@/lib/validation/work";
import { tenantDb } from "@/server/db";
import { scope, type Ctx } from "@/server/modules/contacts/access";
import { canManage, taskScope } from "@/server/modules/tasks/service";
import { period, timestamp } from "@/server/modules/tasks/time";
import { wrap, row, link } from "../contacts/shared";
import { Editor, Finish } from "./controls";
import { options } from "./timeline";

async function choices(ctx: Ctx) {
  const db = tenantDb(ctx.organizationId);
  const [contacts, leads, deals] = await Promise.all([
    can(ctx.grants, "contacts.read")
      ? db.contact.findMany({
          where: { ...scope(ctx), archivedAt: null, mergedIntoId: null },
          select: { id: true, firstName: true, lastName: true },
        })
      : [],
    can(ctx.grants, "leads.read")
      ? db.lead.findMany({
          where: scope(ctx, "leads.read"),
          select: { id: true, serviceInterest: true },
        })
      : [],
    can(ctx.grants, "deals.read")
      ? db.deal.findMany({ where: scope(ctx, "deals.read"), select: { id: true, title: true } })
      : [],
  ]);
  return [
    ...contacts.map((c) => ({
      key: "contact:" + c.id,
      label: "Contact · " + c.firstName + " " + (c.lastName ?? ""),
    })),
    ...leads.map((l) => ({
      key: "lead:" + l.id,
      label: "Lead · " + (l.serviceInterest ?? "Inquiry") + " · " + l.id.slice(-6),
    })),
    ...deals.map((d) => ({ key: "deal:" + d.id, label: "Deal · " + d.title })),
  ].sort((a, b) => a.label.localeCompare(b.label));
}
const filters = {
  open: "Open",
  overdue: "Overdue",
  today: "Today",
  upcoming: "Upcoming",
  unscheduled: "No date",
  closed: "Closed",
};
export default async function Tasks({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await workspaceContext();
  const parsed = taskFilter.safeParse(await searchParams);
  if (!parsed.success || !can(ctx.grants, "tasks.read")) notFound();
  const { view, period: selected } = parsed.data;
  const [settings, records, tasks] = await Promise.all([
    options(ctx),
    choices(ctx),
    tenantDb(ctx.organizationId).task.findMany({
      where: {
        AND: [
          taskScope(ctx, "tasks.read"),
          view === "mine" ? { assigneeId: ctx.membershipId } : {},
          {
            OR: [{ occurrenceKey: null }, { NOT: { occurrenceKey: { startsWith: "identity:" } } }],
          },
        ],
      },
      include: { assignee: { select: { teamId: true, user: { select: { displayName: true } } } } },
      orderBy: [{ dueAt: "asc" }, { priority: "desc" }, { id: "asc" }],
    }),
  ]);
  const { zone, org } = settings;
  const labels = new Map(records.map((r) => [r.key, r.label]));
  const now = new Date();
  const items = tasks.map((task) => ({
    task,
    bucket: task.status === "OPEN" ? period(task.dueAt, now, zone) : ("closed" as const),
  }));
  const list = (filter: string) =>
    items.filter((i) => (filter === "open" ? i.bucket !== "closed" : i.bucket === filter));
  const visible = list(selected);
  return (
    <AppShell ctx={ctx} active="Tasks">
      <main id="main" className={wrap}>
        <header className={row}>
          <h1 className="text-2xl font-bold">
            {view === "mine" ? "My tasks" : "All visible tasks"}
          </h1>
          <Link className={link} href={view === "mine" ? "/tasks?view=team" : "/tasks"}>
            {view === "mine" ? "All visible tasks" : "My tasks"}
          </Link>
        </header>
        <nav
          aria-label="Task filters"
          className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6"
        >
          {Object.entries(filters).map(([key, label]) => (
            <Link
              key={key}
              aria-current={selected === key ? "page" : undefined}
              className={
                "lift rounded-lg border p-3 " +
                (selected === key ? "border-accent bg-accent-soft" : "border-border bg-surface")
              }
              href={"/tasks?view=" + view + "&period=" + key}
            >
              {label}
              <strong
                className={
                  "block text-2xl " +
                  (key === "overdue"
                    ? "text-coral"
                    : key === "today"
                      ? "text-amber"
                      : key === "upcoming"
                        ? "text-violet"
                        : "text-accent")
                }
              >
                {list(key).length}
              </strong>
            </Link>
          ))}
        </nav>
        <Card
          title={filters[selected]}
          subtitle={"Deadlines in " + zone + " · Today shows tasks still due today."}
        >
          {settings.members.length > 0 &&
            (records.length ? (
              <Editor options={settings} records={records} />
            ) : (
              <p>Open a contact, lead or deal to create a linked task.</p>
            ))}
          {!visible.length && <p className="text-muted py-5">No tasks in this view.</p>}
          <ul>
            {visible.map(({ task: t, bucket }) => {
              const key = t.dealId
                ? "deal:" + t.dealId
                : t.leadId
                  ? "lead:" + t.leadId
                  : "contact:" + t.contactId;
              return (
                <li key={t.id} className="border-border space-y-2 border-b py-5">
                  <div className={row}>
                    <h2 className="min-w-0 font-semibold">{t.title}</h2>
                    <Badge
                      tone={
                        t.priority === "URGENT" ? "coral" : t.priority === "HIGH" ? "amber" : "sky"
                      }
                    >
                      {t.priority}
                    </Badge>
                  </div>
                  <p className="text-sm">
                    <Badge tone={bucket === "overdue" ? "coral" : "mint"}>
                      {bucket === "closed" ? t.status : filters[bucket]}
                    </Badge>{" "}
                    {t.dueAt && timestamp(t.dueAt, zone)} ·{" "}
                    {t.assignee?.user.displayName ?? "Unassigned"} · {t.source}
                  </p>
                  {t.description && <p className="whitespace-pre-wrap">{t.description}</p>}
                  <div className={row}>
                    {labels.has(key) ? (
                      <Link className={link} href={"/" + key.replace(":", "s/")}>
                        {labels.get(key)}
                      </Link>
                    ) : (
                      <span>Record unavailable</span>
                    )}
                    {t.status === "OPEN" && canManage(ctx, t) && <Finish org={org} id={t.id} />}
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      </main>
    </AppShell>
  );
}
