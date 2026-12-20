"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useId, useState, useTransition, type ReactNode } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  pointerWithin,
} from "@dnd-kit/core";
import { motion, useReducedMotion } from "motion/react";
import { CalendarDays, GripVertical, Trophy, Clock3 } from "lucide-react";
import { Badge, Button, Table, Textarea } from "@/components/ui";
import { Dialog, Toast } from "@/components/interactive";
import { openPipelineByCurrency } from "@/core/deal-rules";
import { dec, formatMoney } from "@/core/money";
import type { Item, Stage } from "@/server/modules/deals/read";
import { post } from "./forms";

const colors = [
  "border-sky",
  "border-violet",
  "border-amber",
  "border-pink",
  "border-mint",
] as const;
const tones = ["sky", "violet", "amber", "pink", "mint"] as const;
function display(value: Parameters<typeof formatMoney>[0], currency: string) {
  const formatted = formatMoney(value, currency);
  return formatted.includes(currency) ? formatted : formatted + " " + currency;
}
function totals(items: Item[]) {
  const amounts = openPipelineByCurrency(
    items.map((d) => ({ ...d, value: dec(d.value), probability: 0 })),
  );
  return Object.entries(amounts).map(([currency, amount]) => (
    <span key={currency} className="num block break-words">
      {display(amount, currency)}
    </span>
  ));
}
function Flag({ d }: { d: Item }) {
  if (d.outcome === "WON")
    return (
      <Badge tone="green">
        <Trophy size={14} /> Won
      </Badge>
    );
  if (d.outcome === "LOST") return <Badge tone="coral">Lost</Badge>;
  if (d.overdue) return <Badge tone="coral">Overdue</Badge>;
  if (d.days >= 7) return <Badge tone="amber">Idle · {d.days} days</Badge>;
  return <Badge tone="sky">Open</Badge>;
}
function Activity({ d }: { d: Item }) {
  const id = useId();
  return (
    <>
      <Button
        variant="ghost"
        className="px-2"
        popoverTarget={id}
        aria-label={"Activities for " + d.title}
      >
        <Clock3 size={17} />
        {d.tasks.length + d.activities.length}
      </Button>
      <div
        id={id}
        popover="auto"
        className="bg-surface text-text border-border shadow-lift fixed inset-0 m-auto w-72 max-w-[90vw] space-y-3 rounded-lg border p-4"
      >
        <h3 className="font-semibold">Recent activity · {d.title}</h3>
        {[...d.tasks, ...d.activities].map((a) => (
          <p key={a.id} className="text-sm break-words">
            {a.text} <span className="text-muted">{a.date}</span>
          </p>
        ))}
        {!d.tasks.length && !d.activities.length && (
          <p className="text-muted text-sm">No visible tasks or activities yet.</p>
        )}
        <Button popoverTarget={id} popoverTargetAction="hide" variant="secondary">
          Dismiss
        </Button>
      </div>
    </>
  );
}
function Column({
  stage,
  items,
  index,
  children,
}: {
  stage: Stage;
  items: Item[];
  index: number;
  children: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id });
  const hue =
    stage.stageType === "WON"
      ? "green"
      : stage.stageType === "LOST"
        ? "coral"
        : tones[index % tones.length];
  return (
    <section
      ref={setNodeRef}
      aria-label={stage.name}
      className={
        "min-h-72 w-72 max-w-[85vw] shrink-0 rounded-lg border-t-4 p-3 transition-colors " +
        (stage.stageType === "WON"
          ? "border-green"
          : stage.stageType === "LOST"
            ? "border-coral"
            : colors[index % colors.length]) +
        (isOver ? " bg-accent-soft ring-accent ring-2" : " bg-surface-2")
      }
    >
      <header className="mb-4 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <h2 className="min-w-0 font-semibold break-words">{stage.name}</h2>
          <Badge tone={hue}>{items.length}</Badge>
        </div>
        <div className="text-muted text-sm">
          {stage.stageType === "OPEN" && items.length
            ? totals(items)
            : stage.stageType === "OPEN"
              ? "No open value"
              : stage.stageType === "WON"
                ? "Closed won"
                : "Closed lost"}
          <span className="block">{stage.probability}% probability</span>
        </div>
      </header>
      {children}
      {!items.length && (
        <p className="border-border text-muted rounded-md border border-dashed p-4 text-center text-sm">
          No deals
        </p>
      )}
    </section>
  );
}
function Tile({
  d,
  quiet,
  disabled,
  children,
}: {
  d: Item;
  quiet: boolean;
  disabled: boolean;
  children: ReactNode;
}) {
  const enabled = d.move && d.outcome === "OPEN";
  const { setNodeRef, setActivatorNodeRef, listeners, isDragging } = useDraggable({
    id: d.id,
    disabled: disabled || !enabled,
  });
  return (
    <motion.article
      ref={setNodeRef}
      layoutId={quiet ? undefined : d.id}
      transition={{ type: "spring", duration: 0.32, bounce: 0.1 }}
      className={
        "bg-surface shadow-card border-border relative mb-3 rounded-lg border p-3 " +
        (isDragging ? "opacity-40 " : "") +
        (d.overdue
          ? "ring-coral ring-1"
          : d.outcome === "OPEN" && d.days >= 7
            ? "ring-amber ring-1"
            : "")
      }
    >
      <div className="flex items-center justify-between gap-1">
        <Flag d={d} />
        <div className="flex items-center">
          <Activity d={d} />
          {enabled && (
            <span
              ref={setActivatorNodeRef}
              {...listeners}
              aria-hidden
              className="text-muted grid size-11 cursor-grab touch-none place-items-center active:cursor-grabbing"
            >
              <GripVertical size={20} />
            </span>
          )}
        </div>
      </div>
      <Link className="hover:text-accent block break-words" href={"/deals/" + d.id}>
        <h3 className="font-semibold">{d.title}</h3>
        <p className="text-muted text-sm">{[d.contact, d.company].filter(Boolean).join(" · ")}</p>
      </Link>
      <p className="num text-accent my-3 text-lg font-semibold break-words">
        {display(d.value, d.currency)}
      </p>
      <div className="text-muted mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span>{d.owner}</span>
        {d.date && (
          <span className="flex items-center gap-1">
            <CalendarDays size={14} />
            {d.date}
          </span>
        )}
      </div>
      {children}
    </motion.article>
  );
}
export function Board({
  org,
  items,
  stages,
  view,
  reduced,
}: {
  org: string;
  items: Item[];
  stages: Stage[];
  view: "board" | "table" | "detail";
  reduced: boolean;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [drag, setDrag] = useState<Item>();
  const [moving, setMoving] = useState<Item>();
  const [dialog, setDialog] = useState<{ d: Item; s: Stage }>();
  const [message, set] = useState("");
  const [error, fail] = useState("");
  const clear = useCallback(() => set(""), []);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const quiet = useReducedMotion() || reduced;
  const uid = useId();
  function save(d: Item, s: Stage, reason?: string) {
    const reopen = d.outcome !== "OPEN";
    const action = reopen ? "reopen" : s.stageType === "OPEN" ? "stage" : "close";
    const body =
      action === "close"
        ? { result: s.stageType, [s.stageType === "WON" ? "wonEvidence" : "lossReason"]: reason }
        : { stageId: s.id };
    start(async () => {
      try {
        const result = await post(org, d, action, body);
        if (result.error) {
          if (!result.stale && dialog) {
            fail(result.error);
            return;
          }
          set(result.error);
        } else set(d.title + " → " + s.name);
        setDialog(undefined);
        router.refresh();
      } catch {
        setDialog(undefined);
        set("Could not confirm the change. Reload before retrying.");
      }
    });
  }
  function choose(d: Item, s?: Stage) {
    if (!s || s.id === d.stageId || busy) return;
    if (d.outcome !== "OPEN" || s.stageType !== "OPEN") {
      if (d.outcome === "OPEN" ? !d.close : !d.reopen) {
        set("You don’t have permission for that action.");
        return;
      }
      fail("");
      setDialog({ d, s });
    } else if (d.move) save(d, s);
  }
  function destinations(d: Item) {
    return stages.filter(
      (s) =>
        s.id !== d.stageId &&
        (d.outcome === "OPEN"
          ? s.stageType === "OPEN"
            ? d.move
            : d.close
          : d.reopen && s.stageType === "OPEN"),
    );
  }
  function menu(d: Item) {
    const label = d.outcome === "OPEN" ? "Move to…" : "Reopen in…";
    return destinations(d).length ? (
      <Button
        className="w-full"
        variant="secondary"
        aria-haspopup="dialog"
        aria-label={label + " " + d.title}
        disabled={busy}
        onClick={() => setMoving(d)}
      >
        {label}
      </Button>
    ) : null;
  }
  const byStage = new Map(stages.map((s) => [s.id, s]));
  const summary = totals(items);
  return (
    <>
      {view !== "detail" && (
        <div className="bg-surface border-border mb-4 flex flex-wrap items-center gap-4 rounded-lg border p-4">
          <Badge tone="violet">{items.length} deals</Badge>
          <span className="text-muted text-sm">Open pipeline</span>
          <div className="text-accent flex flex-wrap gap-4 font-semibold">
            {summary.length ? summary : "—"}
          </div>
        </div>
      )}
      {view === "detail" ? (
        items.map((d) => <div key={d.id}>{menu(d)}</div>)
      ) : view === "table" ? (
        <Table
          caption="Deals"
          columns={[
            "Deal",
            "Owner",
            "Stage",
            "Value",
            "Expected close",
            "Status",
            "Activity",
            "Action",
          ]}
        >
          {items.map((d) => (
            <tr key={d.id}>
              <td>
                <Link href={"/deals/" + d.id} className="text-accent underline">
                  {d.title}
                </Link>
                <p>{d.contact ?? d.company}</p>
              </td>
              <td>{d.owner}</td>
              <td>{byStage.get(d.stageId)?.name}</td>
              <td className="num whitespace-nowrap">{display(d.value, d.currency)}</td>
              <td>{d.date ?? "—"}</td>
              <td>
                <Flag d={d} />
              </td>
              <td>
                <Activity d={d} />
              </td>
              <td className="min-w-48">{menu(d)}</td>
            </tr>
          ))}
        </Table>
      ) : (
        <DndContext
          id={uid}
          sensors={sensors}
          collisionDetection={pointerWithin}
          onDragStart={({ active }) => setDrag(items.find((d) => d.id === active.id))}
          onDragCancel={() => setDrag(undefined)}
          onDragEnd={({ active, over }) => {
            setDrag(undefined);
            const d = items.find((item) => item.id === active.id);
            if (d && over) choose(d, byStage.get(String(over.id)));
          }}
        >
          <div
            role="region"
            aria-label="Deal stages"
            tabIndex={0}
            className="flex gap-3 overflow-x-auto p-1 pb-5"
          >
            {stages.map((s, i) => {
              const group = items.filter((d) => d.stageId === s.id);
              return (
                <Column key={s.id} stage={s} index={i} items={group}>
                  {group.map((d) => (
                    <Tile d={d} quiet={!!quiet} disabled={busy} key={d.id}>
                      {menu(d)}
                    </Tile>
                  ))}
                </Column>
              );
            })}
          </div>
          <DragOverlay dropAnimation={null}>
            {drag && (
              <div className="bg-surface ring-accent shadow-lift rounded-lg p-4 ring-2">
                <strong>{drag.title}</strong>
                <p className="text-accent">{display(drag.value, drag.currency)}</p>
              </div>
            )}
          </DragOverlay>
        </DndContext>
      )}
      {moving && (
        <Dialog
          title={(moving.outcome === "OPEN" ? "Move " : "Reopen ") + moving.title}
          onClose={() => setMoving(undefined)}
        >
          <div className="grid gap-2">
            {destinations(moving).map((s) => (
              <Button
                key={s.id}
                variant="secondary"
                className="justify-start"
                onClick={() => {
                  setMoving(undefined);
                  choose(moving, s);
                }}
              >
                {s.name}
                {s.stageType !== "OPEN" && (
                  <Badge tone={s.stageType === "WON" ? "green" : "coral"}>
                    Confirm {s.stageType.toLowerCase()}
                  </Badge>
                )}
              </Button>
            ))}
          </div>
        </Dialog>
      )}
      {dialog && (
        <Dialog
          title={
            dialog.s.stageType === "OPEN"
              ? "Reopen deal"
              : dialog.s.stageType === "WON"
                ? "Close as won"
                : "Close as lost"
          }
          onClose={() => {
            if (!busy) setDialog(undefined);
          }}
        >
          <form
            method="post"
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              save(dialog.d, dialog.s, String(new FormData(e.currentTarget).get("reason") ?? ""));
            }}
          >
            <p>
              {dialog.d.title} → {dialog.s.name}
            </p>
            {dialog.s.stageType !== "OPEN" && (
              <label>
                {dialog.s.stageType === "WON"
                  ? "How did the customer confirm?"
                  : "Why was this deal lost?"}
                <Textarea name="reason" required minLength={3} maxLength={500} />
              </label>
            )}
            {error && (
              <p role="alert" className="text-coral">
                {error}
              </p>
            )}
            <Button
              type="submit"
              disabled={busy}
              variant={dialog.s.stageType === "LOST" ? "danger" : "primary"}
            >
              {busy ? "Saving…" : "Confirm"}
            </Button>
          </form>
        </Dialog>
      )}
      {message && <Toast message={message} onClose={clear} />}
    </>
  );
}
