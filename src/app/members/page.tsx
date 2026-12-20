import { notFound, redirect } from "next/navigation";
import { membersContext } from "@/server/auth/accounts";
import { AppShell } from "@/components/shell/app-shell";
import { tenantDb } from "@/server/db";
import { AppError } from "@/server/errors";
import { AccountForm } from "@/components/account-forms";
import { field, panel } from "@/components/company-header";

export default async function Members() {
  const ctx = await membersContext().catch((error) => {
    if (error instanceof AppError) {
      if (error.code === "SELECT_ORGANIZATION" || error.code === "NO_ORGANIZATION")
        redirect("/account");
      notFound();
    }
    throw error;
  });
  const db = tenantDb(ctx.organizationId);
  const [members, roles, teams, leads, deals, tasks, chats, contacts, customers] =
    await Promise.all([
      db.membership.findMany({
        select: {
          id: true,
          teamId: true,
          status: true,
          user: { select: { displayName: true, email: true } },
          roles: { select: { roleId: true } },
        },
        orderBy: { createdAt: "asc" },
      }),
      db.role.findMany({ orderBy: { name: "asc" } }),
      db.team.findMany({ orderBy: { name: "asc" } }),
      db.lead.count({
        where: { ownerId: null, status: { in: ["NEW", "CONTACTED", "QUALIFIED"] } },
      }),
      db.deal.count({ where: { ownerId: null, outcome: "OPEN" } }),
      db.task.count({ where: { assigneeId: null, status: "OPEN" } }),
      db.conversation.count({ where: { assignedUserId: null, status: { not: "RESOLVED" } } }),
      db.contact.count({ where: { ownerId: null, archivedAt: null } }),
      db.company.count({ where: { ownerId: null, archivedAt: null } }),
    ]);
  return (
    <AppShell ctx={ctx} active="Members">
      <main id="main" className="mx-auto max-w-5xl space-y-6">
        <h1 className="text-3xl font-semibold">Members</h1>
        <div className="grid gap-5 md:grid-cols-2">
          <section className={panel}>
            <h2 className="text-violet text-xl font-semibold">Invite a teammate</h2>
            <AccountForm action="invite" submit="Prepare invitation">
              <label>
                Email address
                <input className={field} name="email" type="email" required maxLength={320} />
              </label>
              <label>
                Initial role
                <select className={field} name="roleId" required defaultValue="">
                  <option value="" disabled>
                    Choose a role
                  </option>
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>
              <p className="text-muted">
                A new invitation replaces any earlier code for this address.
              </p>
            </AccountForm>
          </section>
          <section className={panel}>
            <h2 className="text-amber text-xl font-semibold">Reassignment queue</h2>
            <p className="text-muted text-sm">Open work and active records without an owner</p>
            <dl className="grid grid-cols-2 gap-2">
              {Object.entries({
                Leads: leads,
                Deals: deals,
                Tasks: tasks,
                Conversations: chats,
                Contacts: contacts,
                Companies: customers,
              }).map(([name, count]) => (
                <div className="bg-surface-2 rounded-md p-3" key={name}>
                  <dt className="text-sm">{name}</dt>
                  <dd className="num text-xl font-semibold">{count}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
        <ul className="grid gap-4">
          {members.map((m) => (
            <li className={panel} key={m.id}>
              <div className="flex flex-wrap justify-between gap-2">
                <div className="min-w-0 break-words">
                  <h2 className="font-semibold">
                    {m.user.displayName}
                    {ctx.membershipId === m.id ? " (you)" : ""}
                  </h2>
                  <p className="text-muted text-sm">{m.user.email}</p>
                </div>
                <span className={m.status === "ACTIVE" ? "text-green" : "text-muted"}>
                  {m.status}
                </span>
              </div>
              <p>
                {roles
                  .filter((r) => m.roles.some((link) => link.roleId === r.id))
                  .map((r) => r.name)
                  .join(", ")}{" "}
                · {teams.find((t) => t.id === m.teamId)?.name ?? "No team"}
              </p>
              {m.status === "ACTIVE" && m.id !== ctx.membershipId && (
                <details>
                  <summary className="text-accent cursor-pointer py-3 font-medium">
                    Manage access
                  </summary>
                  <AccountForm action="assign" submit="Save access">
                    <input type="hidden" name="membershipId" value={m.id} />
                    <fieldset>
                      <legend>Roles (choose at least one)</legend>
                      <div className="flex flex-wrap gap-x-5">
                        {roles.map((r) => (
                          <label className="flex min-h-11 items-center gap-2" key={r.id}>
                            <input
                              type="checkbox"
                              name="roleIds"
                              value={r.id}
                              defaultChecked={m.roles.some((link) => link.roleId === r.id)}
                            />
                            {r.name}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                    <label>
                      Team
                      <select name="teamId" className={field} defaultValue={m.teamId ?? ""}>
                        <option value="">No team</option>
                        {teams.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </AccountForm>
                  <hr className="border-border my-4" />
                  <AccountForm action="deactivate" submit="Deactivate member" danger>
                    <input type="hidden" name="membershipId" value={m.id} />
                  </AccountForm>
                </details>
              )}
            </li>
          ))}
        </ul>
      </main>
    </AppShell>
  );
}
