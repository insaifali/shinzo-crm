"use client";
import { useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Input, Select, Table, Badge } from "@/components/ui";
import { columns } from "@/lib/validation/people";
import { submit, type Outcome } from "./actions";

function useSubmit(org: string) {
  const [pending, start] = useTransition();
  const [result, set] = useState<Outcome>();
  const router = useRouter();
  function run(data: unknown, done?: (result: Outcome) => void) {
    set(undefined);
    start(async () => {
      try {
        const r = await submit(org, data);
        set(r);
        if (r.href) {
          router.push(r.href);
          router.refresh();
        }
        done?.(r);
      } catch {
        set({ message: "Could not confirm the change. Reload before retrying.", status: 500 });
      }
    });
  }
  return {
    pending,
    run,
    feedback: (
      <div role="status" className={result?.status ? "text-coral" : "text-accent"}>
        {pending
          ? "Working…"
          : result && (
              <p className="animate-fade-up">
                {result.message}{" "}
                {result.open && (
                  <Link className="underline" href={"/contacts/" + result.open}>
                    Open existing contact
                  </Link>
                )}
              </p>
            )}
      </div>
    ),
  };
}
export function Editor({
  org,
  action,
  label,
  warning,
  children,
}: {
  org: string;
  action: Record<string, string | number | string[]>;
  label: string;
  warning?: string;
  children?: ReactNode;
}) {
  const { pending, run, feedback } = useSubmit(org);
  return (
    <form
      method="post"
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (warning && !confirm(warning)) return;
        const fields = Object.fromEntries(
          [...new FormData(e.currentTarget)].filter(([, v]) => v !== ""),
        );
        run({ ...fields, ...action });
      }}
    >
      <fieldset className="grid min-w-0 items-end gap-3 sm:grid-cols-2" disabled={pending}>
        {children}
        <Button type="submit" variant={warning ? "danger" : "primary"}>
          {label}
        </Button>
      </fieldset>
      {feedback}
    </form>
  );
}
export function Importer({ org }: { org: string }) {
  const { pending, run, feedback } = useSubmit(org);
  const [csv, setCsv] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [mapping, map] = useState<Record<string, number>>({});
  const [rows, show] = useState<Outcome["preview"]>();
  const [error, setError] = useState("");
  const ready = rows?.flatMap((r, i) => (r.ready ? [i] : [])) ?? [];
  return (
    <div className="space-y-5">
      <label>
        UTF-8 CSV · 100 rows and 200 KB maximum
        <Input
          disabled={pending}
          type="file"
          accept=".csv,text/csv"
          onChange={async (e) => {
            setHeaders([]);
            show(undefined);
            setError("");
            const file = e.target.files?.[0];
            if (!file) return;
            if (file.size > 200000) {
              setError("Choose a file under 200 KB.");
              return;
            }
            try {
              const text = new TextDecoder("utf-8", { fatal: true }).decode(
                await file.arrayBuffer(),
              );
              setCsv(text);
              run({ op: "headers", csv: text }, (r) => setHeaders(r.headers ?? []));
            } catch {
              setError("Choose a UTF-8 CSV file.");
            }
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {headers.length > 0 && (
        <form
          method="post"
          onChange={() => show(undefined)}
          onSubmit={(e) => {
            e.preventDefault();
            const selected = Object.fromEntries(
              [...new FormData(e.currentTarget)]
                .filter(([, v]) => v !== "")
                .map(([k, v]) => [k, Number(v)]),
            );
            map(selected);
            run({ op: "preview", csv, mapping: selected }, (r) => show(r.preview));
          }}
        >
          <p>Map first name and at least one email or phone column. Use each column once.</p>
          <fieldset className="grid min-w-0 items-end gap-3 sm:grid-cols-2" disabled={pending}>
            {columns.map((key, i) => (
              <label key={key}>
                {["First name", "Last name", "Email", "Phone", "Job title"][i]}
                <Select
                  name={key}
                  required={!i}
                  defaultValue={headers.findIndex(
                    (h) => h.toLowerCase().replace(/[^a-z]/g, "") === key.toLowerCase(),
                  )}
                >
                  <option value="">Skip</option>
                  {headers.map((h, j) => (
                    <option key={j} value={j}>
                      {j + 1} · {h}
                    </option>
                  ))}
                </Select>
              </label>
            ))}
            <Button type="submit" variant="secondary">
              Preview contacts
            </Button>
          </fieldset>
        </form>
      )}
      {rows && (
        <>
          <Table caption="Import review" columns={["Row", "Contact", "Email", "Phone", "Review"]}>
            {rows.map((r) => (
              <tr key={r.number}>
                <td>{r.number}</td>
                <td>{r.name}</td>
                <td>{r.email}</td>
                <td>{r.phone}</td>
                <td>
                  <Badge tone={r.ready ? "green" : "amber"}>{r.status}</Badge>
                  {r.open && (
                    <Link className="block underline" href={"/contacts/" + r.open}>
                      Open match
                    </Link>
                  )}
                </td>
              </tr>
            ))}
          </Table>
          <form
            method="post"
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              run({ op: "import", csv, mapping, verified: "confirmed", rows: ready });
            }}
          >
            <label className="block">
              <input type="checkbox" required /> I verified the contact details marked Ready. Import
              these and queue conflicting identities for review.
            </label>
            <Button
              type="submit"
              disabled={pending || (!ready.length && !rows.some((r) => r.review))}
            >
              {ready.length ? "Import " + ready.length + " contacts" : "Queue conflicts for review"}
            </Button>
          </form>
        </>
      )}
      {feedback}
    </div>
  );
}
