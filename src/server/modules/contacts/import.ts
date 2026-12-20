import "server-only";
import { randomUUID } from "node:crypto";
import { parse } from "csv-parse/sync";
import { createContactSchema } from "@/lib/validation/contact";
import type { Command } from "@/lib/validation/people";
import { invalid, conflict } from "@/server/errors";
import { identities, matcher, normalize, queue } from "./identity";
import type { Ctx, Tx } from "./access";
export type Preview = {
  number: number;
  name: string;
  email: string;
  phone: string;
  status: string;
  open?: string;
  ready: boolean;
  review?: boolean;
};
export function readCsv(csv: string) {
  const error = () =>
    invalid("CSV", "Use a UTF-8 CSV with a header, up to 100 rows, 30 columns and 200 KB.");
  if (Buffer.byteLength(csv) > 200000 || csv.includes("\0")) throw error();
  let rows: string[][];
  try {
    rows = parse(csv, {
      bom: true,
      trim: true,
      skip_empty_lines: true,
      max_record_size: 8192,
      relax_column_count: true,
      to: 102,
    });
  } catch {
    throw error();
  }
  const headers = rows.shift();
  if (
    !headers ||
    !rows.length ||
    rows.length > 100 ||
    headers.length > 30 ||
    headers.some((h) => !h || h.length > 100)
  )
    throw error();
  return { headers, rows };
}
// Apply only when writing spreadsheets. Imported names and E.164 phones stay intact.
export function spreadsheetCell(value: string) {
  return /^[\s]*[=+@-]/.test(value) ? "'" + value : value;
}
export async function csvImport(
  tx: Tx,
  ctx: Ctx,
  input: Extract<Command, { op: "headers" | "preview" | "import" }>,
) {
  const { headers, rows } = readCsv(input.csv);
  if (input.op === "headers") return { headers, message: "Map the columns below." };
  const { organizationId, membershipId: ownerId } = ctx;
  const { countryCode } = await tx.organization.findUniqueOrThrow({
    where: { id: organizationId },
  });
  const parsed = rows.map((row, i) => {
    const mapped = Object.fromEntries(
      Object.entries(input.mapping).map(([k, n]) => [k, row[n!]?.trim() || undefined]),
    );
    const base = {
      number: i + 2,
      name: [mapped.firstName, mapped.lastName].filter(Boolean).join(" "),
      email: mapped.email ?? "",
      phone: mapped.phone ?? "",
    };
    const result = createContactSchema.safeParse(mapped);
    if (row.length !== headers.length) return { base, error: "Wrong number of columns" };
    if (!result.success)
      return {
        base,
        error: "Check " + result.error.issues.map((issue) => issue.path[0]).join(", "),
      };
    try {
      return { base, values: normalize(result.data, countryCode), data: result.data };
    } catch {
      return { base, error: "Invalid phone or email" };
    }
  });
  const resolve = await matcher(
    tx,
    ctx,
    parsed.flatMap((r) => r.values ?? []),
  );
  const seen = new Set<string>();
  const preview: Preview[] = [];
  const contacts = [];
  const links = [];
  const reviews = [];
  for (const [i, row] of parsed.entries()) {
    const skip = (status: string, open?: string, review = false) =>
      preview.push({ ...row.base, status, open, review, ready: false });
    if (!row.values || !row.data) {
      skip(row.error ?? "Check row");
      continue;
    }
    const match = resolve(row.values);
    if (match.kind === "AMBIGUOUS") {
      reviews.push({ ids: match.contactIds, value: row.values[0]!.value });
      skip("Conflicting matches · queue for review", undefined, true);
      continue;
    }
    if (match.kind !== "NEW") {
      skip("Already recorded", match.kind === "MATCH" ? match.open : undefined);
      continue;
    }
    if (row.values.some((v) => seen.has(v.value))) {
      skip("Repeated in file");
      continue;
    }
    row.values.forEach((v) => seen.add(v.value));
    preview.push({ ...row.base, ready: true, status: "Ready" });
    if (input.op === "import" && input.rows.includes(i)) {
      const id = randomUUID();
      const { firstName, lastName, jobTitle } = row.data;
      contacts.push({ id, organizationId, ownerId, firstName, lastName, jobTitle });
      links.push(...identities(organizationId, id, row.values));
    }
  }
  if (input.op === "preview")
    return { preview, message: "Check every row. Duplicates and errors will be skipped." };
  if (contacts.length !== input.rows.length)
    throw conflict("Matches changed. Preview the file again.");
  if (!contacts.length && !reviews.length) throw conflict("No rows to import. Preview again.");
  if (contacts.length) {
    await tx.contact.createMany({ data: contacts });
    await tx.contactIdentity.createMany({ data: links });
    const correlationId = randomUUID();
    await tx.auditLog.createMany({
      data: contacts.map((c) => ({
        organizationId,
        actorType: "USER" as const,
        actorId: ownerId,
        action: "contact.imported",
        targetType: "contact",
        targetId: c.id,
        correlationId,
      })),
    });
    await tx.outboxEvent.createMany({
      data: contacts.map((c) => ({
        organizationId,
        eventType: "contact.created",
        aggregateType: "contact",
        aggregateId: c.id,
        payload: {},
        correlationId,
      })),
    });
  }
  for (const review of reviews) await queue(tx, ctx, review.ids, review.value);
  return { message: "Imported " + contacts.length + " contacts.", href: "/contacts" };
}
