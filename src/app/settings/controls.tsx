"use client";
import { useState, useTransition } from "react";
import { Badge, Button, Card, Input, Select } from "@/components/ui";
import {
  GROUP_INFO,
  WEBHOOK_PROVIDERS,
  type SettingGroup,
  type WebhookProvider,
} from "@/core/settings-registry";
import type { SettingView } from "@/server/settings";
import type { Edit } from "@/lib/validation/settings";
import { change, type Result } from "./actions";

function Copy({ value }: { value: string }) {
  const [message, set] = useState("Copy");
  return (
    <div className="flex flex-wrap gap-2">
      <Input
        aria-label="Copy value"
        readOnly
        value={value}
        onFocus={(e) => e.target.select()}
        className="min-w-0 flex-1"
      />
      <Button
        variant="secondary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            set("Copied");
          } catch {
            set("Select and copy manually");
          }
        }}
      >
        {message}
      </Button>
    </div>
  );
}
function useEdit(scope: string) {
  const [busy, start] = useTransition();
  const [result, set] = useState<Result>();
  function run(input: Edit, done?: (r: Result) => void) {
    set(undefined);
    start(async () => {
      try {
        const r = await change(scope, input);
        set(r);
        done?.(r);
      } catch {
        set({ ok: false, message: "Could not confirm the change. Reload before retrying." });
      }
    });
  }
  const feedback = (
    <div role="status" className="text-sm">
      {busy
        ? "Working…"
        : result && (
            <div className={"animate-fade-up py-2 " + (result.ok ? "text-green" : "text-coral")}>
              {result.message}
              {result.token && (
                <>
                  <Copy value={result.token} />
                  <Button variant="ghost" onClick={() => set(undefined)}>
                    Hide token
                  </Button>
                </>
              )}
            </div>
          )}
    </div>
  );
  return { busy, run, feedback };
}
function Setting({
  field: f,
  scope,
  onSave,
}: {
  field: SettingView;
  scope: string;
  onSave: () => void;
}) {
  const { busy, run, feedback } = useEdit(scope);
  const [replace, toggle] = useState(false);
  const hidden = f.secret && f.isSet && !replace;
  function save(value: string | null) {
    run({ op: "set", key: f.key, value }, (r) => {
      if (r.ok) {
        toggle(false);
        onSave();
      }
    });
  }
  return (
    <form
      method="post"
      className="border-border space-y-2 border-t py-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const value = new FormData(form).get("value");
        if (typeof value === "string") {
          save(value);
          if (f.secret) form.reset();
        }
      }}
    >
      <label className="block font-medium" htmlFor={f.key}>
        {f.label}
      </label>
      <p className="text-muted text-sm">{f.help}</p>
      {f.whereToGet && <p className="text-sky text-sm">{f.whereToGet}</p>}
      <fieldset disabled={busy} className="flex min-w-0 flex-wrap items-center gap-2">
        {hidden || f.generated ? (
          <output id={f.key} className="font-mono">
            {f.display || "Not generated"}
          </output>
        ) : (
          <>
            <div key={f.display} className="min-w-36 flex-1">
              {f.options ? (
                <Select id={f.key} name="value" defaultValue={f.display}>
                  {f.options.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </Select>
              ) : (
                <Input
                  id={f.key}
                  type={f.secret ? "password" : f.kind === "text" ? "text" : f.kind}
                  autoComplete={f.secret ? "new-password" : "off"}
                  name="value"
                  required
                  defaultValue={f.secret ? "" : f.display}
                />
              )}
            </div>
            <Button type="submit">Save</Button>
          </>
        )}
        {f.secret && f.isSet && !f.generated && (
          <Button variant="secondary" onClick={() => toggle(!replace)}>
            {replace ? "Cancel" : "Replace"}
          </Button>
        )}
        {f.isSet && !f.generated && (
          <Button
            variant="ghost"
            onClick={() => {
              if (confirm("Clear " + f.label + "?")) save(null);
            }}
          >
            Clear
          </Button>
        )}
      </fieldset>
      {feedback}
    </form>
  );
}
export function Group({
  scope,
  group,
  fields,
  url,
  index,
}: {
  scope: string;
  group: SettingGroup;
  fields: SettingView[];
  url?: string;
  index: number;
}) {
  const info = GROUP_INFO[group];
  const { busy, feedback, run } = useEdit(scope);
  const [verified, set] = useState(false);
  const provider = Object.hasOwn(WEBHOOK_PROVIDERS, group) ? (group as WebhookProvider) : null;
  const label = verified
    ? "Connected"
    : fields.some((f) => f.isSet) || url
      ? "Needs attention"
      : "Not set up";
  return (
    <Card
      title={info.title}
      subtitle={info.description}
      index={index}
      aside={
        group !== "branding" && (
          <Badge tone={verified ? "green" : label === "Not set up" ? "neutral" : "amber"}>
            {label}
          </Badge>
        )
      }
    >
      {fields.map((f) => (
        <Setting key={f.key} scope={scope} field={f} onSave={() => set(false)} />
      ))}
      {provider && (
        <div className="bg-surface-2 mb-4 space-y-3 rounded-md p-3 text-sm">
          <h3 className="font-semibold">Webhook</h3>
          <p>Subscribe to {WEBHOOK_PROVIDERS[provider].events}</p>
          {url && <Copy key={url} value={url} />}
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={busy}
              variant="secondary"
              onClick={() => {
                if (
                  !url ||
                  confirm("Stop the old URL immediately? Update your provider afterward.")
                )
                  run({ op: "hook", provider, previous: url?.split("/").pop() ?? null }, () =>
                    set(false),
                  );
              }}
            >
              {url ? "Regenerate URL" : "Enable webhook"}
            </Button>
            {url && WEBHOOK_PROVIDERS[provider].handshakeToken && (
              <Button
                disabled={busy}
                variant="secondary"
                onClick={() => {
                  if (confirm("Generate a new token? The previous token will stop working."))
                    run({ op: "token", provider });
                }}
              >
                Generate verify token
              </Button>
            )}
          </div>
        </div>
      )}
      {group !== "branding" && (
        <Button
          disabled={busy}
          variant="secondary"
          onClick={() => run({ op: "test", group }, (r) => set(r.ok && !r.limited))}
        >
          Test connection
        </Button>
      )}
      {feedback}
    </Card>
  );
}
type Profile = Pick<
  Extract<Edit, { op: "general" }>,
  | "name"
  | "timezone"
  | "defaultCurrency"
  | "countryCode"
  | "workingDays"
  | "businessStart"
  | "businessEnd"
  | "version"
  | "legal"
