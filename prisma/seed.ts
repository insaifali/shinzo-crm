/**
 * Seed data for LOCAL DEVELOPMENT ONLY (`npm run db:seed`).
 * Creates two fictional demo company accounts (to show multi-company Shinzo CRM): the first gets roles,
 * pipeline, catalog and sample records; the second gets roles and pipeline only.
 * Safe to run many times (upserts). Refuses to run in production.
 *
 * Users/memberships are NOT seeded: in Phase 3 the first person to sign in creates or joins an
 * organization through onboarding. All names below are fictional.
 */
import { config as loadEnv } from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { DEFAULT_ROLES } from "../src/core/permissions";
import { normalizeEmail, normalizePhone } from "../src/core/identity";

loadEnv({ path: ".env.local", quiet: true });

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to seed demo data in production.");
  process.exit(1);
}
const connectionString = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;
if (!connectionString) {
  console.error("Set DATABASE_URL (and DIRECT_DATABASE_URL) in .env.local first.");
  process.exit(1);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

async function seedCompany(slug: string, name: string) {
  const org = await prisma.organization.upsert({
    where: { slug },
    update: {},
    create: {
      name,
      slug,
      timezone: "Asia/Colombo",
      defaultCurrency: "LKR",
      countryCode: "LK",
      workingDays: [1, 2, 3, 4, 5],
    },
  });
  const organizationId = org.id;

  // Roles + permissions from the recommended defaults (spec §3)
  for (const def of DEFAULT_ROLES) {
    const role = await prisma.role.upsert({
      where: { organizationId_key: { organizationId, key: def.key } },
      update: { name: def.name },
      create: { organizationId, key: def.key, name: def.name, isSystem: true },
    });
    for (const grant of def.grants) {
      await prisma.rolePermission.upsert({
        where: { roleId_capability: { roleId: role.id, capability: grant.capability } },
        update: { scope: grant.scope },
        create: { roleId: role.id, capability: grant.capability, scope: grant.scope },
      });
    }
  }

  await prisma.team.upsert({
    where: { organizationId_name: { organizationId, name: "Sales" } },
    update: {},
    create: { organizationId, name: "Sales" },
  });

  const sources = [
    ["website", "Website form"],
    ["whatsapp", "WhatsApp"],
    ["email", "Email"],
    ["facebook", "Facebook / Instagram"],
    ["phone", "Phone call"],
    ["referral", "Referral"],
    ["manual", "Entered manually"],
  ] as const;
  for (const [key, name] of sources) {
    await prisma.leadSource.upsert({
      where: { organizationId_key: { organizationId, key } },
      update: { name },
      create: { organizationId, key, name },
    });
  }

  const pipeline = await prisma.pipeline.upsert({
    where: { organizationId_name: { organizationId, name: "Sales" } },
    update: {},
    create: { organizationId, name: "Sales", isDefault: true },
  });
  const stages = [
    ["Discovery", "OPEN", 10],
    ["Requirements confirmed", "OPEN", 25],
    ["Quotation prepared", "OPEN", 40],
    ["Quotation sent", "OPEN", 50],
    ["Negotiation", "OPEN", 70],
    ["Closed won", "WON", 100],
    ["Closed lost", "LOST", 0],
  ] as const;
  for (const [i, [name, stageType, probability]] of stages.entries()) {
    await prisma.pipelineStage.upsert({
      where: { pipelineId_name: { pipelineId: pipeline.id, name } },
      update: { sortOrder: i + 1, stageType, probability },
      create: {
        organizationId,
        pipelineId: pipeline.id,
        name,
        sortOrder: i + 1,
        stageType,
        probability,
      },
    });
  }

  // Default branding (Settings → Branding)
  for (const [key, value] of [
    ["brand.accent", slug === "demo-agency" ? "mint" : "violet"],
    ["brand.default_theme", "system"],
    ["brand.animations", "full"],
  ] as const) {
    await prisma.organizationSetting.upsert({
      where: { organizationId_key: { organizationId, key } },
      update: {},
      create: { organizationId, key, value },
    });
  }
  return org;
}

async function main() {
  const org = await seedCompany("demo-agency", "Demo Marketing Agency (sample)");
  const organizationId = org.id;
  const second = await seedCompany("demo-travel", "Demo Travel Co. (sample)");

  // SAMPLE tax rate. Real rates must be configured by the business and verified with the tax authority.
  const vat = await prisma.taxRate.upsert({
    where: { organizationId_name: { organizationId, name: "VAT (sample 18%)" } },
    update: {},
    create: { organizationId, name: "VAT (sample 18%)", ratePercent: "18" },
  });

  const catalog = [
    ["SMM-MONTH", "Social media management (monthly)", "month", "45000"],
    ["SHOOT-DAY", "Content photo shoot", "shoot", "25000"],
    ["ADS-SETUP", "Paid ads campaign setup", "campaign", "30000"],
    ["WEB-LP", "Landing page design", "page", "60000"],
  ] as const;
  for (const [code, name, unit, price] of catalog) {
    const item = await prisma.catalogItem.upsert({
      where: { organizationId_code: { organizationId, code } },
      update: { name, unit },
      create: { organizationId, code, name, unit, taxRateId: vat.id },
    });
    await prisma.catalogPrice.upsert({
      where: {
        catalogItemId_currency_effectiveFrom: {
          catalogItemId: item.id,
          currency: "LKR",
          effectiveFrom: new Date("2026-01-01T00:00:00Z"),
        },
      },
      update: { unitPrice: price },
      create: {
        organizationId,
        catalogItemId: item.id,
        currency: "LKR",
        unitPrice: price,
        effectiveFrom: new Date("2026-01-01T00:00:00Z"),
      },
    });
  }

  await prisma.approvalPolicy.upsert({
    where: { organizationId_currency: { organizationId, currency: "LKR" } },
    update: {},
    create: {
      organizationId,
      name: "Default LKR policy",
      currency: "LKR",
      maxDiscountPercent: "10",
      maxTotalWithoutApproval: "500000",
      requireApprovalOnPriceEdit: true,
    },
  });

  // Sample automation rule from spec §8 — DISABLED until an admin tests and enables it.
  const ruleName = "Follow up on unanswered quotation";
  const existingRule = await prisma.automationRule.findFirst({
    where: { organizationId, name: ruleName },
  });
  if (!existingRule) {
    await prisma.automationRule.create({
      data: {
        organizationId,
        name: ruleName,
        enabled: false,
        trigger: "quote.follow_up_due",
        conditions: [
          { field: "deal.status", operator: "equals", value: "open" },
          { field: "quote.response_received", operator: "equals", value: false },
        ],
        actions: [
          {
            type: "create_task",
            assignee: "deal.owner_id",
            title: "Follow up on quotation",
            priority: "high",
            dueInBusinessDays: 0,
          },
        ],
      },
    });
  }

  // Fictional sample contact + lead (the "John" example from the spec)
  const phone = normalizePhone("077 123 4567", "LK")!;
  const email = normalizeEmail("john@example-restaurant.lk")!;
  const existing = await prisma.contactIdentity.findFirst({
    where: { organizationId, normalizedIdentifier: phone },
  });
  if (!existing) {
    const whatsapp = await prisma.leadSource.findUniqueOrThrow({
      where: { organizationId_key: { organizationId, key: "whatsapp" } },
    });
    const john = await prisma.contact.create({
      data: {
        organizationId,
        firstName: "John",
        lastName: "Sample",
        jobTitle: "Restaurant owner",
        preferredChannel: "WHATSAPP",
      },
    });
    await prisma.contactIdentity.createMany({
      data: [
        {
          organizationId,
          contactId: john.id,
          channel: "PHONE",
          normalizedIdentifier: phone,
          verified: true,
          isPrimary: true,
        },
        {
          organizationId,
          contactId: john.id,
          channel: "EMAIL",
          normalizedIdentifier: email,
          verified: true,
        },
      ],
    });
    await prisma.lead.create({
      data: {
        organizationId,
        contactId: john.id,
        sourceId: whatsapp.id,
        serviceInterest: "Social media management",
        budget: "50000",
        budgetCurrency: "LKR",
      },
    });
  }

  console.log(`Seeded demo company accounts "${org.name}" and "${second.name}".`);
}

main()
  .catch((error) => {
    console.error("Seed failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
