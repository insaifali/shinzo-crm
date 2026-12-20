import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { workspaceContext, AppShell } from "@/components/shell/app-shell";
import { can } from "@/core/permissions";
import { sources } from "@/lib/validation/leads";
import { tenantDb } from "@/server/db";
import { Card, Badge, Input, Select } from "@/components/ui";
import { wrap, row, link } from "../../contacts/shared";
import { LeadForm } from "../controls";
export default async function Routing() {
  const ctx = await workspaceContext();
  if (!can(ctx.grants, "org.settings.manage")) notFound();
  const org = ctx.organizationId;
  const db = tenantDb(org);
  const [rules, teams, origins] = await Promise.all([
    db.routingRule.findMany({
      include: { team: true, source: true },
      orderBy: [{ priority: "asc" }, { id: "asc" }],
    }),
    db.team.findMany(),
    db.leadSource.findMany({ where: { active: true } }),
  ]);
  return (
    <AppShell ctx={ctx} active="Leads">
      <main id="main" className={wrap}>
        <header className={row}>
          <h1 className="text-3xl font-semibold">Routing rules</h1>
          <Link className={link} href="/leads">
            All leads
          </Link>
        </header>
        <Card
          title="Add a rule"
          subtitle="An available owner keeps the contact. Otherwise the lowest priority number goes first. Leads with no eligible employee enter the unassigned queue."
        >
          <LeadForm
            org={org}
            command={{ op: "rule", requestId: randomUUID() }}
            label="Add routing rule"
          >
            <label>
              Rule name
              <Input required name="name" maxLength={100} />
            </label>
            <label>
              Priority number
              <Input type="number" name="priority" min={1} max={9999} defaultValue="100" required />
            </label>
            <label>
              Strategy
              <Select name="strategy">
                <option value="ROUND_ROBIN">Round robin</option>
                <option value="CAPACITY">Fewest open leads</option>
              </Select>
            </label>
            <label>
              Team
              <Select name="teamId">
                <option value="">All eligible employees</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              Source
              <Select name="sourceId">
                <option value="">Any source</option>
                {origins.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              Channel
              <Select name="channel">
                <option value="">Any channel</option>
                {sources.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
            </label>
            <label>
              Service interest
              <Input name="serviceInterest" maxLength={200} placeholder="Any service" />
            </label>
          </LeadForm>
        </Card>
        {rules.map((r, i) => (
          <Card
            key={r.id}
            index={i + 1}
            title={r.priority + " · " + r.name}
            aside={
              <Badge tone={r.enabled ? "green" : "neutral"}>
                {r.enabled ? "Active" : "Disabled"}
              </Badge>
            }
          >
            <p className="mb-3">
              {[
                r.strategy,
                r.team?.name ?? "All employees",
                r.source?.name,
                r.channel,
                r.serviceInterest,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <LeadForm
              org={org}
              command={{ op: "toggle", id: r.id, enabled: !r.enabled }}
              label={r.enabled ? "Disable" : "Enable"}
            />
          </Card>
        ))}
      </main>
    </AppShell>
  );
}
