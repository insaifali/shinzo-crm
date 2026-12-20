import { ArrowUpRight, Inbox, ListChecks, SquareKanban, Users } from "lucide-react";
import type { CSSProperties } from "react";
import { AnimatedNumber } from "./animated-number";
import { Badge, Card, IconTile } from "./ui";
import { Tabs } from "./interactive";
import { SampleBoard } from "./sample-board";

const stats = [
  ["New leads", 24, "amber", Users, "+6"],
  ["Conversations", 38, "sky", Inbox, "+8"],
  ["Open deals", 16, "mint", SquareKanban, "+3"],
  ["Tasks done", 32, "pink", ListChecks, "+5"],
] as const;

export function Trend() {
  return (
    <Card
      title="New inquiries"
      subtitle="Last 7 days · Sample"
      aside={<Badge tone="green">↑ 12%</Badge>}
    >
      <div className="flex items-baseline gap-2">
        <strong className="text-3xl">
          <AnimatedNumber value={84} format="integer" />
        </strong>
        <span className="text-muted text-sm">inquiries this week</span>
      </div>
      <svg
        role="img"
        aria-label="Sample weekly inquiries, rising from 6 on Monday to 18 on Sunday"
        className="text-mint mt-3 h-36 w-full"
        viewBox="0 0 480 136"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="inquiry-fill" x1="0" x2="0" y1="0" y2="1">
            <stop stopColor="currentColor" stopOpacity=".36" />
            <stop offset="1" stopColor="currentColor" stopOpacity=".02" />
          </linearGradient>
        </defs>
        {[16, 52, 88, 124].map((y) => (
          <path key={y} d={`M0 ${y}H480`} stroke="var(--border)" strokeDasharray="4 5" />
        ))}
        <path
          d="M0 95 C40 95 40 60 80 60 S120 76 160 76 S200 32 240 32 S280 67 320 67 S360 43 400 43 S440 16 480 16 V136H0Z"
          fill="url(#inquiry-fill)"
        />
        <path
          d="M0 95 C40 95 40 60 80 60 S120 76 160 76 S200 32 240 32 S280 67 320 67 S360 43 400 43 S440 16 480 16"
          stroke="currentColor"
          strokeWidth="3"
          fill="none"
        />
      </svg>
      <div className="text-muted mt-2 flex justify-between text-xs">
        {"Mon Tue Wed Thu Fri Sat Sun".split(" ").map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
    </Card>
  );
}

export function Overview({ reduced = false }: { reduced?: boolean }) {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(([name, value, hue, Icon, change], i) => (
          <section
            key={name}
            style={{ "--i": i } as CSSProperties}
            className="lift stagger animate-fade-up border-border bg-surface shadow-card rounded-lg border p-4"
          >
            <div className="flex items-center justify-between">
              <IconTile hue={hue}>
                <Icon size={20} />
              </IconTile>
              <span className="text-green inline-flex items-center gap-1 text-xs font-semibold">
                <ArrowUpRight size={14} />
                {change}
              </span>
            </div>
            <div className="mt-4 text-3xl font-semibold">
              <AnimatedNumber value={value} />
            </div>
            <h2 className="text-muted mt-1 text-sm">{name}</h2>
          </section>
        ))}
      </div>
      <Tabs
        label="Dashboard preview"
        items={[
          {
            title: "Activity",
            content: (
              <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
                <Trend />
                <Card title="Lead sources" subtitle="Share of sample leads" index={1}>
                  <div className="space-y-5">
                    {[
                      ["Website", "bg-sky", 40],
                      ["WhatsApp", "bg-mint", 30],
                      ["Referrals", "bg-pink", 20],
                      ["Email", "bg-violet", 10],
                    ].map(([name, color, n]) => (
                      <div key={name}>
                        <div className="mb-2 flex justify-between text-sm">
                          <span>{name}</span>
                          <span className="num">{n}%</span>
                        </div>
                        <div className="bg-surface-3 h-2 rounded-full">
                          <div
                            className={"animate-scale-in h-full origin-left rounded-full " + color}
                            style={{ width: n + "%" }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>
            ),
          },
          { title: "Pipeline", content: <SampleBoard reduced={reduced} /> },
        ]}
      />
    </div>
  );
}
