import { z } from "zod";
import { amount, currency, email, id, optionalText, phone, requiredText, text } from "./common";

export const createLeadSchema = z
  .object({
    contactId: id,
    sourceKey: requiredText(50),
    serviceInterest: optionalText(200),
    budget: amount.optional(),
    budgetCurrency: currency.optional(),
    campaign: optionalText(200),
    priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).default("NORMAL"),
  })
  .strict()
  .refine((l) => !l.budget || l.budgetCurrency, {
    message: "Choose a currency for the budget",
    path: ["budgetCurrency"],
  });

/** Human qualification decision (POST /api/v1/leads/:id/qualify). */
export const qualifyLeadSchema = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("QUALIFIED"), notes: optionalText(5000) }).strict(),
  z
    .object({
      decision: z.literal("DISQUALIFIED"),
      reason: requiredText(500).pipe(z.string().min(3)),
    })
    .strict(),
]);

/**
 * Public website form. No organizationId here — the server derives it from the form's integration key.
 * `website` is a honeypot field: real users never see or fill it.
 */
export const websiteInquirySchema = z
  .object({
    name: requiredText(200),
    email: email.optional(),
    phone: phone.optional(),
    message: requiredText(5000),
    serviceInterest: optionalText(200),
    consentToContact: z.literal(true, { message: "Please agree so we can reply to you" }),
    marketingOptIn: z.boolean().default(false),
    website: text(200).optional(),
  })
  .strict()
  .refine((f) => f.email || f.phone, {
    message: "Add an email or a phone number",
    path: ["email"],
  });

export type WebsiteInquiry = z.infer<typeof websiteInquirySchema>;
