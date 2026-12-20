import { z } from "zod";
import { id, requiredText } from "./common";
import { createTaskSchema, createNoteSchema } from "./task";
export const target = z.enum(["contact", "lead", "deal"]);
export type Target = z.infer<typeof target>;
const link = { target, recordId: id };
const work = { requestId: id, ...link };
export const workCommand = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("create"),
    ...work,
    title: createTaskSchema.shape.title,
    description: createTaskSchema.shape.description,
    priority: createTaskSchema.shape.priority,
    assigneeId: id,
    due: z.iso.datetime({ local: true, precision: -1 }).refine((v) => !v.endsWith("Z")),
  }),
  z.strictObject({
    op: z.literal("log"),
    ...work,
    type: z.enum(["CALL", "MEETING", "NOTE"]),
    summary: createNoteSchema.shape.summary,
  }),
  z.strictObject({ op: z.literal("complete"), id }),
  z.strictObject({ op: z.literal("cancel"), id }),
]);
export type Work = z.infer<typeof workCommand>;
export const occurrence = requiredText(200);
export const timelinePage = z.coerce.number().int().positive().max(100000).default(1);
export const taskFilter = z.strictObject({
  view: z.enum(["mine", "team"]).default("mine"),
  period: z.enum(["open", "today", "overdue", "upcoming", "unscheduled", "closed"]).default("open"),
});
