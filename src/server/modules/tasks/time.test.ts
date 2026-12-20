import { expect, it } from "vitest";
import { deadline, period, responseDue } from "./time";
import { workCommand } from "@/lib/validation/work";
import { randomUUID } from "node:crypto";

it("interprets company time independently of the browser and splits days at local midnight", () => {
  const zone = "Asia/Colombo",
    now = new Date("2026-12-20T18:00:00Z");
  expect(deadline("2026-12-20T23:30", zone)).toEqual(now);
  expect(period(new Date(now.getTime() - 1), now, zone)).toBe("overdue");
  expect(period(deadline("2026-12-20T23:59", zone), now, zone)).toBe("today");
  expect(period(deadline("2026-12-21T00:00", zone), now, zone)).toBe("upcoming");
  expect(period(null, now, zone)).toBe("unscheduled");
});
it("rejects ambiguous or nonexistent local deadlines", () => {
  for (const local of ["2026-03-08T02:30", "2026-11-01T01:30"])
    expect(() => deadline(local, "America/New_York")).toThrow(/unambiguous/);
});
it("carries response hours over a weekend and a holiday in the company's timezone", () => {
  const timezone = "Asia/Colombo";
  expect(
    responseDue(deadline("2026-12-18T16:00", timezone), 4, {
      timezone,
      workingDays: [1, 2, 3, 4, 5],
      holidays: ["2026-12-21"],
      businessStart: "09:00",
      businessEnd: "17:00",
    }),
  ).toEqual(deadline("2026-12-22T12:00", timezone));
});
it("rejects forged actors, automatic task keys and synthetic status entries", () => {
  const base = { requestId: randomUUID(), recordId: randomUUID(), target: "contact" };
  const note = { ...base, op: "log", summary: "<b>Plain text</b>", type: "NOTE" };
  expect(workCommand.parse(note)).toEqual(note);
  for (const extra of [
    { actorId: randomUUID() },
    { type: "STATUS_CHANGE" },
    { occurrenceKey: "other" },
  ])
    expect(workCommand.safeParse({ ...note, ...extra }).success).toBe(false);
  const task = {
    ...base,
    op: "create",
    title: "Call",
    assigneeId: randomUUID(),
    due: "2026-12-21T08:30",
  };
  expect(workCommand.safeParse(task).success).toBe(true);
  expect(
    workCommand.safeParse({ ...task, source: "AUTOMATION", occurrenceKey: "test" }).success,
  ).toBe(false);
});
