import { Timeline } from "../../tasks/timeline";
import { notFound } from "next/navigation";
import Link from "next/link";
import { workspaceContext, AppShell } from "@/components/shell/app-shell";
import { canAccessRecord, type Capability } from "@/core/permissions";
import { id as uuid } from "@/lib/validation/common";
import { tenantDb } from "@/server/db";
import { detail, workers, assignable } from "@/server/modules/leads/service";
import { Card, Badge, Select, Textarea } from "@/components/ui";
import { wrap, row, link, missing } from "../../contacts/shared";
import { LeadForm } from "../controls";
export default async function Lead({
  params,
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  const ctx = await workspaceContext();
  const org = ctx.organizationId;
  const db = tenantDb(org);
  const lead = await detail(db, ctx, id).catch(missing);
  const allowed = (cap: Capability) =>
    canAccessRecord(ctx.grants, cap, ctx, {
      ownerId: lead.ownerId,
      ownerTeamId: lead.owner?.teamId ?? null,
    });
  const active = ["NEW", "CONTACTED", "QUALIFIED"].includes(lead.status);
  const assign = active && allowed("leads.assign");
  const members = assign
    ? (await workers(db, org)).filter((m) => assignable(ctx, m) && m.id !== lead.ownerId)
    : [];
  const key = { id, version: lead.version };
  const props = { org, command: {} };
  const conversation =
    lead.source.key === "website" && ctx.grants.has("messages.read")
      ? await db.conversation.findFirst({
          where: {
            contactId: lead.contactId,
            channel: "WEBSITE_FORM",
            ...(ctx.grants.get("messages.read") === "organization"
              ? {}
              : { assignedUserId: ctx.membershipId }),
          },
          orderBy: { lastMessageAt: "desc" },
          select: {
            messages: {
              where: { organizationId: org, direction: "INBOUND" },
              orderBy: { createdAt: "desc" },
              take: 1,
              select: { body: true },
            },
          },
        })
      : null;
  return (
    <AppShell ctx={ctx} active="Leads">
      <main id="main" className={wrap} key={lead.version}>
        <header className={row}>
          <h1 className="text-3xl font-semibold">
            {lead.contact.firstName} {lead.contact.lastName}
          </h1>
          <Link className={link} href="/leads">
            All leads
          </Link>
        </header>
        <Card
          title={lead.serviceInterest || "General inquiry"}
          subtitle={
            lead.source.name +
            " · " +
            lead.priority +
            " · " +
            lead.createdAt.toISOString().slice(0, 10)
          }
          aside={<Badge tone="amber">{lead.status}</Badge>}
        >
          <p>Owner · {lead.owner?.user.displayName ?? "Unassigned"}</p>
          {lead.campaign && <p>Campaign · {lead.campaign}</p>}
          {lead.budget && (
            <p>
              Budget · {lead.budgetCurrency} {lead.budget.toString()}
            </p>
          )}
          {lead.qualificationNotes && <p>Qualification notes · {lead.qualificationNotes}</p>}
          {lead.disqualifyReason && <p>Reason · {lead.disqualifyReason}</p>}
          {lead.deal && (
            <p className="text-green">
              Converted to deal ·{" "}
              <Link className={link} href={"/deals/" + lead.deal.id}>
                View deal
              </Link>
            </p>
          )}
          {canAccessRecord(ctx.grants, "contacts.read", ctx, {
            ownerId: lead.contact.ownerId,
            ownerTeamId: lead.contact.owner?.teamId ?? null,
          }) && (
            <Link className={link} href={"/contacts/" + lead.contactId}>
              View contact
            </Link>
          )}
        </Card>
        {conversation?.messages[0] && (
          <Card title="Latest website inquiry from this contact">
            <p className="whitespace-pre-wrap">{conversation.messages[0].body}</p>
          </Card>
        )}
        {assign && (
          <Card title="Assign an employee" index={1}>
            {members.length ? (
              <LeadForm {...props} endpoint={{ ...key, op: "assign" }} label="Assign">
                <label>
                  New owner
                  <Select name="ownerId" required>
                    <option value="">Choose an employee</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} · {m.openLeadCount} open
                      </option>
                    ))}
                  </Select>
                </label>
              </LeadForm>
            ) : (
              "No other eligible employees."
            )}
          </Card>
        )}
        {lead.status === "NEW" && allowed("leads.write") && (
          <LeadForm {...props} endpoint={{ ...key, op: "contacted" }} label="Mark contacted" />
        )}
        {active && allowed("leads.qualify") && (
          <Card
            title="Your decision"
            subtitle="Review the inquiry before choosing an outcome."
            index={2}
          >
            {lead.status !== "QUALIFIED" ? (
              <LeadForm {...props} endpoint={{ ...key, op: "qualify" }} label="Qualify lead">
                <label>
                  Notes
                  <Textarea name="notes" maxLength={5000} />
                </label>
              </LeadForm>
            ) : (
              allowed("deals.write") && (
                <LeadForm {...props} endpoint={{ ...key, op: "convert" }} label="Convert to deal" />
              )
            )}
            <details className="mt-4">
              <summary className="text-coral cursor-pointer py-3">Disqualify lead</summary>
              <LeadForm
                {...props}
                endpoint={{ ...key, op: "disqualify" }}
                label="Confirm disqualification"
                warning="Disqualify this lead?"
              >
                <label>
                  Reason
                  <Textarea required name="reason" minLength={3} maxLength={500} />
                </label>
              </LeadForm>
            </details>
          </Card>
        )}
        <Timeline ctx={ctx} target="lead" recordId={id} searchParams={searchParams} />
      </main>
    </AppShell>
  );
}