>;
export function General({
  scope,
  data,
  storage,
  hasLogo,
}: {
  scope: string;
  data: Profile;
  storage: boolean;
  hasLogo: boolean;
}) {
  const { busy, run, feedback } = useEdit(scope);
  const [error, set] = useState("");
  return (
    <Card title="Company profile" subtitle="These details apply to everyone in your company.">
      <form
        method="post"
        onSubmit={async (e) => {
          e.preventDefault();
          const element = e.currentTarget;
          const form = new FormData(element);
          const file = form.get("upload");
          set("");
          let upload;
          if (file instanceof File && file.size) {
            if (file.size > 524288) {
              set("Choose a file smaller than 512 KB.");
              return;
            }
            upload = btoa(
              Array.from(new Uint8Array(await file.arrayBuffer()), (b) =>
                String.fromCharCode(b),
              ).join(""),
            );
          }
          const read = (key: string) => String(form.get(key) ?? "");
          run(
            {
              op: "general",
              version: data.version,
              name: read("name"),
              legal: read("legal"),
              defaultCurrency: read("defaultCurrency"),
              countryCode: read("countryCode"),
              timezone: read("timezone"),
              businessStart: read("businessStart"),
              businessEnd: read("businessEnd"),
              workingDays: form.getAll("days").map(Number),
              remove: form.has("remove"),
              logoUrl: read("logoUrl"),
              upload,
            },
            (r) => {
              if (r.ok) {
                for (const name of ["upload", "logoUrl", "remove"]) {
                  const field = element.elements.namedItem(name);
                  if (field instanceof HTMLInputElement) {
                    if (field.type === "checkbox") field.checked = false;
                    else field.value = "";
                  }
                }
              }
            },
          );
        }}
      >
        <fieldset disabled={busy} className="grid min-w-0 gap-4 sm:grid-cols-2">
          {(
            [
              ["name", "Company name"],
              ["legal", "Legal name"],
              ["timezone", "Time zone (e.g. Asia/Colombo)"],
              ["defaultCurrency", "Currency (e.g. LKR)"],
              ["countryCode", "Country (e.g. LK)"],
              ["businessStart", "Opening time"],
              ["businessEnd", "Closing time"],
            ] as const
          ).map(([key, label]) => (
            <label key={key}>
              {label}
              <Input
                type={key.startsWith("business") ? "time" : "text"}
                required={key !== "legal"}
                name={key}
                defaultValue={data[key]}
              />
            </label>
          ))}
          <label>
            {storage ? "Upload logo (PNG or JPEG, 512 KB)" : "Import logo from public HTTPS URL"}
            {storage ? (
              <Input name="upload" type="file" accept="image/png,image/jpeg" />
            ) : (
              <Input name="logoUrl" type="url" placeholder="https://example.com/logo.png" />
            )}
          </label>
          {hasLogo && (
            <label>
              <input name="remove" type="checkbox" /> Remove current logo
            </label>
          )}
          <fieldset className="flex flex-wrap gap-2 sm:col-span-2">
            <legend>Working days</legend>
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day, i) => (
              <label key={day} className="bg-surface-2 rounded-md p-3">
                <input
                  type="checkbox"
                  name="days"
                  value={i + 1}
                  defaultChecked={data.workingDays.includes(i + 1)}
                />{" "}
                {day}
              </label>
            ))}
          </fieldset>
          <Button type="submit">Save company</Button>
        </fieldset>
        {error && <p role="alert">{error}</p>}
        {feedback}
      </form>
    </Card>
  );
}
export function Holidays({
  scope,
  rows,
}: {
  scope: string;
  rows: { date: string; name: string }[];
}) {
  const { busy, run, feedback } = useEdit(scope);
  return (
    <Card title="Holidays" subtitle="Saving an existing date updates its name.">
      {rows.map((h) => (
        <div key={h.date} className="flex flex-wrap items-center justify-between gap-2">
          <span>
            {h.date} · {h.name}
          </span>
          <Button
            disabled={busy}
            variant="ghost"
            onClick={() => {
              if (confirm("Remove this holiday?")) run({ op: "holiday", date: h.date, name: null });
            }}
          >
            Remove
          </Button>
        </div>
      ))}
      <form
        method="post"
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const d = new FormData(form);
          run({ op: "holiday", date: String(d.get("date")), name: String(d.get("name")) }, (r) => {
            if (r.ok) form.reset();
          });
        }}
      >
        <label>
          Date
          <Input name="date" type="date" required />
        </label>
        <label>
          Holiday name
          <Input name="name" maxLength={100} required />
        </label>
        <Button disabled={busy} type="submit">
          Save holiday
        </Button>
      </form>
      {feedback}
    </Card>
  );
}
export function Suspend({ id, name }: { id: string; name: string }) {
  const { busy, run, feedback } = useEdit("platform");
  return (
    <div>
      <Button
        disabled={busy}
        variant="danger"
        onClick={() => {
          if (confirm("Suspend " + name + "? Everyone will lose access."))
            run({ op: "suspend", id });
        }}
      >
        Suspend
      </Button>
      {feedback}
    </div>
  );
}
