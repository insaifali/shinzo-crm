import { WebsiteForm } from "@/app/leads/controls";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell, workspaceContext } from "@/components/shell/app-shell";
import { can } from "@/core/permissions";
import {
  GROUP_INFO,
  buildWebhookUrl,
  type SettingGroup,
  type WebhookProvider,
} from "@/core/settings-registry";
import { Card, Badge } from "@/components/ui";
import { rawDb, tenantDb } from "@/server/db";
import { serverEnv } from "@/server/env";
import { channels, operator } from "@/server/settings-admin";
import { listOrganizationSettings, listPlatformSettings } from "@/server/settings";
import { storageReady } from "@/server/connections";
import { AppError } from "@/server/errors";
import { General, Holidays, Group, Suspend } from "./controls";
const groups = Object.keys(GROUP_INFO) as SettingGroup[];
export async function Settings({
  tab,
}: {
  tab: "General" | "Branding" | "Integrations" | "Platform";
}) {
  const admin =
    tab === "Platform"
      ? await operator().catch((e) => {
          if (e instanceof AppError) notFound();
          throw e;
        })
      : null;
  const ctx = admin ? null : await workspaceContext();
  const general = ctx && can(ctx.grants, "org.settings.manage");
  const integrations = ctx && can(ctx.grants, "integrations.manage");
  if (!admin && !(tab === "Integrations" ? integrations : general)) notFound();
  let body;
  if (admin) {
    // rawDb: platform directory, protected by operator() above.
    const rows = await rawDb().organization.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, slug: true, status: true },
    });
    body = (
      <>
        <Card
          title="Company accounts"
          aside={
            <Link className="text-accent underline" href="/account#create">
              Create company
            </Link>
          }
        >
          {rows.map((row) => (
            <div
              key={row.id}
              className="border-border flex flex-wrap items-center justify-between gap-2 border-t py-3"
            >
              <div>
                {row.name} · {row.slug} <Badge>{row.status}</Badge>
              </div>
              {row.status === "ACTIVE" && <Suspend id={row.id} name={row.name} />}
            </div>
          ))}
        </Card>
        {await Promise.all(
          groups
            .filter((g) => GROUP_INFO[g].scope === "platform")
            .map(async (g, i) => (
              <Group
                key={g}
                group={g}
                fields={await listPlatformSettings(admin, g)}
                scope="platform"
                index={i}
              />
            )),
        )}
      </>
    );
  } else if (ctx) {
    const scope = ctx.organizationId;
    const db = tenantDb(scope);
    if (tab === "General") {
      const [o, fields, holidays, storage] = await Promise.all([
        db.organization.findUniqueOrThrow({ where: { id: scope } }),
        listOrganizationSettings(ctx, "general"),
        db.holiday.findMany({ orderBy: { date: "asc" } }),
        storageReady(),
      ]);
      body = (
        <>
          <General
            scope={scope}
            storage={storage}
            hasLogo={!!(o.logoPng || o.logoUrl)}
            data={{
              version: o.updatedAt.toISOString(),
              legal: fields[0]?.display ?? "",
              name: o.name,
              timezone: o.timezone,
              defaultCurrency: o.defaultCurrency,
              countryCode: o.countryCode,
              workingDays: o.workingDays,
              businessStart: o.businessStart,
              businessEnd: o.businessEnd,
            }}
          />
          <Holidays
            scope={scope}
            rows={holidays.map((h) => ({ date: h.date.toISOString().slice(0, 10), name: h.name }))}
          />
        </>
      );
    } else {
      const hooks =
        tab === "Integrations"
          ? await db.integration.findMany({
              where: { externalAccountId: "default" },
              select: { provider: true, webhookKey: true },
            })
          : [];
      body = await Promise.all(
        groups
          .filter(
            (g) =>
              GROUP_INFO[g].scope === "organization" &&
              g !== "general" &&
              (g === "branding") === (tab === "Branding"),
          )
          .map(async (g, i) => {
            const p = g as WebhookProvider;
            const hook = hooks.find((h) => h.provider === channels[p]);
            const form =
              g === "website_form" ? hooks.find((h) => h.provider === "WEBSITE_FORM") : undefined;
            return (
              <div key={g}>
                <Group
                  key={g}
                  group={g}
                  index={i}
                  scope={scope}
                  fields={await listOrganizationSettings(ctx, g)}
                  url={hook ? buildWebhookUrl(serverEnv().APP_URL, p, hook.webhookKey) : undefined}
                />
                {g === "website_form" && (
                  <WebsiteForm
                    key={form?.webhookKey}
                    org={scope}
                    url={
                      form
                        ? new URL(
                            "/api/v1/forms/" + form.webhookKey,
                            serverEnv().APP_URL,
                          ).toString()
                        : undefined
                    }
                  />
                )}
              </div>
            );
          }),
      );
    }
  }
  const tabs = [
    ["General", "/settings", general],
    ["Branding", "/settings/branding", general],
    ["Team & roles", "/members", ctx && can(ctx.grants, "members.manage")],
    ["Integrations", "/settings/integrations", integrations],
    ["Platform", "/settings/platform", admin || ctx?.isPlatformAdmin],
    ["Account", "/account", admin],
  ] as const;
  const content = (
    <main id="main" className="mx-auto max-w-4xl space-y-5 p-3 break-words md:p-6">
      {admin && <p className="text-accent font-semibold">Shinzo CRM</p>}
      <h1 className="text-3xl font-semibold">Settings</h1>
      <nav aria-label="Settings" className="flex flex-wrap gap-1">
        {tabs.map(([label, path, show]) =>
          show ? (
            <Link
              key={path}
              href={path}
              aria-current={label === tab ? "page" : undefined}
              className={
                "press min-h-11 rounded-md px-3 py-3 text-sm font-medium " +
                (label === tab ? "bg-accent text-accent-on" : "bg-surface hover:bg-surface-2")
              }
            >
              {label}
            </Link>
          ) : null,
        )}
      </nav>
      {(admin || tab === "Integrations") && (
        <p className="text-muted text-sm">
          Save each field before testing. Connection results last until you leave this page. Webhook
          delivery will be available in the messaging and payment phases.
        </p>
      )}
      {body}
    </main>
  );
  return ctx ? (
    <AppShell ctx={ctx} active={tab === "Integrations" ? "Integrations" : "Settings"}>
      {content}
    </AppShell>
  ) : (
    content
  );
}
