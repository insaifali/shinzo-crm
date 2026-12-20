import { z } from "zod";
import { amount, currency, id, isoDate, requiredText } from "./common";
import { moveStageSchema, closeDealSchema, createDealSchema } from "./deal";

export const endpoints = z.enum(["stage", "close", "reopen", "edit"]);
export const dealRequest = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("stage"), body: moveStageSchema }),
  z.strictObject({ action: z.literal("close"), body: closeDealSchema }),
  z.strictObject({ action: z.literal("reopen"), body: moveStageSchema }),
  z.strictObject({
    action: z.literal("edit"),
    body: z.strictObject({
      version: z.int32().positive(),
      title: requiredText(200),
      value: amount,
      currency,
      expectedClose: isoDate.optional(),
    }),
  }),
]);
export type DealRequest = z.infer<typeof dealRequest>;
export const newDeal = z.strictObject({ requestId: id, data: createDealSchema });
export const stageSettings = z.strictObject({
  pipelineId: id,
  id: id.optional(),
  name: requiredText(100),
  probability: z.coerce.number().int().min(0).max(100),
  position: z.coerce.number().int().positive(),
  revision: z.string().max(20000),
});
export const pipelineQuery = z.strictObject({
  pipeline: id.optional(),
  stage: id.or(z.literal("")).optional(),
  view: z.enum(["board", "table"]).default("board"),
  outcome: z.enum(["", "OPEN", "WON", "LOST"]).default(""),
  q: z.string().trim().max(100).default(""),
  mine: z.literal("yes").optional(),
});
