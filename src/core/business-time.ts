/**
 * Business days and dates in the organization's timezone (SYSTEM.md §6.8).
 * Dates are "YYYY-MM-DD" strings so there is no hidden timezone shift.
 */

export interface BusinessCalendar {
  /** ISO weekdays that are working days: 1=Mon … 7=Sun */
  workingDays: ReadonlyArray<number>;
  /** "YYYY-MM-DD" holidays */
  holidays: ReadonlyArray<string>;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseDate(date: string): Date {
  if (!DATE_RE.test(date)) throw new Error(`Invalid date: ${date}`);
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== date) {
    throw new Error(`Invalid date: ${date}`);
  }
  return d;
}

function format(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function isoWeekday(date: string): number {
  const day = parseDate(date).getUTCDay();
  return day === 0 ? 7 : day;
}

export function isBusinessDay(date: string, cal: BusinessCalendar): boolean {
  return cal.workingDays.includes(isoWeekday(date)) && !cal.holidays.includes(date);
}

export function addDays(date: string, days: number): string {
  const d = parseDate(date);
  d.setUTCDate(d.getUTCDate() + days);
  return format(d);
}

/** Add n business days, counting from the day AFTER start. n=0 returns start. */
export function addBusinessDays(start: string, n: number, cal: BusinessCalendar): string {
  if (!Number.isInteger(n) || n < 0) throw new Error("n must be a non-negative integer");
  if (cal.workingDays.length === 0) throw new Error("Calendar has no working days");
  let current = start;
  let remaining = n;
  let guard = 0;
  while (remaining > 0) {
    current = addDays(current, 1);
    if (isBusinessDay(current, cal)) remaining -= 1;
    if (++guard > 3660) throw new Error("Calendar has too many holidays");
  }
  return current;
}

/** The local calendar date of an instant in an IANA timezone, e.g. "Asia/Colombo". */
export function localDate(instant: Date, timeZone: string): string {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

/** Follow-up date for "no reply after N business days" (spec §8). */
export function followUpDate(
  sentAt: Date,
  timeZone: string,
  businessDays: number,
  cal: BusinessCalendar,
): string {
  return addBusinessDays(localDate(sentAt, timeZone), businessDays, cal);
}
