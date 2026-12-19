"use client";

import { Check } from "lucide-react";
import { useSyncExternalStore } from "react";

/**
 * PREVIEW of the accent colour, saved only in this browser. From Phase 5 the company's choice
 * comes from Settings → Branding (server-rendered as data-accent on <html>).
 */
const ACCENTS = [
  { value: "mint", className: "bg-mint" },
  { value: "sky", className: "bg-sky" },
  { value: "violet", className: "bg-violet" },
  { value: "pink", className: "bg-pink" },
  { value: "amber", className: "bg-amber" },
  { value: "coral", className: "bg-coral" },
] as const;
const EVENT = "accent-change";

function read(): string {
  try {
    return localStorage.getItem("accent-preview") ?? "mint";
  } catch {
    return "mint";
  }
}
function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}
function choose(value: string) {
  document.documentElement.setAttribute("data-accent", value);
  try {
    localStorage.setItem("accent-preview", value);
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function AccentPicker() {
  const current = useSyncExternalStore(subscribe, read, () => "mint");
  return (
    <div role="radiogroup" aria-label="Accent colour preview" className="flex flex-wrap gap-2">
      {ACCENTS.map((a) => (
        <button
          key={a.value}
          type="button"
          role="radio"
          aria-checked={current === a.value}
          aria-label={a.value}
          onClick={() => choose(a.value)}
          className={`press ring-offset-surface grid size-11 place-items-center rounded-full ring-offset-2 transition-transform duration-200 hover:scale-110 ${a.className} ${
            current === a.value ? "ring-text ring-2" : ""
          }`}
        >
          {current === a.value ? (
            <Check aria-hidden className="text-bg size-4" strokeWidth={3} />
          ) : null}
        </button>
      ))}
    </div>
  );
}
