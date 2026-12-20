import "server-only";
import { automaticTask } from "../tasks/events";
import { createHash } from "node:crypto";
import { resolveIdentity, type IdentityChannel } from "@/core/identity";
import { isValidWebhookKey } from "@/core/settings-registry";
import { websiteInquirySchema } from "@/lib/validation/lead";
import { rawDb } from "@/server/db";
import { forbidden, invalid, notFound } from "@/server/errors";
import { readOrganizationSetting } from "@/server/settings";
import { normalize } from "../contacts/identity";
import { capture, event, locked } from "./service";

const bad = () => invalid("INQUIRY", "Check your contact details, message and consent.");
export async function inquiry(key: string, origin: string | null, body: unknown) {
  if (!isValidWebhookKey(key)) throw notFound();
  // rawDb: public integration key establishes tenancy before any CRM data is read.
  const integration = await rawDb().integration.findFirst({
    where: {
      webhookKey: key,
      provider: "WEBSITE_FORM",
      status: "CONNECTED",
      organization: { status: "ACTIVE" },
    },
    select: { id: true, organizationId: true },
  });
  if (!integration) throw notFound();
  const { organizationId, id: integrationId } = integration;
  const allowed = await readOrganizationSetting(organizationId, "form.allowed_origins");
  if (!origin || !allowed?.split(",").some((s) => URL.parse(s.trim())?.origin === origin))
    throw forbidden();
  const success =
    (await readOrganizationSetting(organizationId, "form.success_message")) ?? "Thank you.";
  if (body && typeof body === "object" && "website" in body && body.website) return success;
  const parsed = websiteInquirySchema.safeParse(body);
  if (!parsed.success) throw bad();
  const data = parsed.data;
  const actor = { organizationId, integrationId };
  await locked(organizationId, async (tx) => {
    if (
      !(await tx.integration.findFirst({
        where: { id: integrationId, webhookKey: key, status: "CONNECTED" },
      }))
    )
      throw notFound();
    const org = await tx.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: { countryCode: true },
    });
    const incoming = normalize(data, org.countryCode);
    const known = await tx.contactIdentity.findMany({
      where: {
        normalizedIdentifier: { in: incoming.map((i) => i.value) },
        channel: { in: ["EMAIL", "PHONE", "WHATSAPP", "SMS"] },
      },
    });
    const match = resolveIdentity(
      incoming,
      known.map((k) => ({
        contactId: k.contactId,
        channel: k.channel as IdentityChannel,
        value: k.normalizedIdentifier,
        verified: k.verified,
      })),
    );
    // Group repeats only within this form thread. A submitted address is not proof of identity.
    const externalThreadId = createHash("sha256").update(JSON.stringify(incoming)).digest("hex");
    const thread = await tx.conversation.findFirst({ where: { integrationId, externalThreadId } });
    const candidates = [...new Set(known.map((k) => k.contactId))].sort();
    const contactId = match.kind === "MATCH" ? match.contactId : thread?.contactId;
    let contact = contactId
      ? await tx.contact.findFirst({
          where: { id: contactId, archivedAt: null, mergedIntoId: null },
        })
      : null;
    if (
      match.kind === "AMBIGUOUS" ||
      candidates.some((id) => id !== contact?.id) ||
      (thread && thread.contactId !== contact?.id)
    ) {
      const conflict = await tx.identityConflict.create({
        data: {
          organizationId,
          identifier: incoming[0]!.value,
          candidateIds: candidates,
          reason: "Website inquiry needs identity verification",
        },
      });
      await automaticTask(tx, organizationId, {
        title: "Review website inquiry identities",
        description: data.message,
        occurrenceKey: "identity:" + conflict.id,
      });
      await event(tx, actor, "identity_conflict.created", conflict.id);
      return;
    }
    if (!contact) {
      const name = Array.from(data.name);
      contact = await tx.contact.create({
        data: {
          organizationId,
          firstName: name.slice(0, 100).join(""),
          lastName: name.slice(100).join("") || null,
        },
      });
      await tx.contactIdentity.createMany({
        data: incoming.map((v) => ({
          organizationId,
          contactId: contact!.id,
          channel: v.channel,
          normalizedIdentifier: v.value,
          verified: false,
          isPrimary: true,
        })),
      });
      await event(tx, actor, "contact.created", contact.id);
    }
    const id = contact.id;
    const current = await tx.lead.findFirst({
      where: { contactId: id, status: { in: ["NEW", "CONTACTED", "QUALIFIED"] } },
      orderBy: { createdAt: "desc" },
    });
    const lead =
      current ??
      (await capture(tx, actor, contact, {
        contactId: id,
        sourceKey: "website",
        campaign: undefined,
        priority: "NORMAL",
        serviceInterest: data.serviceInterest,
      }));
    const now = new Date();
    const existing =
      thread ??
      (await tx.conversation.findFirst({
        where: { contactId: id, integrationId, channel: "WEBSITE_FORM" },
        orderBy: { createdAt: "desc" },
      }));
    const state = { assignedUserId: lead.ownerId, lastMessageAt: now, status: "OPEN" as const };
    const conversation = existing
      ? await tx.conversation.update({ where: { id: existing.id }, data: state })
      : await tx.conversation.create({
          data: {
            ...state,
            organizationId,
            contactId: id,
            integrationId,
            externalThreadId,
            channel: "WEBSITE_FORM",
          },
        });
    await tx.message.create({
      data: {
        organizationId,
        conversationId: conversation.id,
        integrationId,
        direction: "INBOUND",
        status: "RECEIVED",
        body: data.message,
      },
    });
    const prefs = incoming
      .filter(
        (v) =>
          !known.length ||
          known.some((k) => k.normalizedIdentifier === v.value && k.contactId === id),
      )
      .flatMap((v) =>
        (["SERVICE_UPDATES", "MARKETING"] as const).map((purpose) => ({
          organizationId,
          contactId: id,
          channel: v.channel,
          purpose,
          status:
            purpose === "SERVICE_UPDATES" || data.marketingOptIn
              ? ("GRANTED" as const)
              : ("UNKNOWN" as const),
          source: "website_form_checkbox",
        })),
      );
    // Existing withdrawals must never be overwritten by an unauthenticated submission.
    if (prefs.length) await tx.consentPreference.createMany({ data: prefs, skipDuplicates: true });
    await event(tx, actor, "conversation.inquiry", conversation.id, {
      leadId: lead.id,
      consentToContact: 1,
      marketingOptIn: Number(data.marketingOptIn),
    });
  });
  return success;
}
