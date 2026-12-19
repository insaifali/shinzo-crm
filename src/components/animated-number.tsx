"use client";

import { animate, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";

/**
 * Counts up to `value` when it scrolls into view. Display only — the value itself must come
 * from src/core (never compute money in the browser).
 */
export function AnimatedNumber({ value, format }: { value: number; format?: "integer" }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el || !inView) return;
    const fmt = (n: number) =>
      format === "integer" ? Math.round(n).toLocaleString("en-US") : n.toFixed(0);
    if (reduce || document.documentElement.dataset.motion === "reduced") {
      el.textContent = fmt(value);
      return;
    }
    const controls = animate(0, value, {
      duration: 1.1,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => (el.textContent = fmt(v)),
    });
    return () => controls.stop();
  }, [inView, value, format, reduce]);

  return (
    <span ref={ref} className="num">
      {value}
    </span>
  );
}
