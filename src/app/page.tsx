import { Database, KeyRound, Layers, Lock, ShieldCheck, Webhook } from "lucide-react";
import { headers } from "next/headers";
import type { CSSProperties } from "react";
import { AccentPicker } from "@/components/accent-picker";
import { AnimatedNumber } from "@/components/animated-number";
import { AppShell } from "@/components/shell/app-shell";
import { Badge, Card, type Hue, IconTile, StatusDot, hueText } from "@/components/ui";
import {
  CAPABILITIES,
  D,
  GROUP_INFO,
  SETTINGS,
  calculateQuote,
  formatMoney,
  openPipelineByCurrency,
  type QuoteLineInput,
  weightedPipelineByCurrency,
} from "@/core";
import { configurationStatus } from "@/server/env";
import { logger } from "@/server/logger";

export const dynamic = "force-dynamic";

/** SAMPLE data only — the worked example from SYSTEM.md §6.2, calculated by src/core/pricing.ts. */
const sampleLines: QuoteLineInput[] = [
  {
    description: "Social media management (monthly)",
    quantity: "3",
    unitPrice: "45000",
    catalogUnitPrice: "45000",
    discountType: "PERCENT",
    discountValue: "10",
    taxRatePercent: "18",
  },
  {
    description: "Content photo shoot",
    quantity: "1",
    unitPrice: "25000",
    catalogUnitPrice: "25000",
    discountType: "NONE",
    discountValue: "0",
    taxRatePercent: "18",
  },
];

/** SAMPLE pipeline (fictional companies) to preview the Kanban style from reference 02. */
const sampleStages: Array<{
  name: string;
  hue: Hue;
  probability: number;
  deals: Array<{ title: string; company: string; value: string; flag?: "overdue" | "won" }>;
}> = [
  {
    name: "Discovery",
    hue: "sky",
    probability: 10,
    deals: [
      { title: "Menu photo shoot", company: "Lotus Café", value: "25000" },
      { title: "Brand refresh", company: "Kandy Spice Co.", value: "120000" },
    ],
  },
  {
    name: "Quotation sent",
    hue: "violet",
    probability: 50,
    deals: [
      {
        title: "Social media — 3 months",
        company: "John's Restaurant",
        value: "172870",
        flag: "overdue",
      },
    ],
  },
  {
    name: "Negotiation",
    hue: "amber",
    probability: 70,
    deals: [{ title: "Ads campaign", company: "Ceylon Tours", value: "90000" }],
  },
  {
    name: "Closed won",
    hue: "green",
    probability: 100,
    deals: [{ title: "Landing page", company: "Galle Surf School", value: "60000", flag: "won" }],
  },
];

async function loadCompany(configured: boolean) {
  if (!configured) return { db: { ok: null as boolean | null, note: "Phase 1" }, company: null };
  try {
    const { rawDb } = await import("@/server/db");
    // rawDb: setup page only (no sign-in yet). Phase 4 replaces this page and uses the signed-in user's company.
    const db = rawDb();
    await Promise.race([
      db.$queryRaw`SELECT 1`,
      new Promise((_, r) => setTimeout(() => r(new Error("timeout")), 4000)),
    ]);
    const company = await db.organization
      .findFirst({ select: { name: true, logoUrl: true }, orderBy: { createdAt: "asc" } })
      .catch(() => null); // tables don't exist until Phase 1's migration
    return {
      db: { ok: true, note: company ? "Connected" : "Connected — run migrations" },
      company,
    };
  } catch (error) {
    logger.warn("setup.db_check_failed", { error });
    return { db: { ok: false, note: "Could not connect — see terminal" }, company: null };
  }
}

