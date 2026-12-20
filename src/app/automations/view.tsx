import Link from "next/link";
import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { AppShell, workspaceContext } from "@/components/shell/app-shell";
import { Card, Badge } from "@/components/ui";
import { OPERATORS } from "@/core/automation";
import { TRIGGERS } from "@/lib/validation/automation";
import { tenantDb } from "@/server/db";
import { parseRule, templates } from "@/server/modules/automation/rules";
import { timestamp } from "@/server/modules/tasks/time";
import { link, row, wrap } from "../contacts/shared";
import { Editor, Command } from "./editor";

export default function Page() {
  return <Automation />;
}
export async function Automation({ exceptions = false }: { exceptions?: boolean }) {
  const ctx = await workspaceContext();
  if (ctx.grants.get("automation.manage") !== "organization") notFound();
  const org = ctx.organizationId,
    db = tenantDb(org);
  const [rules, runs, company] = await Promise.all([
    db.automationRule.findMany({ orderBy: { updatedAt: "desc" } }),
    db.automationRun.findMany({
      where: exceptions ? { status: { in: ["FAILED", "NEEDS_REVIEW"] } } : {},
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    db.organization.findUniqueOrThrow({ where: { id: org }, select: { timezone: true } }),
  ]);
  const props = { org, triggers: TRIGGERS, operators: OPERATORS };
  const summary = "text-accent cursor-pointer py-3 font-medium";
  return (
    <AppShell ctx={ctx} active="Automations">
      <main id="main" className={wrap}>
        <header className={row}>
          <h1 className="text-2xl font-bold">{exceptions ? "Exception center" : "Automations"}</h1>
          <Link className={link} href={exceptions ? "/automations" : "/automations/exceptions"}>
            {exceptions ? "Back to rules" : "Exception center →"}
          </Link>
        </header>
        {exceptions ? (
          <Exceptions org={org} grants={ctx.grants} />
        ) : (
          <>
            <Card
              title="Company rules"
              subtitle="New rules start disabled. Editing a rule replaces its version and cancels pending actions for the previous version."
            >
              <details>
                <summary className={summary}>+ New rule</summary>
                <Editor
                  {...props}
                  initial={{
                    name: "",
                    enabled: false,
                    trigger: "lead.created",
                    conditions: [],
                    actions: [{ type: "notify", recipient: "team.manager_id", title: "New lead" }],
                  }}
                  id={randomUUID()}
                  version={0}
                />
              </details>
              {rules.map((r) => {
                const parsed = parseRule(r);
                return (
                  <div key={r.id} className="border-border border-t py-3">
                    <div className={row}>
                      <div>
                        <Badge tone={r.enabled ? "mint" : "neutral"}>
                          {r.enabled ? "Enabled" : "Disabled"}
                        </Badge>{" "}
                        <strong>{r.name}</strong>
                        <p className="text-muted mt-2 text-sm">
                          {r.trigger} · v{r.version}
                        </p>
                      </div>
                      {r.enabled && <Command org={org} id={r.id} version={r.version} />}
                    </div>
                    {parsed.success ? (
                      <details>
                        <summary className={summary}>Edit and test</summary>
                        <Editor {...props} initial={parsed.data} id={r.id} version={r.version} />
                      </details>
                    ) : (
                      <p>Invalid rule. Disable and replace it.</p>
                    )}
                  </div>
                );
              })}
            </Card>
            <Card
              title="Built-in rules"
              subtitle="Open a template to test or save a copy. Templates alone never run."
              index={1}
            >
              <p className="text-muted mb-2 text-sm">
                Team manager falls back to a company admin. For replies, lead owner means the
                assigned conversation employee. Payment and report rules only send internal
                reminders. Future connectors must supply their events.
              </p>
              {templates.map((t) => (
                <details className="border-border border-t" key={t.trigger}>
                  <summary className={summary}>
                    {t.name} <Badge tone="violet">Template</Badge>
                  </summary>
                  <Editor {...props} initial={t} id={randomUUID()} version={0} />
                </details>
              ))}
            </Card>
          </>
        )}
        <Card
          index={2}
          title={exceptions ? "Failed actions" : "Run history"}
          subtitle={"Latest 50 actions · " + company.timezone}
        >
          {!runs.length && <p>{exceptions ? "No failed actions." : "No actions recorded yet."}</p>}
          {runs.map((run) => {
            const rule = rules.find((r) => r.id === run.ruleId);
            return (
              <div className="border-border space-y-2 border-b py-3" key={run.id}>
                <div className={row}>
                  <strong>
                    {rule?.name} · v{run.ruleVersion}
                  </strong>
                  <Badge
                    tone={
                      run.status === "SUCCEEDED"
                        ? "mint"
                        : run.status === "SKIPPED"
                          ? "sky"
                          : "amber"
                    }
                  >
                    {run.status.replaceAll("_", " ")}
                  </Badge>
                </div>
                <p className="text-muted text-sm">
                  {timestamp(run.createdAt, company.timezone)} · {run.retryCount} failed attempts ·{" "}
                  {run.errorCode?.replaceAll("_", " ") ?? "No error"}
                </p>
                {run.status === "NEEDS_REVIEW" &&
                  rule?.enabled &&
                  rule.version === run.ruleVersion &&
                  ["TRANSIENT", "NO_RECIPIENT"].includes(run.errorCode ?? "") && (
                    <Command org={org} id={run.id} />
                  )}
              </div>
            );
          })}
        </Card>
      </main>
    </AppShell>
  );
}
async function Exceptions({
  org,
  grants,
}: {
  org: string;
  grants: Awaited<ReturnType<typeof workspaceContext>>["grants"];
}) {
  const db = tenantDb(org);
  const [leads, conflicts, webhooks] = await Promise.all([
    grants.get("leads.read") === "organization" && grants.has("leads.assign")
      ? db.lead.count({
          where: { ownerId: null, status: { in: ["NEW", "CONTACTED", "QUALIFIED"] } },
        })
      : null,
    grants.get("contacts.merge") === "organization"
      ? db.identityConflict.count({ where: { status: "OPEN" } })
      : null,
    grants.get("integrations.manage") === "organization"
      ? db.webhookEvent.findMany({
          where: { processingStatus: { in: ["FAILED", "NEEDS_REVIEW"] } },
          orderBy: { receivedAt: "desc" },
          take: 50,
          select: { id: true, processingStatus: true, attempts: true, receivedAt: true },
        })
      : null,
  ]);
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        {leads !== null && (
          <Card title="Unassigned leads">
            <Link className={link} href="/leads/unassigned">
              {leads} waiting →
            </Link>
          </Card>
        )}
        {conflicts !== null && (
          <Card title="Identity conflicts">
            <Link className={link} href="/contacts/merge">
              {conflicts} to review →
            </Link>
          </Card>
        )}
      </div>
      {webhooks && (
        <Card
          title="Failed webhooks"
          subtitle="Provider events require a verified connector before replay."
        >
          {!webhooks.length
            ? "No failures."
            : webhooks.map((w) => (
                <p key={w.id}>
                  {w.receivedAt.toISOString()} · {w.processingStatus} · {w.attempts} attempts
                </p>
              ))}
        </Card>
      )}
    </>
  );
}
