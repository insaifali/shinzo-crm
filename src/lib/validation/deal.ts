import { z } from "zod";
import { amount, currency, id, isoDate, requiredText } from "./common";

export const createDealSchema = z
  .object({
    title: requiredText(200),
    contactId: id.optional(),
    companyId: id.optional(),
    pipelineId: id,
    stageId: id,
    value: amount,
    currency,
    expectedClose: isoDate.optional(),
  })
  .strict()
  .refine((d) => d.contactId || d.companyId, {
    message: "Choose a contact or company",
    path: ["contactId"],
  });

// The route supplies the deal ID. The server loads its current stage and outcome.
const version = z.int32().positive();
export const moveStageSchema = z.object({ stageId: id, version }).strict();

const explanation = requiredText(500).pipe(z.string().trim().min(3));
export const closeDealSchema = z.discriminatedUnion("result", [
  z.object({ result: z.literal("WON"), wonEvidence: explanation, version }).strict(),
  z.object({ result: z.literal("LOST"), lossReason: explanation, version }).strict(),
]);

export type CreateDealInput = z.infer<typeof createDealSchema>;
export type MoveStageInput = z.infer<typeof moveStageSchema>;
export type CloseDealInput = z.infer<typeof closeDealSchema>;
