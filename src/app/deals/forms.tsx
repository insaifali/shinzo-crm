"use client";
import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button, Input } from "@/components/ui";
import { save } from "./actions";
import type { Item } from "@/server/modules/deals/read";

export async function post(org: string, d: Item, action: string, body: object) {
  const response = await fetch("/api/v1/deals/" + d.id + "/" + action, {
    method: "POST",
    headers: { "content-type": "application/json", "x-workspace": org },
    body: JSON.stringify({ ...body, version: d.version }),
  });
  if (!response.ok) {
    const data = await response.json();
    return {
      error: data.error?.message ?? "Reload and try again.",
      stale: response.status === 409,
    };
  }
  return {};
}
export function Editor({
  org,
  children,
  stage,
  create,
  deal,
}: {
  org: string;
  children: ReactNode;
  stage?: { id?: string; pipelineId: string; revision: string };
  create?: { requestId: string; pipelineId: string };
  deal?: Item;
}) {
  const [pending, start] = useTransition();
  const [message, set] = useState("");
  const router = useRouter();
  return (
    <form
      method="post"
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const data = Object.fromEntries([...new FormData(form)].filter(([, v]) => v !== ""));
        start(async () => {
          try {
            if (deal) {
              const result = await post(org, deal, "edit", data);
              if (result.error) {
                set(result.error);
                if (result.stale) router.refresh();
                return;
              }
            } else {
              const result = create
                ? await save(org, "create", {
                    requestId: create.requestId,
                    data: { ...data, pipelineId: create.pipelineId },
                  })
                : await save(org, "configure", { ...data, ...stage });
              if (result.error) {
                set(result.error);
                return;
              }
              if (result.href) {
                router.push(result.href);
                return;
              }
            }
            set("Saved");
            router.refresh();
          } catch {
            set("Reload to confirm your changes before retrying.");
          }
        });
      }}
    >
      <fieldset className="grid min-w-0 items-end gap-3 sm:grid-cols-2" disabled={pending}>
        {children}
        <Button type="submit">
          {pending
            ? "Saving…"
            : create
              ? "Create deal"
              : stage && !stage.id
                ? "Add stage"
                : "Save changes"}
        </Button>
      </fieldset>
      <div role="status" className="text-sm">
        {message}
      </div>
    </form>
  );
}
export function ValueFields({ deal, currency }: { deal?: Item; currency: string }) {
  return (
    <>
      <label>
        Title
        <Input name="title" required maxLength={200} defaultValue={deal?.title} />
      </label>
      <label>
        Deal value
        <Input
          name="value"
          inputMode="decimal"
          required
          placeholder="0.00"
          defaultValue={deal?.value}
        />
      </label>
      <label>
        Currency
        <Input name="currency" maxLength={3} required defaultValue={currency} />
      </label>
      <label>
        Expected close
        <Input name="expectedClose" type="date" defaultValue={deal?.date} />
      </label>
    </>
  );
}
