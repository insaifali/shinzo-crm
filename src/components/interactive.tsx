"use client";
import { useId, useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "./ui";

export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const node = ref.current!;
    const previous = document.activeElement;
    node.showModal();
    node.querySelector("input")?.focus();
    return () => {
      node.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="animate-scale-in bg-surface text-text shadow-lift backdrop:bg-text/25 m-auto max-h-[85dvh] w-[min(92vw,30rem)] rounded-xl"
    >
      <div className="p-5">
        <header className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold" id={titleId}>
            {title}
          </h2>
          <Button aria-label="Close dialog" variant="ghost" onClick={onClose}>
            <X size={18} />
          </Button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export function Toast({ message, onClose }: { message: string; onClose: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onClose, 4200);
    return () => clearTimeout(timer);
  }, [onClose]);
  return (
    <div
      role="status"
      className="toast-in border-border-strong bg-surface shadow-lift fixed right-4 bottom-20 z-50 flex max-w-[90vw] items-center gap-3 rounded-lg border pl-4 text-sm md:bottom-5"
    >
      {message}
      <Button variant="ghost" onClick={onClose} aria-label="Dismiss">
        <X size={16} />
      </Button>
    </div>
  );
}

export function Tabs({
  label,
  items,
}: {
  label: string;
  items: { title: string; content: ReactNode }[];
}) {
  const [active, setActive] = useState(0);
  const id = useId();
  return (
    <div>
      <div
        role="tablist"
        aria-label={label}
        className="bg-surface-2 mb-4 inline-flex rounded-md p-1"
      >
        {items.map(({ title }, i) => (
          <button
            key={title}
            type="button"
            role="tab"
            aria-selected={active === i}
            id={id + "tab" + i}
            aria-controls={id + "panel" + i}
            tabIndex={active === i ? 0 : -1}
            className="press aria-selected:bg-surface aria-selected:text-accent aria-selected:shadow-card min-h-11 rounded-md px-4 text-sm font-medium"
            onClick={() => setActive(i)}
            onKeyDown={(e) => {
              const next = (
                {
                  ArrowLeft: (i + items.length - 1) % items.length,
                  ArrowRight: (i + 1) % items.length,
                  Home: 0,
                  End: items.length - 1,
                } as Record<string, number>
              )[e.key];
              if (next === undefined) return;
              e.preventDefault();
              setActive(next);
              document.getElementById(id + "tab" + next)?.focus();
            }}
          >
            {title}
          </button>
        ))}
      </div>
      {items.map(({ title, content }, i) => (
        <div
          key={title}
          role="tabpanel"
          aria-labelledby={id + "tab" + i}
          id={id + "panel" + i}
          hidden={i !== active}
          tabIndex={0}
          className="animate-fade-up"
        >
          {content}
        </div>
      ))}
    </div>
  );
}
