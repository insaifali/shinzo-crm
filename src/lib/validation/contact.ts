import { z } from "zod";
import { email, id, optionalText, phone, requiredText } from "./common";

export const createContactSchema = z
  .object({
    firstName: requiredText(100),
    lastName: optionalText(100),
    jobTitle: optionalText(150),
    companyId: id.optional(),
    email: email.optional(),
    phone: phone.optional(),
    preferredChannel: z
      .enum(["EMAIL", "PHONE", "WHATSAPP", "MESSENGER", "INSTAGRAM", "SMS", "OTHER"])
      .optional(),
  })
  .strict()
  .refine((c) => c.email || c.phone, {
    message: "Add an email or a phone number",
    path: ["email"],
  });

export type CreateContactInput = z.infer<typeof createContactSchema>;
