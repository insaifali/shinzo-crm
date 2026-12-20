import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { AppShell } from "@/components/shell/app-shell";
import { tenantDb } from "@/server/db";
import { scope } from "@/server/modules/contacts/access";
import { Card, Select, Button, Badge } from "@/components/ui";
import { Heading, context, link, wrap } from "../shared";
import { Editor } from "../forms";
import type { Query } from "../directory";
export default async function Merge({ searchParams }: { searchParams: Query }) {
  const ctx = await context("contacts.merge");
  const org = ctx.organizationId;
  const db = tenantDb(org);
  const params = z
    .strictObject({ a: z.uuid().optional(), b: z.uuid().optional() })
    .safeParse(await searchParams);
  if (!params.success) notFound();
  const { a, b } = params.data;
  const people = await db.contact.findMany({
    where: { archivedAt: null, AND: [scope(ctx), scope(ctx, "contacts.merge")] },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      version: true,
      jobTitle: true,
      lifecycleState: true,
      identities: { where: { organizationId: org }, select: { normalizedIdentifier: true } },
    },
    orderBy: { firstName: "asc" },
  });
  const byId = new Map(people.map((p) => [p.id, p]));
  const first = a ? byId.get(a) : null;
  const second = b ? byId.get(b) : null;
  if ((a && !first) || (b && !second)) notFound();
  const reviews = (
    await db.identityConflict.findMany({
      where: { status: "OPEN" },
      select: { id: true, candidateIds: true },
    })
  ).filter((r) => r.candidateIds.every((id) => byId.has(id)));
  const name = (p: (typeof people)[number]) =>
    [p.firstName, p.lastName, p.identities[0]?.normalizedIdentifier].filter(Boolean).join(" · ");
  return (
    <AppShell ctx={ctx} active="Contacts">
      <main id="main" className={wrap}>
        <Heading title="Merge review" />
        <Card
          title="Conflicting identities"
          aside={<Badge tone="amber">{reviews.length} open</Badge>}
        >
          {reviews.length
            ? reviews.map((r) => (
                <div key={r.id} className="border-border border-t py-3">
                  <Link
                    className={link}
                    href={"/contacts/merge?a=" + r.candidateIds[0] + "&b=" + r.candidateIds[1]}
                  >
                    {r.candidateIds.map((id) => name(byId.get(id)!)).join(" / ")}
                  </Link>
                  <Editor
                    org={org}
                    action={{ op: "separate", id: r.id, candidates: r.candidateIds }}
                    label="Keep separate"
                    warning="Close this review without merging the contacts?"
                  />
                </div>
              ))
            : "No conflicts to review."}
        </Card>
        <Card title="Compare two contacts">
          <form key={[a, b].join()} className="grid gap-3 sm:grid-cols-2">
            {["a", "b"].map((key, i) => (
              <label key={key}>
                Contact {i + 1}
                <Select name={key} defaultValue={(i ? b : a) ?? ""} required>
                  <option value="">Choose a contact</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {name(p)}
                    </option>
                  ))}
                </Select>
              </label>
            ))}
            <Button type="submit" variant="secondary">
              Compare
            </Button>
          </form>
        </Card>
        {first &&
          second &&
          (a === b ? (
            <p>Choose two different contacts.</p>
          ) : (
            <Card
              title="Choose the profile to keep"
              subtitle="The selected profile keeps its name, company and owner. Contact details and linked work move across. The more restrictive consent wins."
            >
              <Editor
                org={org}
                action={{
                  op: "merge",
                  id: first.id,
                  version: first.version,
                  other: second.id,
                  otherVersion: second.version,
                }}
                label="Merge contacts"
                warning="Archive the other contact and move its linked work? This cannot be undone here."
              >
                {[first, second].map((p) => (
                  <label key={p.id} className="bg-surface-2 rounded-md p-4">
                    <input required type="radio" name="keep" value={p.id} /> Keep {p.firstName}{" "}
                    {p.lastName}
                    <span className="block">
                      {p.jobTitle} · {p.lifecycleState}
                    </span>
                    {p.identities.map((i) => (
                      <span className="block" key={i.normalizedIdentifier}>
                        {i.normalizedIdentifier}
                      </span>
                    ))}
                    <Link className={link} href={"/contacts/" + p.id}>
                      View profile
                    </Link>
                  </label>
                ))}
              </Editor>
            </Card>
          ))}
      </main>
    </AppShell>
  );
}
