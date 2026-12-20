"use client";
import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button, Textarea } from "@/components/ui";
import type { Change } from "@/lib/validation/leads";
import { save } from "./actions";

export function LeadForm({
  org,
  command,
  label,
  children,
  warning,
  endpoint,
}: {
  org: string;
  command: Record<string, unknown>;
  label: string;
  children?: ReactNode;
  warning?: string;
  endpoint?: { id: string; op: Change["op"]; version: number };
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [result, set] = useState<{ message: string; failed?: boolean }>();
  return (
    <form
      method="post"
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (warning && !confirm(warning)) return;
        const form = e.currentTarget;
        const fields = Object.fromEntries([...new FormData(form)].filter(([, v]) => v !== ""));
        start(async () => {
          try {
            if (endpoint) {
              const response = await fetch("/api/v1/leads/" + endpoint.id + "/" + endpoint.op, {
                method: "POST",
                headers: { "content-type": "application/json", "x-workspace": org },
                body: JSON.stringify({ ...fields, version: endpoint.version }),
              });
              const data = await response.json();
              if (!response.ok) {
                set({ message: data.error?.message ?? "Reload and try again.", failed: true });
                return;
              }
              set({ message: "Saved" });
              router.refresh();
            } else {
              const r = await save(
                org,
                command.op ? { ...fields, ...command } : { lead: fields, ...command },
              );
              set(r);
              if (!r.failed) {
                form.reset();
                router.refresh();
              }
            }
          } catch {
            set({ message: "Reload to confirm the change before trying again.", failed: true });
          }
        });
      }}
    >
      <fieldset
        className={children ? "grid min-w-0 items-end gap-3 sm:grid-cols-2" : ""}
        disabled={busy}
      >
        {children}
        <Button variant={warning ? "danger" : "primary"} type="submit">
          {busy ? "Saving…" : label}
        </Button>
      </fieldset>
      <div role="status" className={result?.failed ? "text-coral" : "text-green"}>
        {result && <p className="animate-fade-up text-sm">{result.message}</p>}
      </div>
    </form>
  );
}
export function WebsiteForm({ org, url }: { org: string; url?: string }) {
  const [copied, set] = useState("");
  const html = `<form method="post" action="${url}">
  <label>Name <input name="name" required maxlength="200"></label>
  <label>Email <input name="email" type="email" required></label>
  <label>Phone <input name="phone" type="tel"></label>
  <label>Service <input name="serviceInterest" maxlength="200"></label>
  <label>Message <textarea name="message" required maxlength="5000"></textarea></label>
  <input hidden name="website" autocomplete="off" tabindex="-1">
  <label><input type="checkbox" name="consentToContact" value="true" required> Contact me about this inquiry</label>
  <label><input type="checkbox" name="marketingOptIn" value="true"> Send me marketing updates</label>
  <button type="submit">Send inquiry</button>
</form>`;
  return (
    <div className="bg-surface-2 mt-4 space-y-3 rounded-md p-4">
      <h3 className="font-semibold">Embed your inquiry form</h3>
      <p className="text-muted text-sm">
        Save the website’s HTTPS origin above. Use a publicly reachable HTTPS CRM address before
        publishing.
      </p>
      {url && (
        <>
          <Textarea
            aria-label="Website form HTML"
            rows={8}
            readOnly
            value={html}
            onFocus={(e) => e.target.select()}
          />
          <Button
            variant="secondary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(html);
                set("Copied");
              } catch {
                set("Select the HTML and copy manually");
              }
            }}
          >
            {copied || "Copy HTML"}
          </Button>
        </>
      )}
      <LeadForm
        org={org}
        command={{ op: "form", previous: url?.split("/").pop() ?? null }}
        label={url ? "Regenerate form URL" : "Enable website form"}
        warning={
          url ? "The previous form will stop working. Replace its HTML on your website." : undefined
        }
      />
    </div>
  );
}
