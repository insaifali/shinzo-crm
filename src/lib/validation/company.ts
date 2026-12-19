import { z } from "zod";
import { requiredText } from "./common";

export const createCompanySchema = z
  .object({
    name: requiredText(200),
    domain: z.string().trim().toLowerCase().max(253).pipe(z.hostname()).optional(),
  })
  .strict();

export type CreateCompanyInput = z.infer<typeof createCompanySchema>;
