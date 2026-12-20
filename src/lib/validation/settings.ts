import { z } from "zod";
import { currency, id, requiredText } from "./common";
import { timezone } from "./accounts";
import {
  GROUP_INFO,
  WEBHOOK_PROVIDERS,
  type SettingGroup,
  type WebhookProvider,
} from "@/core/settings-registry";
export const provider = z.enum(Object.keys(WEBHOOK_PROVIDERS) as WebhookProvider[]);
const time = z.iso.time({ precision: -1 });
export const edit = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("set"),
    key: requiredText(100),
    value: z.string().max(10000).nullable(),
  }),
  z.strictObject({
    op: z.literal("test"),
    group: z.enum(Object.keys(GROUP_INFO) as SettingGroup[]),
  }),
  z.strictObject({ op: z.literal("hook"), provider, previous: z.string().max(64).nullable() }),
  z.strictObject({ op: z.literal("token"), provider }),
  z.strictObject({ op: z.literal("suspend"), id }),
  z.strictObject({
    op: z.literal("holiday"),
    date: z.iso.date(),
    name: requiredText(100).nullable(),
  }),
  z.strictObject({
    op: z.literal("general"),
    version: z.iso.datetime(),
    name: requiredText(200),
    legal: z.string().trim().max(200),
    timezone,
    defaultCurrency: currency,
    countryCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/),
    businessStart: time,
    businessEnd: time,
    workingDays: z
      .array(z.number().int().min(1).max(7))
      .min(1)
      .max(7)
      .refine((days) => new Set(days).size === days.length),
    logoUrl: z.union([z.literal(""), z.url({ protocol: /^https$/ }).max(500)]).optional(),
    upload: z.string().max(700000).optional(),
    remove: z.boolean(),
  }),
]);
export type Edit = z.infer<typeof edit>;
