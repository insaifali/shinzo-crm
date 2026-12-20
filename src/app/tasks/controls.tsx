"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Select, Textarea } from "@/components/ui";
import { save } from "./actions";
type Options = { org: string; zone: string; self: string; members: { id: string; name: string }[] };
export function Editor({
  options,
  records,
  log = false,
}: {
  options: Options;
  records: { key: string; label: string }[];
  log?: boolean;
}) {
  const { org, zone, members, self } = options;
  const router = useRouter();
  const [busy, start] = useTransition();
  const [message, set] = useState("");
  return (
    <details className="bg-surface-2 rounded-lg p-3">
      <summary className="text-accent cursor-pointer py-2 font-semibold">
        {log ? "Log a call, meeting or note" : "+ New task"}
      </summary>
      <form
        method="post"
        className="grid gap-3 py-3"
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const { record, ...values } = Object.fromEntries(new FormData(form));
          const [target, recordId] = String(record).split(":");
          set("");
          start(async () => {
            try {
              const result = await save(org, {
                ...values,
                op: log ? "log" : "create",
                requestId: crypto.randomUUID(),
                target,
                recordId,
              });
              set(result.message);
              if (!result.failed) {
                form.reset();
                if (log) router.replace(window.location.pathname + "#timeline", { scroll: false });
              }
            } catch {
              set("Unable to confirm. Refresh before retrying.");
            }
          });
        }}
      >
        {records.length === 1 ? (
          <input type="hidden" name="record" value={records[0]?.key} />
        ) : (
          <label>
            Linked record
            <Select name="record" required defaultValue="">
              <option disabled value="">
                Choose a record
              </option>
              {records.map((r) => (
                <option key={r.key} value={r.key}>
                  {r.label}
                </option>
              ))}
            </Select>
          </label>
        )}
        {log ? (
          <>
            <label>
              Activity
              <Select name="type">
                <option value="NOTE">Note</option>
                <option value="CALL">Call</option>
                <option value="MEETING">Meeting</option>
              </Select>
            </label>
            <label>
              Summary
              <Textarea required name="summary" maxLength={1000} />
            </label>
          </>
        ) : (
          <>
            <label>
              Task title
              <Input required name="title" maxLength={200} />
            </label>
            <label>
              Description (optional)
              <Textarea name="description" maxLength={5000} />
            </label>
            <div className="grid gap-3 lg:grid-cols-3">
              <label className="min-w-0">
                Due ({zone})<Input required type="datetime-local" name="due" />
              </label>
              <label>
                Priority
                <Select name="priority" defaultValue="NORMAL">
                  {["LOW", "NORMAL", "HIGH", "URGENT"].map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </Select>
              </label>
              <label>
                Assigned to
                <Select required name="assigneeId" defaultValue={self}>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </Select>
              </label>
            </div>
          </>
        )}
        <Button disabled={busy} type="submit">
          {busy ? "Saving…" : log ? "Log activity" : "Create task"}
        </Button>
        <span role="status">{message}</span>
      </form>
    </details>
  );
}
export function Finish({ org, id }: { org: string; id: string }) {
  const [busy, start] = useTransition();
  const [error, set] = useState("");
  return (
    <div className="flex flex-wrap gap-2">
      {(["complete", "cancel"] as const).map((op) => (
        <Button
          key={op}
          disabled={busy}
          variant={op === "complete" ? "primary" : "secondary"}
          onClick={() => {
            if (op === "cancel" && !confirm("Cancel this task?")) return;
            start(async () => {
              try {
                const result = await save(org, { op, id });
                set(result.failed ? result.message : "");
              } catch {
                set("Refresh to check task status.");
              }
            });
          }}
        >
          {op === "complete" ? "Complete" : "Cancel"}
        </Button>
      ))}
      <span role="alert">{error}</span>
    </div>
  );
}
