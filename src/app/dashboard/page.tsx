import { AppShell, workspaceContext, reducedMotion } from "@/components/shell/app-shell";
import { Overview } from "@/components/overview";
import { Badge } from "@/components/ui";

export default async function Dashboard() {
  const ctx = await workspaceContext();
  const reduced = await reducedMotion(ctx.organizationId);
  return (
    <AppShell active="Dashboard" ctx={ctx}>
      <main id="main" className="space-y-6">
        <header>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-semibold tracking-tight">Dashboard</h1>
            <Badge tone="amber">Sample data</Badge>
          </div>
          <p className="text-muted mt-2 text-sm">
            Explore a sample week. These numbers and deals are fictional.
          </p>
        </header>
        <Overview reduced={reduced} />
      </main>
    </AppShell>
  );
}
