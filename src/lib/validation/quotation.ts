import { z } from "zod";
import {
  amount,
  clientRequestId,
  currency,
  id,
  isoDate,
  optionalText,
  percent,
  requiredText,
} from "./common";

export const quoteLineSchema = z
  .object({
    catalogItemId: id.optional(),
    description: requiredText(2000),
    quantity: amount.refine((v) => Number(v) > 0, { message: "Quantity must be more than 0" }),
    /** Server re-reads the catalog price; a different value here is treated as a manual override needing approval. */
    unitPrice: amount,
    discountType: z.enum(["NONE", "PERCENT", "FIXED"]).default("NONE"),
    discountValue: amount.default("0"),
    taxRateId: id.optional(),
  })
  .strict()
  .refine((l) => l.discountType !== "PERCENT" || percent.safeParse(l.discountValue).success, {
    message: "Percentage discount must be 0–100",
    path: ["discountValue"],
  });

export const createQuotationSchema = z
  .object({
    dealId: id,
    currency,
    validUntil: isoDate,
    terms: optionalText(10000),
    lines: z.array(quoteLineSchema).min(1, { message: "Add at least one line" }).max(200),
  })
  .strict();

export const sendQuotationSchema = z
  .object({
    versionId: id,
    channel: z.enum(["EMAIL", "WHATSAPP", "DOWNLOAD"]),
    clientRequestId,
  })
  .strict();