export default async function SetupPage() {
  const config = configurationStatus();
  const { db, company } = await loadCompany(config.database);
  const cspActive = Boolean((await headers()).get("content-security-policy"));
  const nodeMajor = Number(process.versions.node.split(".")[0]);
  const quote = calculateQuote(sampleLines, "LKR");
  const { Prisma } = await import("@/generated/prisma/client");
  const tableCount = Object.keys(Prisma.ModelName).length;

  const pipelineDeals = sampleStages.flatMap((s) =>
    s.deals.map((d) => ({
      outcome: s.name === "Closed won" ? ("WON" as const) : ("OPEN" as const),
      value: new D(d.value),
      currency: "LKR",
      probability: s.probability,
    })),
  );
  const openTotal = openPipelineByCurrency(pipelineDeals).LKR ?? new D(0);
  const weighted = weightedPipelineByCurrency(pipelineDeals).LKR ?? new D(0);
  const stageWeights = sampleStages.map((s) => ({
    ...s,
    weighted: s.deals.reduce(
      (acc, d) => acc.plus(new D(d.value).times(s.probability).dividedBy(100)),
      new D(0),
    ),
  }));
  const maxWeight = Math.max(...stageWeights.map((s) => s.weighted.toNumber()), 1);

  const kpis: Array<{
    label: string;
    value: number;
    hue: Hue;
    icon: React.ReactNode;
    note: string;
  }> = [
    {
      label: "Database tables",
      value: tableCount,
      hue: "amber",
      icon: <Database className="size-5" />,
      note: "ready to migrate",
    },
    {
      label: "Configurable settings",
      value: SETTINGS.length,
      hue: "sky",
      icon: <KeyRound className="size-5" />,
      note: "API keys & webhooks in Settings",
    },
    {
      label: "Permissions",
      value: CAPABILITIES.length,
      hue: "pink",
      icon: <Lock className="size-5" />,
      note: "checked on the server",
    },
    {
      label: "Build phases",
      value: 19,
      hue: "violet",
      icon: <Layers className="size-5" />,
      note: "one at a time",
    },
  ];

  const checks: Array<{ label: string; ok: boolean | null; note: string }> = [
    { label: "Node.js", ok: nodeMajor >= 22, note: `v${process.versions.node}` },
    { label: "Security headers", ok: cspActive, note: cspActive ? "CSP nonce active" : "Missing" },
    { label: "Database", ok: db.ok, note: db.note },
    {
      label: "Migrations URL",
      ok: config.migrations || null,
      note: config.migrations ? "Set" : "Phase 1",
    },
    {
      label: "Sign-in (Clerk)",
      ok: config.auth || null,
      note: config.auth ? "Keys set" : "Phase 3",
    },
    {
      label: "Encryption key",
      ok: config.encryption || null,
      note: config.encryption ? "Set" : "Phase 3",
    },
  ];

  const groupHues: Hue[] = ["sky", "amber", "violet", "pink", "mint", "coral", "green"];

  return (
    <AppShell
      companyName={company?.name ?? "Your company"}
      logoUrl={company?.logoUrl}
      active="Dashboard"
      previewOnly
    >
      <main id="main" className="mx-auto max-w-7xl space-y-6">
        <section className="animate-fade-up flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="mb-2 flex flex-wrap gap-2">
              <Badge tone="accent">Phase 0 · starter</Badge>
              <Badge tone="amber">Sample data</Badge>
            </div>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Setup is running</h1>
            <p className="text-muted mt-1 max-w-2xl">
              Shinzo CRM is installed. Open Claude in VS Code and paste the kickoff prompt from{" "}
              <code className="num bg-surface-2 rounded-sm px-1.5 text-sm">docs/PROMPTS.md</code>.
            </p>
          </div>
        </section>

        {/* KPI tiles — reference 01 "Today's Sales" */}
        <section aria-label="Project at a glance" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {kpis.map((k, i) => (
            <div
              key={k.label}
              style={{ "--i": i } as CSSProperties}
              className="lift stagger animate-fade-up border-border bg-surface shadow-card rounded-lg border p-4"
            >
              <IconTile hue={k.hue}>{k.icon}</IconTile>
              <p className="mt-3 text-3xl font-semibold tracking-tight">
                <AnimatedNumber value={k.value} format="integer" />
              </p>
              <p className="text-sm font-medium">{k.label}</p>
              <p className={`text-xs ${hueText[k.hue]}`}>{k.note}</p>
            </div>
          ))}
        </section>

        {/* Pipeline preview — reference 02 */}
        <Card
          index={4}
          title="Pipeline preview"
          subtitle={`${formatMoney(openTotal, "LKR")} open · ${sampleStages.reduce((n, s) => n + s.deals.length, 0)} deals`}
          aside={<Badge tone="amber">Sample</Badge>}
        >
          <div className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2">
            {sampleStages.map((stage, si) => {
              const total = stage.deals.reduce((a, d) => a.plus(d.value), new D(0));
              return (
                <div
                  key={stage.name}
                  className="bg-surface-2 w-64 shrink-0 snap-start rounded-md p-3"
                >
                  <div className="mb-3 flex items-center gap-2">
                    <span className={`size-2.5 rounded-full bg-current ${hueText[stage.hue]}`} />
                    <h3 className="text-sm font-semibold">{stage.name}</h3>
                  </div>
                  <p className="num text-muted mb-3 text-xs">
                    {formatMoney(total, "LKR")} · {stage.deals.length} deal
                    {stage.deals.length > 1 ? "s" : ""}
                  </p>
                  <ul className="space-y-2">
                    {stage.deals.map((d, di) => (
                      <li
                        key={d.title}
                        style={{ "--i": si * 2 + di + 5 } as CSSProperties}
                        className={`lift stagger animate-scale-in border-border rounded-md border p-3 ${
                          d.flag === "won"
                            ? "bg-green-soft"
                            : d.flag === "overdue"
                              ? "bg-coral-soft"
                              : "bg-surface"
                        }`}
                      >
                        <p className="text-sm font-medium">{d.title}</p>
                        <p className="text-muted text-xs">{d.company}</p>
                        <div className="mt-2 flex items-center justify-between">
                          <span className="num text-xs">{formatMoney(d.value, "LKR")}</span>
                          {d.flag === "won" ? <Badge tone="green">Won</Badge> : null}
                          {d.flag === "overdue" ? <Badge tone="coral">Follow-up due</Badge> : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </Card>

        <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <Card
            index={6}
            title="Core logic check"
            subtitle="John's quotation, calculated by src/core/pricing.ts"
            aside={<Badge tone="amber">Sample</Badge>}
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[24rem] text-sm">
                <caption className="sr-only">Sample quotation lines</caption>
                <thead>
                  <tr className="border-border text-muted border-b text-left text-xs">
                    <th scope="col" className="py-2 pr-2 font-medium">
                      Item
                    </th>
                    <th scope="col" className="py-2 pr-2 text-right font-medium">
                      Qty
                    </th>
                    <th scope="col" className="py-2 pr-2 text-right font-medium">
                      Discount
                    </th>
                    <th scope="col" className="py-2 text-right font-medium">
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {quote.lines.map((l) => (
                    <tr key={l.description} className="border-border border-b">
                      <td className="py-2.5 pr-2">{l.description}</td>
                      <td className="num py-2.5 pr-2 text-right">{l.quantity.toString()}</td>
                      <td className="num text-coral py-2.5 pr-2 text-right">
                        −{formatMoney(l.lineDiscount, "LKR")}
                      </td>
                      <td className="num py-2.5 text-right">{formatMoney(l.lineTotal, "LKR")}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={3} className="text-muted pt-3 pr-3 text-right">
                      VAT (sample 18%)
                    </td>
                    <td className="num pt-3 text-right">{formatMoney(quote.taxTotal, "LKR")}</td>
                  </tr>
                  <tr>
                    <td colSpan={3} className="pt-1 pr-3 text-right font-semibold">
                      Total
                    </td>
                    <td className="num text-accent pt-1 text-right text-lg font-semibold">
                      {formatMoney(quote.total, "LKR")}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </Card>

          <Card
            index={7}
            title="Weighted pipeline"
            subtitle={`${formatMoney(weighted, "LKR")} — an estimate`}
          >
            <div
              className="flex h-44 items-end gap-3"
              role="img"
              aria-label="Bar chart of weighted value per stage (sample)"
            >
              {stageWeights.map((s, i) => (
                <div key={s.name} className="flex h-full flex-1 flex-col justify-end gap-2">
                  <div className="bg-surface-2 relative flex-1 overflow-hidden rounded-md">
                    <div
                      style={
                        {
                          height: `${Math.max(6, (s.weighted.toNumber() / maxWeight) * 100)}%`,
                          "--i": i,
                        } as CSSProperties
                      }
                      className={`stagger animate-grow-y absolute inset-x-0 bottom-0 origin-bottom rounded-md bg-current ${hueText[s.hue]}`}
                    />
                  </div>
                  <span className="text-muted truncate text-center text-[11px]">{s.name}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card index={8} title="Environment" subtitle="Bootstrap values only · never shown">
            <ul className="divide-border divide-y">
              {checks.map((c) => (
                <li
                  key={c.label}
                  className="flex items-center justify-between gap-3 py-2.5 text-sm"
                >
                  <span className="flex items-center gap-2.5">
                    <StatusDot ok={c.ok} />
                    {c.label}
                  </span>
                  <span className="text-muted text-right">{c.note}</span>
                </li>
              ))}
            </ul>
          </Card>

          <Card
            index={10}
            title="Make it yours"
            subtitle="Accent colour preview (saved in Settings → Branding later)"
            aside={<ShieldCheck aria-hidden className="text-green size-5" />}
          >
            <AccentPicker />
            <p className="text-muted mt-4 mb-2 text-xs font-medium">Lead status</p>
            <div className="mb-3 flex flex-wrap gap-1.5">
              <Badge tone="sky">New</Badge>
              <Badge tone="violet">Contacted</Badge>
              <Badge tone="mint">Qualified</Badge>
              <Badge>Disqualified</Badge>
              <Badge tone="green">Converted</Badge>
            </div>
            <p className="text-muted mb-2 text-xs font-medium">Message delivery</p>
            <div className="flex flex-wrap gap-1.5">
              <Badge>Queued</Badge>
              <Badge tone="sky">Submitted</Badge>
              <Badge tone="green">Delivered</Badge>
              <Badge tone="mint">Read</Badge>
              <Badge tone="coral">Failed</Badge>
              <Badge tone="amber">Uncertain</Badge>
            </div>
          </Card>
        </div>

        <Card
          index={9}
          title="Settings center"
          subtitle="API keys, webhooks & connections — Phase 5"
          aside={<Webhook aria-hidden className="text-sky size-5" />}
        >
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {Object.entries(GROUP_INFO).map(([group, info], i) => (
              <li
                key={group}
                className="bg-surface-2 flex items-center gap-2 rounded-md px-2.5 py-2 text-sm"
              >
                <span
                  className={`size-2 shrink-0 rounded-full bg-current ${hueText[groupHues[i % groupHues.length]!]}`}
                />
                <span className="truncate">{info.title}</span>
                {info.scope === "platform" ? (
                  <span className="text-muted ml-auto text-[10px]">Platform</span>
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
      </main>
    </AppShell>
  );
}
