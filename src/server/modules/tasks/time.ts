import { Temporal } from "@js-temporal/polyfill";
import { localDate, addDays, isBusinessDay, type BusinessCalendar } from "@/core/business-time";
import { invalid } from "@/server/errors";

export function deadline(local: string, zone: string) {
  try {
    const instant = Temporal.PlainDateTime.from(local).toZonedDateTime(zone, {
      disambiguation: "reject",
    });
    return new Date(instant.epochMilliseconds);
  } catch {
    throw invalid("DUE", "Choose an unambiguous local time outside the daylight-saving change.");
  }
}
export function period(
  due: Date | null,
  now: Date,
  zone: string,
): "today" | "upcoming" | "overdue" | "unscheduled" {
  if (!due) return "unscheduled";
  if (due < now) return "overdue";
  return localDate(due, zone) === localDate(now, zone) ? "today" : "upcoming";
}
export function timestamp(date: Date, zone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}
export function responseDue(
  now: Date,
  hours: number,
  calendar: BusinessCalendar & { timezone: string; businessStart: string; businessEnd: string },
) {
  let date = localDate(now, calendar.timezone);
  let remaining = hours * 3600000;
  const at = (time: string) =>
    Temporal.PlainDateTime.from(date + "T" + time).toZonedDateTime(calendar.timezone)
      .epochMilliseconds;
  for (let i = 0; i < 3660; i++, date = addDays(date, 1)) {
    if (!isBusinessDay(date, calendar)) continue;
    const start = Math.max(now.getTime(), at(calendar.businessStart));
    const available = Math.max(0, at(calendar.businessEnd) - start);
    if (available >= remaining) return new Date(start + remaining);
    remaining -= available;
  }
  throw invalid("CALENDAR", "Check company working days and hours.");
}
