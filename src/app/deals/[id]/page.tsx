import Link from "next/link";
import { notFound } from "next/navigation";
import { can } from "@/core/permissions";
import { formatMoney } from "@/core/money";
import { id as uuid } from "@/lib/validation/common";
import { deals, pipeline } from "@/server/modules/deals/read";
import { tenantDb } from "@/server/db";
import { AppShell, workspaceContext } from "@/components/shell/app-shell";
import { Badge, Card } from "@/components/ui";
import { missing, wrap, row, link } from "../../contacts/shared";
import { Editor, ValueFields } from "../forms";
import { Board } from "../board";
export default async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await workspaceContext();
  const { id } = await params;
  if (!uuid.safeParse(id).success || !can(ctx.grants, "deals.read")) notFound();
  const { items } = await deals(ctx, { view: "board", q: "", outcome: "" }, undefined, id);
  const d = items[0];
  if (!d) notFound();
  const org = ctx.organizationId;
  const [{ current }, history] = await Promise.all([
    pipeline(ctx, d.pipelineId).catch(missing),
    tenantDb(org).dealStageHistory.findMany({
      where: { dealId: id },
      orderBy: { changedAt: "desc" },
      include: { changedBy: { select: { user: { select: { displayName: true } } } } },
    }),
  ]);
  const names = new Map(current.stages.map((s) => [s.id, s.name]));
  return (
    <AppShell ctx={ctx} active="Deals">
      <main id="main" className={wrap}>
        <header className={row}>
          <h1 className="text-3xl font-semibold">{d.title}</h1>
          <Link className={link} href={"/deals?pipeline=" + current.id}>
            Back to {current.name}
          </Link>
        </header>
        <Card
          title={names.get(d.stageId) ?? current.name}
          aside={
            <Badge tone={d.outcome === "WON" ? "green" : d.outcome === "LOST" ? "coral" : "amber"}>
              {d.outcome}
            </Badge>
          }
        >
          <div className="mb-4 space-y-2">
            <p className="text-accent num text-2xl font-semibold">
              {formatMoney(d.value, d.currency)} · {d.currency}
            </p>
            <p>{[d.contact, d.company].filter(Boolean).join(" · ")}</p>
            <p>Owner · {d.owner}</p>
            <p>Expected close · {d.date ?? "Not set"}</p>
            {d.explanation && (
              <p>
                {d.outcome === "WON" ? "Evidence" : "Loss reason"} · {d.explanation}
              </p>
            )}
          </div>
          <Board org={org} items={items} stages={current.stages} view="detail" reduced />
          {d.outcome === "OPEN" && d.move && (
            <details key={d.version}>
              <summary className="text-accent cursor-pointer py-3">Edit deal</summary>
              <Editor org={org} deal={d}>
                <ValueFields currency={d.currency} deal={d} />
              </Editor>
            </details>
          )}
        </Card>
        <Card title="Stage history" index={1}>
          {history.length
            ? history.map((h) => (
                <div key={h.id} className="border-border border-t py-3">
                  <p>
                    {h.previousStageId ? names.get(h.previousStageId) : "Created"} →{" "}
                    {names.get(h.nextStageId)}
                  </p>
                  <p className="text-muted text-sm">
                    {h.changedBy?.user.displayName ?? "System"} ·{" "}
                    {h.changedAt.toISOString().slice(0, 16).replace("T", " ")} UTC
                  </p>
                </div>
              ))
            : "No moves recorded yet."}
        </Card>
        <Card title="Activities" index={2}>
          {d.activities.length
            ? d.activities.map((a) => (
                <p key={a.id}>
                  {a.date} · {a.text}
                </p>
              ))
            : "No activity logged yet. The full timeline arrives in Phase 9."}
        </Card>
      </main>
    </AppShell>
  );
}
