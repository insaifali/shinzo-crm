import Link from "next/link";
import { can } from "@/core/permissions";
import { tenantDb } from "@/server/db";
import { timelinePage, type Target } from "@/lib/validation/work";
import { timeline } from "@/server/modules/tasks/service";
import { timestamp } from "@/server/modules/tasks/time";
import type { Ctx } from "@/server/modules/contacts/access";
import { Badge, Card } from "@/components/ui";
import { link, missing, row } from "../contacts/shared";
import { Editor } from "./controls";

export async function options(ctx: Ctx) {
  const org = ctx.organizationId,
    self = ctx.membershipId,
    db = tenantDb(org);
  const grant = ctx.grants.get("tasks.write");
  const filter =
    grant === "organization"
      ? {}
      : grant === "team" && ctx.teamId
        ? { teamId: ctx.teamId }
        : { id: self };
  const [company, users] = await Promise.all([
    db.organization.findUniqueOrThrow({ where: { id: org }, select: { timezone: true } }),
    grant && can(ctx.grants, "tasks.read")
      ? db.membership.findMany({
          where: { ...filter, status: "ACTIVE", user: { status: "ACTIVE" } },
          select: { id: true, user: { select: { displayName: true } } },
          orderBy: { user: { displayName: "asc" } },
        })
      : [],
  ]);
  return {
    org,
    self,
    zone: company.timezone,
    members: users.map((m) => ({ id: m.id, name: m.user.displayName })),
  };
}
export async function Timeline({
  ctx,
  target,
  recordId,
  searchParams,
}: {
  ctx: Ctx;
  target: Target;
  recordId: string;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const page = timelinePage.safeParse((await searchParams).page).data ?? 1;
  const [{ activities, writable }, settings] = await Promise.all([
    timeline(ctx, target, recordId, page).catch(missing),
    options(ctx),
  ]);
  const records = [{ key: target + ":" + recordId, label: target }];
  return (
    <div id="timeline" className="scroll-mt-24">
      <Card title="Timeline" subtitle={"Newest first · " + settings.zone} index={3}>
        <div className="space-y-3">
          {settings.members.length > 0 && <Editor options={settings} records={records} />}
          {writable && <Editor options={settings} records={records} log />}
          {!activities.length && <p>No activity on this page.</p>}
          <ol>
            {activities.slice(0, 10).map((a) => (
              <li key={a.id} className="border-border border-b py-4">
                <div className={row}>
                  <Badge
                    tone={
                      a.type === "CALL"
                        ? "mint"
                        : a.type === "NOTE"
                          ? "amber"
                          : a.type === "MEETING"
                            ? "violet"
                            : "sky"
                    }
                  >
                    {a.type.replaceAll("_", " ")}
                  </Badge>
                  <span className="text-muted text-xs">
                    {a.actor?.user.displayName ?? a.actorType} ·{" "}
                    {timestamp(a.occurredAt, settings.zone)}
                  </span>
                </div>
                <p className="mt-2 whitespace-pre-wrap">{a.summary}</p>
              </li>
            ))}
          </ol>
          <nav aria-label="Timeline pages" className={row}>
            {page > 1 && (
              <Link className={link} href={"?page=" + (page - 1) + "#timeline"}>
                ← Newer
              </Link>
            )}
            {activities.length > 10 && (
              <Link className={link} href={"?page=" + (page + 1) + "#timeline"}>
                Older →
              </Link>
            )}
          </nav>
        </div>
      </Card>
    </div>
  );
}
