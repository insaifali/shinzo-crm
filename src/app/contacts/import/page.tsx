import { AppShell } from "@/components/shell/app-shell";
import { Card } from "@/components/ui";
import { Heading, context, wrap } from "../shared";
import { Importer } from "../forms";
export default async function Import() {
  const ctx = await context("contacts.write");
  return (
    <AppShell ctx={ctx} active="Contacts">
      <main id="main" className={wrap}>
        <Heading title="Import contacts" />
        <Card
          title="Choose a file"
          subtitle="Map columns, review duplicates and confirm before saving."
        >
          <Importer org={ctx.organizationId} />
        </Card>
      </main>
    </AppShell>
  );
}
