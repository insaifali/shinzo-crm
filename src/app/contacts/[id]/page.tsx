import { Timeline } from "../../tasks/timeline";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/shell/app-shell";
import { tenantDb } from "@/server/db";
import { canAccessRecord } from "@/core/permissions";
import { person, scope } from "@/server/modules/contacts/access";
import { id as uuid } from "@/lib/validation/common";
import { channels } from "@/lib/validation/people";
import { Card, Badge, Input, Select } from "@/components/ui";
import { Heading, context, missing, Profile, IdentityFields, link, row, wrap } from "../shared";
import { Editor } from "../forms";

export default async function Detail({
  params,
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  const ctx = await context();
  const org = ctx.organizationId;
  const db = tenantDb(org);
  const item = await person(db, ctx, id).catch(missing);
  const record = { ownerId: item.ownerId, ownerTeamId: item.owner?.teamId ?? null };
  const write = canAccessRecord(ctx.grants, "contacts.write", ctx, record);
  const key = { id, version: item.version };
  const [identities, prefs, company] = await Promise.all([
    db.contactIdentity.findMany({ where: { contactId: id } }),
    db.consentPreference.findMany({ where: { contactId: id } }),
    item.companyId
      ? db.company.findFirst({ where: { id: item.companyId, ...scope(ctx), archivedAt: null } })
      : null,
  ]);
  return (
    <AppShell ctx={ctx} active="Contacts">
      <main id="main" className={wrap} key={item.version}>
        <Heading title={[item.firstName, item.lastName].join(" ")} />
        <Card
          title={item.jobTitle || "Contact profile"}
          subtitle={"Owner · " + (item.owner?.user.displayName ?? "Unassigned")}
          aside={<Badge tone="sky">{item.lifecycleState}</Badge>}
        >
          <div className={row}>
            {company && (
              <Link className={link} href={"/companies/" + company.id}>
                {company.name}
              </Link>
            )}
            {canAccessRecord(ctx.grants, "contacts.merge", ctx, record) && (
              <Link className={link} href={"/contacts/merge?a=" + id}>
                Review a merge
              </Link>
            )}
          </div>
          <p>Preferred channel · {item.preferredChannel ?? "No preference"}</p>
          {write && (
            <details>
              <summary className="text-accent cursor-pointer py-3">Edit profile</summary>
              <Editor org={org} action={{ op: "edit", ...key }} label="Save profile">
                <Profile ctx={ctx} item={item} />
              </Editor>
            </details>
          )}
        </Card>
        <Card title="Contact details" index={1}>
          {identities.map((i) => (
            <p key={i.id} className="mb-3">
              <Badge tone={i.verified ? "mint" : "amber"}>
                {i.channel} · {i.verified ? "verified" : "unverified"}
              </Badge>{" "}
              {i.normalizedIdentifier}
            </p>
          ))}
          {write && (
            <details>
              <summary className="text-accent cursor-pointer py-3">Add email or number</summary>
              <Editor org={org} action={{ op: "identity", ...key }} label="Add details">
                <IdentityFields add />
              </Editor>
            </details>
          )}
        </Card>
        <Card
          title="Communication preferences"
          subtitle="A missing preference means consent is unknown."
          index={2}
        >
          {prefs.map((p) => (
            <div className="border-border border-t py-3" key={p.id}>
              {p.channel} · {p.purpose}{" "}
              <Badge tone={p.status === "WITHDRAWN" ? "coral" : "violet"}>{p.status}</Badge>{" "}
              {p.source}
            </div>
          ))}
          {write && (
            <Editor org={org} action={{ op: "consent", ...key }} label="Record preference">
              <label>
                Channel
                <Select name="channel">
                  {channels.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </Select>
              </label>
              <label>
                Purpose
                <Select name="purpose">
                  <option>MARKETING</option>
                  <option>TRANSACTIONAL</option>
                  <option>SERVICE_UPDATES</option>
                </Select>
              </label>
              <label>
                Consent
                <Select name="status">
                  <option>UNKNOWN</option>
                  <option>GRANTED</option>
                  <option>WITHDRAWN</option>
                </Select>
              </label>
              <label>
                Source
                <Input
                  required
                  name="source"
                  maxLength={200}
                  placeholder="Where was this recorded?"
                />
              </label>
            </Editor>
          )}
        </Card>
        <Timeline ctx={ctx} target="contact" recordId={id} searchParams={searchParams} />
        {write && (
          <Editor
            org={org}
            action={{ op: "archive", ...key }}
            warning="Archive this contact and hide it from the active directory?"
            label="Archive contact"
          />
        )}
      </main>
    </AppShell>
  );
}
