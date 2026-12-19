/** Human-readable document numbers, unique per organization (SYSTEM.md §6.12). */

export function formatDocumentNumber(prefix: "Q" | "INV", year: number, sequence: number): string {
  if (!Number.isInteger(sequence) || sequence < 1)
    throw new Error("sequence must be a positive integer");
  if (!Number.isInteger(year) || year < 2000 || year > 9999) throw new Error("invalid year");
  return `${prefix}-${year}-${String(sequence).padStart(4, "0")}`;
}

const NUMBER_RE = /^(Q|INV)-(\d{4})-(\d{4,})$/;

export function parseDocumentNumber(
  value: string,
): { prefix: "Q" | "INV"; year: number; sequence: number } | null {
  const m = NUMBER_RE.exec(value);
  if (!m) return null;
  return { prefix: m[1] as "Q" | "INV", year: Number(m[2]), sequence: Number(m[3]) };
}

/** Next sequence for a year, given the highest number already used (or null). */
export function nextSequence(lastUsed: string | null, year: number): number {
  if (!lastUsed) return 1;
  const parsed = parseDocumentNumber(lastUsed);
  if (!parsed || parsed.year !== year) return 1;
  return parsed.sequence + 1;
}
