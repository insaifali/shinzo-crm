"use client";
import { useState, useRef, useId, useCallback } from "react";
import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import { GripVertical } from "lucide-react";
import { Badge, Button, Select } from "./ui";
import { Toast } from "./interactive";

const stages = ["Discovery", "Quotation sent", "Negotiation"];
const initial = [
  { title: "Brand refresh", company: "Kandy Spice Co.", stage: 0, status: "New", tone: "sky" },
  { title: "Menu photography", company: "Lotus Café", stage: 0, status: "Overdue", tone: "coral" },
  {
    title: "Social media plan",
    company: "John’s Restaurant",
    stage: 1,
    status: "Follow up",
    tone: "amber",
  },
  {
    title: "Website redesign",
    company: "Galle Surf School",
    stage: 2,
    status: "In review",
    tone: "violet",
  },
] as const;

export function SampleBoard({ reduced = false }: { reduced?: boolean }) {
  const [positions, setPositions] = useState<number[]>(() => initial.map((c) => c.stage));
  const [message, setMessage] = useState("");
  const clear = useCallback(() => setMessage(""), []);
  const [over, setOver] = useState<number>();
  const group = useId();
  const board = useRef<HTMLDivElement>(null);
  const system = useReducedMotion();
  const quiet = !!system || reduced;
  function move(index: number, stage: number, keyboard = false) {
    if (stage === positions[index]) return;
    setPositions((p) => p.map((value, i) => (i === index ? stage : value)));
    setMessage(initial[index]!.title + " moved to " + stages[stage]);
    if (keyboard) requestAnimationFrame(() => document.getElementById(group + index)?.focus());
  }
  function target(x: number, y: number) {
    const columns = board.current?.querySelectorAll("[data-column]");
    if (!columns) return;
    return Array.from(columns).findIndex((node) => {
      const box = node.getBoundingClientRect();
      return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
    });
  }
  return (
    <section className="border-border bg-surface shadow-card rounded-xl border p-4 sm:p-5">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold">
            Pipeline preview <Badge tone="amber">Sample</Badge>
          </h2>
          <p className="text-muted mt-1 text-sm">
            Drag a card or choose a stage. Changes stay on this page.
          </p>
        </div>
        <Button
          variant="secondary"
          onClick={() => {
            setPositions(initial.map((c) => c.stage));
            setMessage("Sample board reset");
          }}
        >
          Reset
        </Button>
      </header>
      <LayoutGroup id={group}>
        <div ref={board} className="grid gap-3 md:grid-cols-3">
          {stages.map((name, i) => (
            <div
              key={name}
              data-column
              className={
                "min-w-0 rounded-lg border p-3 " +
                (i === over ? "bg-accent-soft border-accent" : "bg-surface-2 border-transparent")
              }
            >
              <h3 className="mb-3 flex items-center justify-between text-sm font-semibold">
                {name}
                <span className="num text-muted">{positions.filter((p) => p === i).length}</span>
              </h3>
              {initial.map(
                (card, j) =>
                  positions[j] === i && (
                    <motion.article
                      key={j}
                      layoutId={quiet ? undefined : group + "-card-" + j}
                      drag
                      dragMomentum={false}
                      dragSnapToOrigin
                      whileDrag={{ zIndex: 5, scale: quiet ? 1 : 1.025 }}
                      transition={
                        quiet ? { duration: 0 } : { type: "spring", duration: 0.34, bounce: 0.12 }
                      }
                      onDrag={(event) => {
                        if ("clientX" in event) setOver(target(event.clientX, event.clientY));
                      }}
                      onDragEnd={(event) => {
                        setOver(undefined);
                        if ("clientX" in event) {
                          const destination = target(event.clientX, event.clientY);
                          if (destination !== undefined && destination >= 0) move(j, destination);
                        }
                      }}
                      className="border-border bg-surface shadow-card relative mb-2 cursor-grab touch-none rounded-md border p-3 last:mb-0 active:cursor-grabbing"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <Badge tone={card.tone}>{card.status}</Badge>
                        <GripVertical aria-hidden size={18} className="text-muted" />
                      </div>
                      <p className="mt-3 text-sm font-semibold">{card.title}</p>
                      <p className="text-muted mb-3 text-xs">{card.company}</p>
                      <Select
                        id={group + j}
                        aria-label={"Move " + card.title}
                        value={i}
                        onPointerDown={(event) => event.stopPropagation()}
                        onChange={(e) => move(j, Number(e.target.value), true)}
                      >
                        {stages.map((stage, k) => (
                          <option key={k} value={k}>
                            {stage}
                          </option>
                        ))}
                      </Select>
                    </motion.article>
                  ),
              )}
            </div>
          ))}
        </div>
      </LayoutGroup>
      {message && <Toast key={message} message={message} onClose={clear} />}
    </section>
  );
}
