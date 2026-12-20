"use client";
import { useState, useTransition } from "react";
import { Button, Input, Select } from "@/components/ui";
import type { AutomationRuleInput } from "@/lib/validation/automation";
import { manage } from "./actions";

const fields = [
  "lead.status",
  "lead.overdue",
  "lead.owner_id",
  "deal.status",
  "deal.owner_id",
  "deal.billable",
  "quote.status",
  "quote.response_received",
  "quote.revised",
  "conversation.assigned",
  "conversation.status",
  "membership.deactivated",
  "payment.verified",
  "contract.due",
  "integration.disconnected",
];
const targets = ["lead.owner_id", "deal.owner_id", "team.manager_id"];
const types = [
  "create_task",
  "notify",
  "assign_by_routing",
  "reopen_conversation",
  "require_new_approval",
  "create_draft_invoice",
];
function choices(values: readonly string[]) {
  return values.map((v) => (
    <option key={v} value={v}>
      {v.replaceAll("_", " ")}
    </option>
  ));
}
function primitive(raw: string) {
  const s = raw.trim();
  if (s === "true" || s === "false") return s === "true";
  if (s === "null") return null;
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  return s;
}
function useCommand(org: string) {
  const [busy, start] = useTransition();
  const [message, set] = useState("");
  function send(input: unknown) {
    set("");
    start(async () => {
      try {
        const result = await manage(org, input);
        set(result.message);
        if (result.saved) window.location.reload();
      } catch {
        set("Unable to confirm. Refresh and check the list.");
      }
    });
  }
  return {
    send,
    busy,
    feedback: (
      <p role="status" className="text-sm font-medium">
        {busy ? "Checking…" : message}
      </p>
    ),
  };
}
export function Command({ org, id, version }: { org: string; id: string; version?: number }) {
  const { busy, send, feedback } = useCommand(org);
  return (
    <div>
      <Button
        variant="secondary"
        disabled={busy}
        onClick={() => send(version ? { op: "disable", id, version } : { op: "retry", id })}
      >
        {version ? "Disable" : "Retry"}
      </Button>
      {feedback}
    </div>
  );
}

