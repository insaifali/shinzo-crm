import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { can } from "@/core/permissions";
import { AppShell, workspaceContext } from "@/components/shell/app-shell";
import { pipeline } from "@/server/modules/deals/read";
import { revision } from "@/server/modules/deals/service";
import { Card, Input, Badge } from "@/components/ui";
import { missing, wrap, row, link } from "../../contacts/shared";
import { Editor } from "../forms";
export default async function Settings({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await workspaceContext();
  const parsed = z.strictObject({ pipeline: z.uuid().optional() }).safeParse(await searchParams);
  if (!can(ctx.grants, "org.settings.manage") || !parsed.success) notFound();
  const { current: p } = await pipeline(ctx, parsed.data.pipeline).catch(missing);
  const common = { pipelineId: p.id, revision: revision(p.stages) };
  return (
    <AppShell ctx={ctx} active="Deals">
      <main id="main" className={wrap}>
        <header className={row}>
          <h1 className="text-3xl font-semibold">Pipeline settings</h1>
          <Link href={"/deals?pipeline=" + p.id} className={link}>
            Back to {p.name}
          </Link>
        </header>
        <p>
          Save one stage at a time. Changing its position shifts the other stages. Won and lost keep
          their outcome types and probabilities.
        </p>
        <Card title="Add an open stage">
          <Editor org={ctx.organizationId} stage={common}>
            <label>
              Stage name
              <Input required name="name" maxLength={100} />
            </label>
            <label>
              Position
              <Input
                type="number"
                name="position"
                required
                min={1}
                max={p.stages.length + 1}
                defaultValue={p.stages.filter((s) => s.stageType === "OPEN").length + 1}
              />
            </label>
            <label>
              Probability (%)
              <Input
                name="probability"
                type="number"
                min={0}
                max={100}
                defaultValue={50}
                required
              />
            </label>
          </Editor>
        </Card>
        {p.stages.map((s, i) => (
          <Card
            key={s.id + common.revision}
            index={i + 1}
            title={s.sortOrder + " · " + s.name}
            aside={
              <Badge
                tone={s.stageType === "OPEN" ? "sky" : s.stageType === "WON" ? "green" : "coral"}
              >
                {s.stageType}
              </Badge>
            }
          >
            <Editor org={ctx.organizationId} stage={{ ...common, id: s.id }}>
              <label>
                Stage name
                <Input name="name" required maxLength={100} defaultValue={s.name} />
              </label>
              <label>
                Position
                <Input
                  type="number"
                  required
                  name="position"
                  min={1}
                  max={p.stages.length}
                  defaultValue={s.sortOrder}
                />
              </label>
              <label>
                Probability (%)
                <Input
                  name="probability"
                  type="number"
                  required
                  min={0}
                  max={100}
                  defaultValue={s.probability}
                  readOnly={s.stageType !== "OPEN"}
                />
              </label>
            </Editor>
          </Card>
        ))}
      </main>
    </AppShell>
  );
}
