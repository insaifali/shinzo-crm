import { z } from "zod";
import { id, optionalText, requiredText } from "./common";

const links = { contactId: id.optional(), leadId: id.optional(), dealId: id.optional() };
function hasLink(input: { contactId?: string; leadId?: string; dealId?: string }) {
  return Boolean(input.contactId || input.leadId || input.dealId);
}
const linkMessage = "Choose a contact, lead or deal";

export const createTaskSchema = z
  .object({
    ...links,
    title: requiredText(200),
    description: optionalText(5000),
    assigneeId: id,
    dueAt: z
      .string()
      .max(40)
      .pipe(z.iso.datetime({ offset: true })),
    priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).default("NORMAL"),
  })
  .strict()
  .refine(hasLink, linkMessage);

// Timeline notes use Activity.summary. Actor and timestamp come from the server.
export const createNoteSchema = z
  .object({
    ...links,
    summary: requiredText(1000),
  })
  .strict()
  .refine(hasLink, linkMessage);

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type CreateNoteInput = z.infer<typeof createNoteSchema>;