export function Editor({
  org,
  id,
  version,
  initial,
  triggers,
  operators,
}: {
  org: string;
  id: string;
  version: number;
  initial: AutomationRuleInput;
  triggers: readonly string[];
  operators: readonly string[];
}) {
  const [conditions, setConditions] = useState(
    initial.conditions.map((condition, key) => ({ condition, key })),
  );
  const [actions, setActions] = useState(initial.actions.map((action, key) => ({ action, key })));
  const { send, busy, feedback } = useCommand(org);
  return (
    <form
      className="mt-4 grid min-w-0 gap-4"
      method="post"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const get = (name: string) => String(f.get(name) ?? "");
        const rule = {
          name: get("name"),
          trigger: get("trigger"),
          enabled: f.has("enabled"),
          conditions: conditions.map(({ key }) => {
            const operator = get("op" + key),
              v = get("value" + key);
            return {
              field: get("field" + key),
              operator,
              ...(operator.startsWith("is_")
                ? {}
                : {
                    value: ["in", "not_in"].includes(operator)
                      ? v.split(",").map(primitive)
                      : primitive(v),
                  }),
            };
          }),
          actions: actions.map(({ key }) => {
            const type = get("type" + key),
              title = get("title" + key),
              target = get("target" + key);
            if (type === "notify") return { type, title, recipient: target };
            if (type === "create_task")
              return {
                type,
                title,
                assignee: target,
                priority: get("priority" + key),
                dueInBusinessDays: Number(get("days" + key)),
              };
            return { type };
          }),
        };
        if ((e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "save")
          send({ op: "save", id, version, rule });
        else
          send({
            op: "preview",
            rule,
            samples: conditions.map(({ key }) => primitive(get("sample" + key))),
          });
      }}
    >
      <div className="grid gap-3 md:grid-cols-2">
        <label>
          Rule name
          <Input required maxLength={150} name="name" defaultValue={initial.name} />
        </label>
        <label>
          When
          <Select name="trigger" defaultValue={initial.trigger}>
            {choices(triggers)}
          </Select>
        </label>
      </div>
      <h3 className="text-violet font-semibold">If all conditions match</h3>
      <p className="text-muted text-sm">
        Use true or false for switches and commas for lists. Sample values only affect the preview.
      </p>
      {conditions.map(({ key, condition: c }) => (
        <fieldset key={key} className="grid min-w-0 gap-2 md:grid-cols-2">
          <label>
            Field
            <Select name={"field" + key} defaultValue={c.field}>
              {choices(fields)}
            </Select>
          </label>
          <label>
            Comparison
            <Select name={"op" + key} defaultValue={c.operator}>
              {choices(operators)}
            </Select>
          </label>
          <label>
            Expected value
            <Input
              name={"value" + key}
              defaultValue={c.value === undefined ? "" : String(c.value)}
            />
          </label>
          <label>
            Sample value
            <Input
              name={"sample" + key}
              defaultValue={String(Array.isArray(c.value) ? c.value[0] : (c.value ?? ""))}
            />
          </label>
          <Button
            variant="ghost"
            onClick={() => setConditions(conditions.filter((item) => item.key !== key))}
          >
            Remove condition
          </Button>
        </fieldset>
      ))}
      <Button
        variant="secondary"
        disabled={conditions.length >= 20}
        onClick={() =>
          setConditions([
            ...conditions,
            {
              key: Date.now(),
              condition: { field: "lead.status", operator: "equals", value: "new" },
            },
          ])
        }
      >
        + Add condition
      </Button>
      <h3 className="text-mint font-semibold">Then run in order</h3>
      {actions.map(({ action: a, key }, i) => (
        <fieldset
          className="bg-surface-2 grid min-w-0 gap-3 rounded-lg p-3 md:grid-cols-2"
          key={key}
        >
          <label>
            Action {i + 1}
            <Select
              name={"type" + key}
              value={a.type}
              onChange={(e) =>
                setActions(
                  actions.map((item) =>
                    item.key === key ? { key, action: defaultAction(e.target.value) } : item,
                  ),
                )
              }
            >
              {choices(types)}
            </Select>
          </label>
          {"title" in a && (
            <>
              <label>
                Title
                <Input required maxLength={200} name={"title" + key} defaultValue={a.title} />
              </label>
              <label>
                Recipient
                <Select
                  name={"target" + key}
                  defaultValue={a.type === "create_task" ? a.assignee : a.recipient}
                >
                  {choices(targets)}
                </Select>
              </label>
            </>
          )}
          {a.type === "create_task" && (
            <>
              <label>
                Priority
                <Select name={"priority" + key} defaultValue={a.priority}>
                  {choices(["low", "normal", "high", "urgent"])}
                </Select>
              </label>
              <label>
                Due in business days
                <Input
                  type="number"
                  min={0}
                  max={60}
                  required
                  name={"days" + key}
                  defaultValue={a.dueInBusinessDays}
                />
              </label>
            </>
          )}
          {actions.length > 1 && (
            <Button
              variant="ghost"
              onClick={() => setActions(actions.filter((item) => item.key !== key))}
            >
              Remove action
            </Button>
          )}
        </fieldset>
      ))}
      <Button
        variant="secondary"
        disabled={actions.length >= 10}
        onClick={() =>
          setActions([...actions, { key: Date.now(), action: defaultAction("notify") }])
        }
      >
        + Add action
      </Button>
      <label className="flex items-center gap-3 py-2">
        <input type="checkbox" className="size-5" name="enabled" defaultChecked={initial.enabled} />
        Enable for new events after saving
      </label>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} type="submit" value="test" variant="secondary">
          Test against sample data
        </Button>
        <Button disabled={busy} type="submit" value="save">
          Save rule
        </Button>
      </div>
      {feedback}
    </form>
  );
}
function defaultAction(type: string): AutomationRuleInput["actions"][number] {
  switch (type) {
    case "create_task":
      return {
        type,
        title: "",
        priority: "normal",
        assignee: "lead.owner_id",
        dueInBusinessDays: 0,
      };
    case "assign_by_routing":
    case "require_new_approval":
    case "create_draft_invoice":
    case "reopen_conversation":
      return { type };
    default:
      return { type: "notify", title: "", recipient: "team.manager_id" };
  }
}
