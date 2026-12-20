import { z } from "zod";
import { id, requiredText, optionalText, email, phone } from "./common";
import { createCompanySchema } from "./company";
import { createContactSchema } from "./contact";
export const stages = ["LEAD", "PROSPECT", "CUSTOMER", "FORMER_CUSTOMER"] as const;
export const channels = [
  "EMAIL",
  "PHONE",
  "WHATSAPP",
  "SMS",
  "MESSENGER",
  "INSTAGRAM",
  "OTHER",
] as const;
export const columns = ["firstName", "lastName", "email", "phone", "jobTitle"] as const;
const version = z.coerce.number().int().positive();
const contact = { id, version };
const company = { id, stamp: z.iso.datetime() };
const verified = z.literal("confirmed");
const fields = {
  firstName: requiredText(100),
  lastName: optionalText(100),
  jobTitle: optionalText(150),
  companyId: id.optional(),
  preferredChannel: z.enum(channels).optional(),
  lifecycleState: z.enum(stages),
};
const csv = z.string().min(1).max(200000);
const index = z.number().int().min(0).max(29);
const mapping = z
  .strictObject({
    firstName: index,
    lastName: index.optional(),
    email: index.optional(),
    phone: index.optional(),
    jobTitle: index.optional(),
  })
  .refine(
    (v) =>
      (v.email !== undefined || v.phone !== undefined) &&
      new Set(Object.values(v)).size === Object.keys(v).length,
  );
export const command = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("company"), requestId: id, ...createCompanySchema.shape }),
  z.strictObject({ op: z.literal("editCompany"), ...company, ...createCompanySchema.shape }),
  z.strictObject({ op: z.literal("archiveCompany"), ...company }),
  z
    .strictObject({ op: z.literal("create"), ...createContactSchema.shape, verified })
    .refine((v) => v.email || v.phone),
  z.strictObject({ op: z.literal("edit"), ...contact, ...fields }),
  z.strictObject({ op: z.literal("archive"), ...contact }),
  z
    .strictObject({
      op: z.literal("identity"),
      ...contact,
      verified,
      email: email.optional(),
      phone: phone.optional(),
      channel: z.enum(["PHONE", "WHATSAPP", "SMS"]).optional(),
    })
    .refine((v) => v.email || v.phone),
  z.strictObject({
    op: z.literal("consent"),
    ...contact,
    channel: z.enum(channels),
    status: z.enum(["UNKNOWN", "GRANTED", "WITHDRAWN"]),
    purpose: z.enum(["TRANSACTIONAL", "MARKETING", "SERVICE_UPDATES"]),
    source: requiredText(200),
  }),
  z
    .strictObject({
      op: z.literal("merge"),
      ...contact,
      other: id,
      otherVersion: version,
      keep: id,
    })
    .refine((v) => v.id !== v.other && [v.id, v.other].includes(v.keep)),
  z.strictObject({ op: z.literal("separate"), id, candidates: z.array(id).min(2).max(10) }),
  z.strictObject({ op: z.literal("headers"), csv }),
  z.strictObject({ op: z.literal("preview"), csv, mapping }),
  z.strictObject({
    op: z.literal("import"),
    csv,
    mapping,
    verified,
    rows: z.array(z.number().int().min(0).max(99)).max(100),
  }),
]);
export type Command = z.infer<typeof command>;
export const filters = z.strictObject({
  q: z.string().trim().max(100).default(""),
  owner: z.union([id, z.literal(""), z.literal("none")]).default(""),
  stage: z.union([z.enum(stages), z.literal("")]).default(""),
  page: z.coerce.number().int().min(1).max(100000).default(1),
});
