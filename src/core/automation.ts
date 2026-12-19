/**
 * Deterministic rule engine helpers (SYSTEM.md §6.10, spec §8).
 * Trigger → Condition → Action. No AI decides anything.
 */
import { createHash } from "node:crypto";

export const OPERATORS = [
  "equals",
  "not_equals",
  "in",
  "not_in",
  "gt",
  "gte",
  "lt",
  "lte",
  "is_empty",
  "is_not_empty",
] as const;
export type Operator = (typeof OPERATORS)[number];

export type Primitive = string | number | boolean | null;

export interface Condition {
  field: string;
  operator: Operator;
  value?: Primitive | Primitive[];
}

/** Read "deal.status" from a facts object. Missing → undefined. Only own properties. */
export function readPath(facts: unknown, path: string): unknown {
  let current: unknown = facts;
  for (const part of path.split(".")) {
    if (current === null || typeof current !== "object") return undefined;
    if (!Object.prototype.hasOwnProperty.call(current, part)) return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

function isEmpty(v: unknown): boolean {
  return v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
}

/** Evaluate one condition. Unknown field or type mismatch → false (fail closed). */
export function evaluateCondition(c: Condition, facts: unknown): boolean {
  const actual = readPath(facts, c.field);
  switch (c.operator) {
    case "is_empty":
      return isEmpty(actual);
    case "is_not_empty":
      return !isEmpty(actual);
    case "equals":
      return actual !== undefined && actual === c.value;
    case "not_equals":
      return actual !== undefined && actual !== c.value;
    case "in":
      return Array.isArray(c.value) && c.value.includes(actual as Primitive);
    case "not_in":
      return (
        actual !== undefined && Array.isArray(c.value) && !c.value.includes(actual as Primitive)
      );
    case "gt":
    case "gte":
    case "lt":
    case "lte": {
      if (typeof actual !== "number" || typeof c.value !== "number") return false;
      if (c.operator === "gt") return actual > c.value;
      if (c.operator === "gte") return actual >= c.value;
      if (c.operator === "lt") return actual < c.value;
      return actual <= c.value;
    }
  }
}

/** All conditions must pass (AND). An empty list passes. */
export function evaluateConditions(conditions: ReadonlyArray<Condition>, facts: unknown): boolean {
  return conditions.every((c) => evaluateCondition(c, facts));
}

/** Idempotency key for one action of one rule version for one event. */
export function actionKey(
  ruleId: string,
  ruleVersion: number,
  eventId: string,
  actionIndex: number,
): string {
  return createHash("sha256")
    .update(`${ruleId}:${ruleVersion}:${eventId}:${actionIndex}`)
    .digest("hex")
    .slice(0, 64);
}

/** Stable key so a reminder is created once, e.g. occurrenceKey("quote-follow-up", versionId, 1). */
export function occurrenceKey(kind: string, ...parts: Array<string | number>): string {
  return [kind, ...parts].join(":");
}

export const MAX_CASCADE_DEPTH = 3;

/** Stop rule loops: an event caused by a rule action carries depth+1. */
export function canCascade(depth: number, max = MAX_CASCADE_DEPTH): boolean {
  return depth < max;
}

/** Exponential backoff: 30s, 60s, 120s … capped at 1 hour. Jitter is added by the worker. */
export function retryDelayMs(attempt: number, baseMs = 30_000, maxMs = 3_600_000): number {
  if (!Number.isInteger(attempt) || attempt < 0)
    throw new Error("attempt must be a non-negative integer");
  return Math.min(maxMs, baseMs * 2 ** attempt);
}

export const MAX_ATTEMPTS = 8;
