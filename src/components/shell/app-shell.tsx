import { cache, type ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { companies, requireContext, type RequestContext } from "@/server/auth/context";
import { tenantDb } from "@/server/db";
import { AppError } from "@/server/errors";
import { readOrganizationSetting } from "@/server/settings";
import { can } from "@/core/permissions";
import { visibleNavigation } from "./nav";
import { Workspace } from "./workspace";
import { hueText } from "../ui";

export const reducedMotion = cache(
  async (id: string) => (await readOrganizationSetting(id, "brand.animations")) === "reduced",
);
export async function workspaceContext() {
  return requireContext().catch((error) => {
    if (error instanceof AppError) {
      if (
        error.status === 401 ||
        error.status === 409 ||
        error.code === "NO_ORGANIZATION" ||
        error.status === 404
      )
        redirect("/account");
      notFound();
    }
    throw error;
  });
}

export async function AppShell({
  ctx,
  active,
  children,
}: {
  ctx: RequestContext;
  active: string;
  children: ReactNode;
}) {
  const db = tenantDb(ctx.organizationId);
  const [options, member, alerts, motion] = await Promise.all([
    companies(ctx.userId),
    db.membership.findUnique({
      where: { id: ctx.membershipId, userId: ctx.userId, status: "ACTIVE" },
      select: { user: { select: { displayName: true } } },
    }),
    db.notification.findMany({
      where: { recipientId: ctx.membershipId },
      select: { id: true, title: true, readAt: true },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
    reducedMotion(ctx.organizationId),
  ]);
  const company = options.find((m) => m.organization.id === ctx.organizationId)?.organization;
  if (!member || !company) notFound();
  const links = visibleNavigation(ctx.grants).map(({ label, href, icon: Icon, hue }) => ({
    label,
    href,
    icon: (
      <Icon aria-hidden className={"size-5 shrink-0 " + (label === active ? "" : hueText[hue])} />
    ),
  }));
  return (
    <Workspace
      key={company.id}
      links={links}
      active={active}
      reduced={motion}
      company={{
        name: company.name,
        id: company.id,
        logo: company.logoPng
          ? "data:image/png;base64," + Buffer.from(company.logoPng).toString("base64")
          : company.logoUrl,
      }}
      choices={options.map(({ organization: { name, id } }) => ({ name, id }))}
      name={member.user.displayName}
      manage={can(ctx.grants, "members.manage")}
      setup={ctx.isPlatformAdmin && process.env.NODE_ENV === "development"}
      notices={alerts.map((a) => ({ id: a.id, title: a.title, unread: !a.readAt }))}
    >
      {children}
    </Workspace>
  );
}
