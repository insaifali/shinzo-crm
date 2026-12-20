import { notFound } from "next/navigation";
import Link from "next/link";
import { AppShell, workspaceContext } from "@/components/shell/app-shell";
import { visibleNavigation } from "@/components/shell/nav";
import { Badge, EmptyState } from "@/components/ui";

export default async function ModulePage({ params }: { params: Promise<{ module: string }> }) {
  const ctx = await workspaceContext();
  const path = "/" + (await params).module;
  const item = visibleNavigation(ctx.grants).find((n) => n.href === path);
  if (!item) notFound();
  return (
    <AppShell ctx={ctx} active={item.label}>
      <main id="main" className="space-y-6">
        <h1 className="text-3xl font-semibold">{item.label}</h1>
        <div className="border-border bg-surface rounded-xl border p-5">
          <EmptyState title={item.label + " is coming in Phase " + item.phase}>
            <p>This workspace is ready for the next module.</p>
            <Link
              href="/dashboard"
              className="text-accent inline-block min-h-11 py-3 font-medium underline"
            >
              Return to dashboard
            </Link>
          </EmptyState>
        </div>
        <Badge tone={item.hue}>Phase {item.phase} preview</Badge>
      </main>
    </AppShell>
  );
}
