import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/shell/app-shell";
import { tenantDb } from "@/server/db";
import { canAccessRecord } from "@/core/permissions";
import { business, scope } from "@/server/modules/contacts/access";
import { id as uuid } from "@/lib/validation/common";
import { Card } from "@/components/ui";
import { Heading, context, missing, CompanyFields, link, wrap } from "../../contacts/shared";
import { Editor } from "../../contacts/forms";
export default async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  const ctx = await context();
  const org = ctx.organizationId;
  const db = tenantDb(org);
  const item = await business(db, ctx, id).catch(missing);
  const write = canAccessRecord(ctx.grants, "contacts.write", ctx, {
    ownerId: item.ownerId,
    ownerTeamId: item.owner?.teamId ?? null,
  });
  const key = { id, stamp: item.updatedAt.toISOString() };
  const contacts = await db.contact.findMany({
    where: { ...scope(ctx), archivedAt: null, companyId: id },
    orderBy: { firstName: "asc" },
  });
  return (
    <AppShell ctx={ctx} active="Companies">
      <main id="main" className={wrap} key={key.stamp}>
        <Heading title={item.name} company />
        <Card
          title={item.domain || "Business profile"}
          subtitle={"Owner · " + (item.owner?.user.displayName ?? "Unassigned")}
        >
          {write && (
            <Editor org={org} action={{ op: "editCompany", ...key }} label="Save company">
              <CompanyFields item={item} />
            </Editor>
          )}
        </Card>
        <Card title="People at this company" index={1}>
          {contacts.length
            ? contacts.map((c) => (
                <p key={c.id}>
                  <Link className={link} href={"/contacts/" + c.id}>
                    {c.firstName} {c.lastName}
                  </Link>{" "}
                  {c.jobTitle}
                </p>
              ))
            : "No visible contacts yet."}
        </Card>
        <Card title="Timeline" index={2}>
          Related activity will appear here in a later phase.
        </Card>
        {write && (
          <Editor
            org={org}
            action={{ op: "archiveCompany", ...key }}
            warning="Archive this company? Its contacts will remain in your directory."
            label="Archive company"
          />
        )}
      </main>
    </AppShell>
  );
}
