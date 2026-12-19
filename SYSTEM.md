# SYSTEM.md — Shinzo CRM build specification

**Read this first.** This is the single source of truth for building the CRM. The full functional
specification (every screen, flow and module in detail) is in `docs/CRM-SPEC-v1.md`. Where the two
differ, **this file wins** — it records the build decisions.

- Version: 0.1 (starter) · Last updated: 19 December 2026
- Product: **Shinzo CRM** — automation-first, human-controlled, multi-company (multi-tenant) CRM
- Brand rules: the app is called "Shinzo CRM"; the active company's name (and logo) shows directly
  under it; every page footer reads **"Developed by Shinzo Solutions"**
- Configuration rule: all API keys, provider settings and webhooks are managed in the app's
  **Settings** (§6.13) — only five bootstrap values live in `.env.local`
- Example business used throughout: a marketing agency (configurable for travel agencies, car dealers,
  institutes, real estate and other sales teams)

> **Core principle:** automate the work _surrounding_ human interactions, never the human interactions
> themselves. People qualify, negotiate, approve and close. The system captures, routes, calculates,
> reminds and keeps the record.

---

## Contents

1. What the system does
2. Accuracy and trust
3. Tech stack (exact versions)
4. Architecture and folder structure
5. Database design and seed data
6. Core logic with worked examples
7. Design system
8. Security, privacy and ethics
9. Testing checklist
10. Git workflow and hosting plan
11. Glossary

---

## 1. What the system does

| #   | Feature                  | What it does                                                                                                                                    | Who decides                          | Build phase   |
| --- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ------------- |
| F1  | Company accounts & roles | Many companies, each with its own isolated Shinzo CRM account; invites, roles, teams, permission scopes                                         | Admin                                | 3             |
| F2  | Contacts & companies     | One record per person/company; identity matching on email/phone/verified ids; duplicate review & merge                                          | Employee confirms merges             | 6             |
| F3  | Leads                    | Capture from website form/manual/integrations; route to an owner; human qualify/disqualify; convert to deal (once)                              | Employee                             | 7             |
| F4  | Pipeline & deals         | Custom stages, Kanban + table, stage history, close won/lost with evidence/reason                                                               | Employee                             | 8             |
| F5  | Tasks & activities       | Follow-ups, calls, meetings, notes; automated reminders without duplicates                                                                      | Employee completes                   | 9             |
| F6  | Automation engine        | Deterministic Trigger → Condition → Action rules; outbox + worker; retries; review queue                                                        | Admin configures                     | 10            |
| F7  | Unified inbox            | Messages from connected channels; employee-written replies; delivery states; internal notes                                                     | Employee writes & sends              | 11            |
| F8  | Catalog & quotations     | Products/services with dated prices; quote versions; approvals bound to exact content; PDF                                                      | Employee prepares, approver approves | 12            |
| F9  | Invoices & payments      | Draft/issue invoices or mirror accounting system; verified payment events; reconciliation                                                       | Finance                              | 13 (optional) |
| F10 | Contracts & retention    | Contracts, onboarding checklist, renewal reminders                                                                                              | Account manager                      | 14            |
| F11 | Dashboard                | Work for the logged-in user: new/unassigned, overdue, approvals, alerts                                                                         | —                                    | 15            |
| F12 | Reports & exports        | Defined metrics per currency, drillable, permission-filtered, audited exports                                                                   | Manager                              | 16            |
| F13 | Privacy tools            | Data-subject requests (access/correct/erase), consent records, retention                                                                        | Admin                                | 18            |
| F14 | Exception center         | Failed webhooks, stale connections, conflicts, quarantined payments                                                                             | Admin / finance                      | 10 onwards    |
| F15 | Settings center          | Company settings, branding, integrations, API keys (write-only, encrypted), webhook URLs and verify tokens; platform settings for Shinzo admins | Admin                                | 5             |

**Not in scope (non-goals):** autonomous AI sales replies, automatic negotiation/qualification/closing,
scraping or unofficial WhatsApp automation, unsolicited marketing, full accounting/ERP.
Optional AI features (summaries, draft text for review) may come only after Phase 19 and must never
send messages or make decisions.

**MVP pilot boundary:** Phases 0–11 (core CRM + one communication integration + basic task automation).
Quotes, billing and advanced reporting follow after real users have validated the sales workflow.

---

## 2. Accuracy and trust

| Risk             | How we make it correct                                                                                                                                                                                                              |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Money totals     | `decimal.js` + `Decimal(19,4)` columns. Never JS `number`. Half-up rounding to the currency's ISO-4217 minor unit at defined points only (§6.1–6.2).                                                                                |
| Tax rates        | Never hard-coded. Each organization configures its own tax rates. Seed data uses a **"VAT (sample 18%)"** label — the business must verify current rates with its tax authority (Sri Lanka: Inland Revenue Department, ird.gov.lk). |
| Currencies       | Amounts in different currencies are never added together. Reports group by currency. Conversion only with an explicit rate source + date (not in v1).                                                                               |
| Quotations       | Totals computed on the server from catalog snapshots; approval bound to a SHA-256 hash of the exact version; sent versions immutable.                                                                                               |
| Payments         | Only signed/verified provider events change balances. Each provider transaction applied once. Mismatches quarantined. Never "paid" from a redirect, screenshot or message.                                                          |
| Message delivery | Status only advances from provider confirmations. "Submitted" ≠ "Delivered".                                                                                                                                                        |
| Identity         | Match only on normalized email / E.164 phone / verified provider id. Several candidates → human review. Names never used to match.                                                                                                  |
| Reports          | Every metric has a written definition (§6.11). Zero denominators show N/A. Booked sales ≠ cash ≠ accounting revenue.                                                                                                                |
| Dates            | Stored in UTC; business days computed in the organization's timezone with its working days and holidays.                                                                                                                            |
| Automation       | Deterministic rules, idempotency keys, conditions re-checked before delayed actions fire.                                                                                                                                           |

Every core rule lives in `src/core/` as a pure function with unit tests built from the worked examples below.

---

## 3. Tech stack (exact versions)

Versions verified against the npm registry on **19 December 2026**. Re-verify with `npm outdated`
in Phase 0.

| Layer                 | Choice                                         | Version                          | Why                                                                                                 |
| --------------------- | ---------------------------------------------- | -------------------------------- | --------------------------------------------------------------------------------------------------- |
| Runtime               | Node.js LTS                                    | 24 (`.nvmrc`), minimum 22.12     | Current LTS line                                                                                    |
| Framework             | Next.js (App Router, Turbopack)                | 16.5.3                           | One app for UI + API; server components keep data on the server                                     |
| UI                    | React                                          | 19.3.1                           | Required by Next 16                                                                                 |
| Language              | TypeScript                                     | 6.0.3                            | **Not 7.x yet**: TS 7 is the new native compiler and `typescript-eslint` only supports `<6.1` today |
| Styling               | Tailwind CSS (+ `@tailwindcss/postcss`)        | 4.3.5                            | Tokens in CSS (`@theme`), no config file                                                            |
| Database              | PostgreSQL on Neon                             | 16+                              | Relational integrity, row-level security later                                                      |
| ORM                   | Prisma + `@prisma/adapter-pg` + `pg`           | 7.10.1 / 8.23.1                  | Typed queries, reviewed migrations. **Not 8.x**: Prisma 8 is still a release candidate              |
| Validation            | Zod                                            | 4.6.7                            | One schema per input, server-side                                                                   |
| Money                 | decimal.js                                     | 10.6.0                           | Exact decimal arithmetic                                                                            |
| Phone numbers         | libphonenumber-js                              | 1.13.19                          | E.164 normalization for identity matching                                                           |
| Fonts                 | Geist (local files, no Google request)         | 1.10.0                           | Clean UI font + tabular mono for numbers                                                            |
| Auth (Phase 3)        | Clerk (`@clerk/nextjs`)                        | 7.15.3 at time of writing        | Proven auth, MFA, sessions. Passwords never touch our DB                                            |
| Jobs (Phase 10)       | BullMQ + ioredis on Upstash Redis              | 6.9.0 / 6.2.0 at time of writing | Delayed jobs, retries, rate limits                                                                  |
| Tests                 | Vitest (+ coverage-v8); Playwright in Phase 19 | 5.1.2                            | Fast unit tests                                                                                     |
| Lint/format           | ESLint + eslint-config-next, Prettier          | 9.39.5 / 16.5.3, 3.10.3          | **ESLint 9, not 10**: Next's bundled plugins don't declare ESLint 10 support yet                    |
| Icons                 | lucide-react                                   | 1.94.0                           | Consistent, accessible icon set                                                                     |
| Animation             | motion (+ CSS motion tokens)                   | 15.0.3                           | Count-ups, page/list transitions; respects reduced motion                                           |
| Drag & drop (Phase 8) | @dnd-kit/core                                  | 6.3.1 at time of writing         | Accessible Kanban dragging                                                                          |
| Charts (Phase 15)     | recharts                                       | 3.11.3 at time of writing        | Dashboard/report charts                                                                             |
| Scripts               | tsx                                            | 4.23.16                          | Runs the seed script                                                                                |

`package.json` also pins an `overrides` entry for `effect` (^3.22.6) to fix a high-severity advisory
(GHSA-7589-6fvf-x4pw) in a Prisma CLI dependency. Remove it once Prisma ships the fix.

### Deviation from the functional spec

The spec suggests a separate NestJS API. For a single developer this starter uses a **modular monolith
inside one Next.js app** (route handlers under `/api/v1` + server actions) plus a **separate worker
process** (Phase 10) for queues. Module boundaries are kept as folders (`src/server/modules/*`). If the
team later needs a separate API, modules can be moved out without changing the core rules.

---

## 4. Architecture and folder structure

```mermaid
flowchart TD
  U[Employees in browser] --> P["proxy.ts: CSP nonce, Clerk session"]
  P --> W["Next.js app: pages, server actions, /api/v1"]
  W --> CTX["requireContext: user → membership → grants"]
  CTX --> MOD["Domain modules (src/server/modules)"]
  MOD --> CORE["Pure rules (src/core)"]
  MOD --> TDB["tenantDb(orgId): queries forced to one organization"]
  TDB --> PG[(PostgreSQL / Neon)]
  MOD --> OUT["Outbox table (same transaction)"]
  EXT["WhatsApp / email / payment providers"] --> WH["/api/v1/webhooks/:provider/:connection"]
  WH --> VER["Verify signature + dedupe by event id"]
  VER --> PG
  OUT --> WK["Worker process: BullMQ on Redis"]
  WK --> RULES[Automation rules + provider adapters]
  RULES --> PG
  RULES --> EXT
  MOD --> S3[(Private object storage)]
```

Request flow for every protected action:

1. `proxy.ts` sets the CSP; (Phase 3) Clerk validates the session cookie.
2. Handler calls `requireContext()` → resolves the signed-in user, **verifies** their active membership,
   loads grants. The browser never supplies organization id, user id, role or price.
3. `requireCapability(ctx, "leads.qualify")` and, for a specific record, `requireRecordAccess(...)`
   (returns 404 for records the user can't see).
4. Input parsed with a Zod schema from `src/lib/validation`.
5. Domain service runs the pure rule from `src/core`, writes through `tenantDb(ctx.organizationId)`,
   writes the outbox event + audit log in the **same transaction**.
6. Errors become safe responses (`toSafeError`) with a correlation id; details go to server logs.

### Folder structure

```text
shinzo-crm/
  prisma/
    schema.prisma          # full data model (§5)
    seed.ts                # demo organization for local dev only
    migrations/            # created in Phase 1 by `npm run db:migrate`
  prisma.config.ts         # Prisma CLI config (migrations use DIRECT_DATABASE_URL)
  src/
    app/                   # Next.js routes (pages, layouts, /api/v1/*)
    components/            # UI primitives, shell (brand, nav, footer), animation helpers
    core/                  # PURE business rules + unit tests (no DB, no network, no clock)
    lib/validation/        # Zod schemas for every input
    server/
      auth/context.ts      # requireContext / requireCapability / requireRecordAccess
      db.ts                # rawDb() and tenantDb(orgId)
      tenant-scope.ts      # forces organizationId into every tenant query
      env.ts               # validated BOOTSTRAP environment variables only
      settings.ts          # Settings service: encrypted API keys, webhooks, company/platform settings
      errors.ts            # safe errors
      logger.ts            # JSON logs with redaction
      rate-limit.ts        # rate limiter interface (memory now, Redis in Phase 17)
      http/                # apiRoute wrapper, CSRF origin check
      security/            # CSP, encryption at rest, webhook signatures
      modules/             # (created per phase) contacts, leads, deals, inbox, quotes, billing …
    worker/                # (Phase 10) queue worker entry point
    proxy.ts               # Next 16 proxy (formerly middleware): CSP nonce
    generated/prisma/      # generated client (git-ignored, rebuilt on npm install)
  docs/
    CRM-SPEC-v1.md         # full functional specification
    PROMPTS.md             # kickoff + one prompt per build phase
    design-reference/      # put your reference screenshot here
  scripts/upgrade-latest.mjs
  .github/                 # CI, Dependabot
  CLAUDE.md  SYSTEM.md  README.md  SECURITY.md
```

---

## 5. Database design and seed data

The complete schema is `prisma/schema.prisma` (40+ tables, every one commented). Summary:

| Area             | Tables                                                                                                                                  |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Tenancy & access | `organizations`, `users` (global), `memberships`, `roles`, `role_permissions`, `membership_roles`, `teams`                              |
| People           | `companies`, `contacts`, `contact_identities`, `consent_preferences`, `identity_conflicts`                                              |
| Sales            | `lead_sources`, `leads`, `pipelines`, `pipeline_stages`, `deals`, `deal_stage_history`, `routing_rules`, `holidays`                     |
| Communication    | `integrations`, `conversations`, `messages`, `conversation_notes`, `webhook_events`                                                     |
| Work             | `activities`, `tasks`, `calendar_events`                                                                                                |
| Quoting          | `tax_rates`, `catalog_items`, `catalog_prices`, `approval_policies`, `quotations`, `quotation_versions`, `quotation_items`, `approvals` |
| Billing          | `invoices`, `payments`, `contracts`, `documents`                                                                                        |
| System           | `automation_rules`, `automation_runs`, `outbox_events`, `notifications`, `audit_logs`, `data_subject_requests`                          |
| Settings         | `platform_settings` (Shinzo-wide), `organization_settings` (per company) — secrets stored only encrypted                                |

### Rules built into the schema

- **Tenant isolation:** every tenant table has `organizationId`; `tenantDb()` forces it into every query
  (`src/server/tenant-scope.ts`, tested). Postgres row-level security is added in Phase 17 as a second
  layer. Composite tenant foreign keys were considered; Prisma can't express them for optional relations,
  so isolation is enforced by the query layer + RLS + tests instead.
- **People are referenced through `memberships`**, not users, so history survives when an employee leaves
  (`membership.status = DEACTIVATED`).
- **Money:** `Decimal(19,4)` + `Char(3)` currency.
- **Idempotency:** `deals.leadId` unique (one conversion per lead); `tasks (organizationId, occurrenceKey)`
  unique; `webhook_events (integrationId, externalEventId)` unique; `payments (org, provider, account,
transactionId)` unique; `messages.clientRequestId` unique; `automation_runs.actionKey` unique.
- **Optimistic locking:** `version` column on contacts, leads, deals, invoices — updates use
  `where: { id, version }` and increment it; a mismatch returns 409.
- **Internal notes** are a separate table (`conversation_notes`), so they can never be sent to a customer.
- **Secrets:** API keys, tokens, passwords and webhook secrets entered in Settings are stored only as
  AES-256-GCM ciphertext (`encryptedValue`, `encryptedCredentials`) bound to their company + key.
- **Webhooks:** each integration has a random `webhookKey` (256-bit, unique) used in its URL
  `/api/v1/webhooks/{provider}/{webhookKey}`; the company is derived from that row, never from the payload.
- **Platform admins:** `users.isPlatformAdmin` — set only by a script, never through the UI.
- **Audit logs** are append-only and never contain message bodies, tokens or payment data.

### Seed data (`npm run db:seed`, local only)

One fictional organization "Demo Marketing Agency (sample)" (Asia/Colombo, LKR) with: the five default
roles and their permissions, a Sales team, 7 lead sources, the 7-stage pipeline (Discovery 10% →
Requirements 25% → Quotation prepared 40% → Quotation sent 50% → Negotiation 70% → Closed won / Closed
lost), a sample 18% VAT rate, 4 catalog items with LKR prices, an approval policy (max 10% discount,
LKR 500,000 limit), the "Follow up on unanswered quotation" rule (**disabled**), and the fictional
contact John Sample with a WhatsApp lead. Users are created by sign-in (Phase 3), not by the seed.
The seed refuses to run when `NODE_ENV=production`.

---

## 6. Core logic with worked examples

All in `src/core/`. Each worked example below is a unit test in `src/core/__tests__/`.

### 6.1 Money — `money.ts`

- `dec("1250.50")` parses strings; fractional JS numbers are **rejected**.
- `roundMoney("10.005","LKR")` → `10.01` (half-up). `roundMoney("1500.5","JPY")` → `1501`.
- `toMinorUnits("1250.50","LKR")` → `125050n`.
- `sumByCurrency(...)` returns `{ LKR: …, USD: … }` — never one mixed total.

### 6.2 Quotation pricing — `pricing.ts`

Per line: `subtotal = round(qty × price)`, `discount = round(subtotal × % / 100)` or fixed (≤ subtotal),
`tax = round((subtotal − discount) × rate / 100)` (prices exclude tax), `total = subtotal − discount + tax`.
Quote totals = sums of rounded lines.

**Worked example (John's restaurant):**

| Line                              | Qty × price | Subtotal       | Discount        | Tax 18%       | Total              |
| --------------------------------- | ----------- | -------------- | --------------- | ------------- | ------------------ |
| Social media management (monthly) | 3 × 45,000  | 135,000.00     | 10% = 13,500.00 | 21,870.00     | 143,370.00         |
| Content photo shoot               | 1 × 25,000  | 25,000.00      | 0.00            | 4,500.00      | 29,500.00          |
| **Quote**                         |             | **160,000.00** | **13,500.00**   | **26,370.00** | **LKR 172,870.00** |

Approval (`approvalRequirement`): needed if any line's effective discount > policy max (10%), any unit
price differs from the catalog price, the total exceeds the policy limit, or **no policy exists for the
currency** (fail-safe). John's quote → no approval needed. Same quote at 15% → `DISCOUNT_ABOVE_LIMIT`.

### 6.3 Lead rules — `lead-rules.ts`

Transitions: NEW → CONTACTED/QUALIFIED/DISQUALIFIED/ARCHIVED; CONTACTED → QUALIFIED/DISQUALIFIED/ARCHIVED;
QUALIFIED → CONVERTED/DISQUALIFIED/ARCHIVED; DISQUALIFIED → CONTACTED/ARCHIVED; CONVERTED → ARCHIVED.
QUALIFIED, DISQUALIFIED and CONVERTED can only be set by a **USER** actor. Disqualify needs a reason.
Example: automation tries NEW → QUALIFIED → `HUMAN_DECISION_REQUIRED`.

### 6.4 Deal rules — `deal-rules.ts`

Open stages move both ways within one pipeline. Won/Lost only through Close deal, by a person, with
evidence ("Accepted Q-2026-0001 v1 on WhatsApp") or a loss reason. Reopen needs `deals.reopen`.
Example pipeline (LKR 172,870 @50% + LKR 100,000 @25% + lost LKR 999,999 + USD 1,200 @10%):
open = LKR 272,870 and USD 1,200; weighted = LKR 111,435 and USD 120 (an **estimate**).

### 6.5 Quotation states — `quotation-rules.ts`

DRAFT → PENDING_APPROVAL (if required) or APPROVED (if not) → SENT → ACCEPTED/REJECTED/EXPIRED.
Editing: DRAFT in place; PENDING_APPROVAL returns to DRAFT; APPROVED/SENT → **new version**.
`checkCanSend` requires APPROVED + approval hash = current content hash + not past `validUntil`.
`contentHash` is SHA-256 of canonical JSON (key order doesn't matter, any value change does).

### 6.6 Payment reconciliation — `reconciliation.ts`

Invoice INV-2026-0001 for LKR 172,870 due 2027-01-05:

1. Verified payment `txn_1` LKR 100,000 → PARTIALLY_PAID, balance 72,870.
2. Same `txn_1` again → DUPLICATE (no change).
3. Verified `txn_2` LKR 72,870 → PAID, balance 0.
   Quarantined: unverified, wrong currency, wrong invoice reference, ≤ 0, overpayment, refund > paid,
   draft/void invoice. Partial refund of a paid invoice → PARTIALLY_PAID; full reversal → REFUNDED;
   partial payment after the due date → OVERDUE.

### 6.7 Identity — `identity.ts`

`normalizePhone("077 123 4567","LK")` → `+94771234567`. `normalizeEmail(" John@X.LK ")` → `john@x.lk`
(no dot/plus stripping). WhatsApp/SMS/phone share the E.164 space. Unverified identities never match.
Phone matches John and email matches Mary → AMBIGUOUS → `identity_conflicts` row for a human.

### 6.8 Business time — `business-time.ts`

Mon–Fri, holiday 2026-12-25: Fri 18 Dec + 3 business days = **Wed 23 Dec**; Tue 22 Dec + 3 = **Mon 28 Dec**.
A quote sent 2026-12-18 19:00 UTC is Saturday 00:30 in Asia/Colombo — dates are always local to the
organization's timezone.

### 6.9 Routing — `routing.ts`

Order: existing eligible owner → first matching enabled rule by priority (round-robin by member id, or
least-busy for CAPACITY) → unassigned queue. Eligible = ACTIVE + available + can work leads + under
capacity. Example: members A, B, C; last assigned A → next is B; last C → wraps to A.

### 6.10 Automation — `automation.ts`

Conditions are AND-ed; missing fields fail closed; only own properties are read. Example rule (spec §8):
deal.status = "open" AND quote.response_received = false → create follow-up task. If a reply arrived
before the timer → suppressed. `actionKey(rule, version, event, index)` makes each action run once.
Cascade depth limit 3. Retry backoff 30 s × 2ⁿ, max 1 h, max 8 attempts, then review queue.

### 6.11 Metrics — `metrics.ts`

| Metric                                                     | Definition                                                                 |
| ---------------------------------------------------------- | -------------------------------------------------------------------------- |
| Win rate                                                   | won ÷ (won + lost) for deals closed in the period (2 won, 1 lost → 66.7%)  |
| Lead conversion                                            | converted ÷ leads created in the period (cohort)                           |
| Booked sales                                               | value of won deals by close date, per currency — **not cash, not revenue** |
| Cash collected                                             | payments − refunds/reversals, per currency                                 |
| Average deal size                                          | booked sales ÷ won deals, per currency                                     |
| Follow-up compliance                                       | on-time completed ÷ due eligible tasks                                     |
| Weighted pipeline                                          | Σ value × stage probability — labelled "estimate"                          |
| Zero denominators → "N/A". See spec §13 for the full list. |

### 6.12 Numbering — `numbering.ts`

`Q-2026-0007`, `INV-2026-0012`; sequence restarts each year; uniqueness per organization enforced in the DB.

---

### 6.13 Settings center — `settings-registry.ts` + `src/server/settings.ts`

Every configurable value is declared once in `SETTINGS` (key, scope, group, label, kind, secret,
validation, help, where to get it). The Settings pages are generated from it.

| Stays in `.env.local` (bootstrap)     | Why                                 |
| ------------------------------------- | ----------------------------------- |
| `DATABASE_URL`, `DIRECT_DATABASE_URL` | Settings live in the database       |
| Clerk keys                            | Sign-in runs before anything loads  |
| `APP_ENCRYPTION_KEY`                  | It encrypts the secrets in Settings |
| `APP_URL`                             | Builds webhook URLs, checks origins |

Everything else is in Settings: **Platform** (platform admins) — file storage, Redis, system email,
Google/Microsoft OAuth apps. **Company** (company admins) — branding, SMTP, WhatsApp Cloud API, Facebook &
Instagram, website form, PayHere, Stripe, Xero, automation timings.

Rules and worked examples (tests in `settings-registry.test.ts`):

- `redis.url` = `redis://…` → rejected ("Must start with rediss://"); `rediss://…` → accepted.
- `stripe.webhook_secret` must start with `whsec_`; `whatsapp.phone_number_id` digits only;
  `form.allowed_origins` = `https://alpha.lk, https://beta.lk` → accepted, `http://alpha.lk` → rejected.
- Secrets are write-only: the UI shows `••••••••mnop` (last 4 kept only for secrets ≥ 16 characters).
- Encryption AAD = `org:<organizationId>:<key>` / `platform:<key>` — a ciphertext copied to another
  company or key fails to decrypt.
- Webhook URL: `buildWebhookUrl("https://crm.shinzo.lk", "whatsapp", key)` →
  `https://crm.shinzo.lk/api/v1/webhooks/whatsapp/<key>`; keys shorter than 32 characters or with `/`
  are refused. Verify tokens are generated (256-bit) and shown once.
- Integration groups need `integrations.manage`; general/branding need `org.settings.manage`;
  platform groups need `isPlatformAdmin` (everyone else gets 404). Every change is audit-logged
  without its value.

## 7. Design system

Reference images (copy the **style**, not the content or logos):

- `docs/design-reference/01-dark-dashboard.png` — dark workspace, navigation rail, pastel KPI tiles with
  icon chips, soft gradient area charts, progress-bar lists. **Default look for dark mode and dashboards.**
- `docs/design-reference/02-pipeline-kanban.png` — Kanban deal board: stage columns with value · count,
  white cards, coloured state (overdue red, won green), activity popover. **Pipeline (Phase 8).**
- `docs/design-reference/03-light-analytics.png` — bright white analytics, chips, rose highlight, bold
  numbers. **Light mode and reports (Phase 16).**

**Character:** colourful, friendly and fun to use all day — but every colour has a meaning and all text
stays readable. Each module has its own hue; numbers are big and confident; things move gently.

### Colour tokens (`src/app/globals.css` — the only place colours are defined)

| Token                                 | Light                       | Dark                        | Use                                         |
| ------------------------------------- | --------------------------- | --------------------------- | ------------------------------------------- |
| `bg` / `rail`                         | #F4F4F7 / #FFFFFF           | #17191F / #1C1F26           | App background / sidebar                    |
| `surface` / `surface-2` / `surface-3` | #FFFFFF / #F3F3F6 / #E9E9EF | #22252D / #2A2E37 / #333844 | Cards / fills / hover                       |
| `border` / `border-strong`            | #E4E4EA / #CFD0D8           | #323743 / #464C5A           | Dividers / inputs                           |
| `text` / `muted`                      | #15161A / #5E6270           | #F3F4F6 / #9BA1AD           | Body / secondary (≥ 4.5:1)                  |
| `mint`                                | #0F766E                     | #93E0CF                     | Default accent, qualified, read             |
| `sky`                                 | #0B62A8                     | #5CB8F2                     | Info, new, submitted, inbox                 |
| `amber`                               | #965A00                     | #F7B955                     | Warning, overdue soon, leads                |
| `pink`                                | #C2185B                     | #F4A7D3                     | Contacts, reports, highlights (ref 03 rose) |
| `violet`                              | #5B3FC4                     | #B9A5FF                     | Quotations, settings                        |
| `coral`                               | #B3361F                     | #FF8F80                     | Danger, failed, overdue                     |
| `green`                               | #1D7A3B                     | #86DC9F                     | Success, won, paid, delivered               |

Each hue also has `-soft` (tile/badge background) and `-on` (text on a solid fill). The **accent** is one
hue chosen per company in Settings → Branding (`data-accent` on `<html>`). Semantic aliases:
success = green, warn = amber, danger = coral, info = sky.

### Type, shape, depth

Geist Sans; numbers/money in Geist Mono with tabular figures (`.num`). Radius 6 / 10 / 14 / 20 px.
Light mode: soft layered shadows; dark mode: inset highlight + deep shadow on hover. Spacing on the
4 px scale; gutters 16 px mobile, 24 px desktop.

### Motion (`--animate-*` tokens + `motion` package)

| Pattern                                | Token / helper                            | Duration   |
| -------------------------------------- | ----------------------------------------- | ---------- |
| Card/list entrance, staggered 70 ms    | `animate-fade-up` + `.stagger` with `--i` | 520 ms     |
| Pop-in (badges, Kanban cards, dialogs) | `animate-scale-in` (spring)               | 380 ms     |
| Bars growing                           | `animate-grow-y`                          | 900 ms     |
| Hover lift / press                     | `.lift`, `.press`                         | 120–220 ms |
| Loading                                | `.skeleton` shimmer                       | loop       |
| Live status dot                        | `animate-pulse-ring`                      | loop       |
| Count-up numbers                       | `<AnimatedNumber>`                        | 1.1 s      |

Rules: animations never delay input or hide content; nothing over 500 ms on interactions; **all motion
is disabled** for `prefers-reduced-motion` or Settings → Branding → Animations = reduced.

### Layout

Desktop: sidebar (Brand block "Shinzo CRM" + company name/logo, then colourful nav icons, active item
as a filled accent pill) + top bar (search, notifications, theme). Tablet: icon rail. Mobile: bottom tab
bar (Dashboard, Inbox, Leads, Deals, Tasks) + "More". Inbox: three panes on desktop, one at a time on
mobile. Footer on every page: "Developed by Shinzo Solutions".

**Avoid:** neon glows, glassmorphism everywhere, random rainbow gradients on text, emoji as icons, stock
3D illustrations, colour used without meaning, animations that loop on content, low-contrast pastel text
on white (pastels are for dark mode or backgrounds only).

## 8. Security, privacy and ethics

No system is unhackable. We use **layered defence** and keep checking. Every item below is required;
mark something N/A only with a written reason.

### 8.1 Data classification

| Class     | Examples                                                                                                  | Handling                                                                               |
| --------- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Public    | Marketing site text                                                                                       | —                                                                                      |
| Internal  | Pipeline stages, catalog, prices, reports, automation rules                                               | Auth required; permission-filtered                                                     |
| Personal  | Contact names, phones, emails, job titles, messages, notes, budgets, consent records                      | Tenant-isolated; least privilege; never in logs or analytics; export/erasure supported |
| Sensitive | Integration tokens, webhook secrets, payment transaction data, attachments (may contain IDs), audit trail | Encrypted at rest where stored; never sent to the browser; access audited              |

**Minimum data:** we store only what a feature needs. We never store card numbers, bank account numbers,
passwords or national ID numbers. Payment providers hold card data.

### 8.2 Threat model

| Asset                                     | Attacker                             | Attack                                  | Control                                                                                        |
| ----------------------------------------- | ------------------------------------ | --------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Customer records                          | User of another organization         | Changes an id in a URL/API (IDOR)       | `tenantDb()` scoping, `requireRecordAccess` → 404, cross-tenant tests                          |
| Customer records                          | Employee with low role               | Reads others' leads, exports everything | Capability + scope checks on server; exports need `data.export`, rate-limited, audited         |
| Account                                   | Outsider                             | Credential stuffing, session theft      | Clerk, rate-limited sign-in, MFA for admins, HttpOnly cookies, session revocation              |
| Inbox / payments                          | Forger                               | Fake webhook ("payment succeeded")      | Signature verification on raw body, replay window, dedupe, provider lookup before marking paid |
| Website form                              | Spam bots                            | Flood leads, inject scripts             | Rate limit, honeypot, Zod validation, text-only rendering                                      |
| UI                                        | Attacker via stored text             | XSS in notes/messages                   | React escaping, no raw HTML, strict CSP with nonce                                             |
| Database                                  | Attacker via input                   | SQL injection                           | Prisma only, no string-built SQL, no `$queryRawUnsafe`                                         |
| Integration tokens / API keys in Settings | DB leak                              | Token reuse                             | AES-256-GCM with company+key-bound AAD; master key only in env                                 |
| API keys in Settings                      | Low-privilege employee or XSS        | Reads keys from the Settings page       | Write-only fields (masked), capability checks, never in HTML/JSON responses, CSP               |
| Webhook URLs                              | Attacker guesses another company URL | Posts fake events                       | 256-bit random `webhookKey` + provider signature + rotation from Settings                      |
| Server                                    | Attacker via user URL                | SSRF (e.g. "import from URL")           | No user-supplied fetch URLs, or strict allow-list                                              |
| Availability                              | Provider outage / bad rule           | Event pile-up, rule loops               | Queue backoff, cascade depth limit, disable switch, review queue                               |
| Everything                                | Vulnerable dependency                | Supply chain                            | Lockfile, `npm audit` in CI, Dependabot, review new packages                                   |
| Tenant data                               | SaaS operator staff                  | Browsing customer data                  | No routine operator access; break-glass access only with audit                                 |

### 8.3 OWASP Top 10:2025 in this system

| #   | Risk                      | What we do                                                                                                                                                                                                                                                       |
| --- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A01 | Broken access control     | Deny by default; `requireContext` + `requireCapability` + `requireRecordAccess` on every action; `tenantDb()`; ids/roles/prices never trusted from the client; 404 for other tenants' records; RLS in Phase 17; no user-supplied server fetches                  |
| A02 | Security misconfiguration | CSP with nonce (`proxy.ts`), HSTS, frame-ancestors/X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, COOP/CORP (`next.config.ts`); `poweredByHeader: false`; no stack traces in prod; seed refuses production; separate dev/prod keys and databases |
| A03 | Supply chain              | Lockfile committed; `npm audit` in CI; Dependabot weekly; pinned majors; `upgrade:latest` only applies minor/patch; review every new dependency                                                                                                                  |
| A04 | Cryptographic failures    | HTTPS only; `sslmode=require` enforced for remote DBs in production; passwords only at Clerk; AES-256-GCM for tokens; Node `crypto` only                                                                                                                         |
| A05 | Injection                 | Prisma/parameterised queries only; Zod on every input; control chars stripped; React escaping; ESLint bans `react/no-danger`, `eval`, `new Function`                                                                                                             |
| A06 | Insecure design           | This threat model; rules on the server in `src/core`; approvals bound to content hash; idempotency keys; abuse-case tests                                                                                                                                        |
| A07 | Authentication failures   | Clerk; rate-limited sign-in; MFA for privileged roles; session expiry/revocation; deactivated memberships lose access immediately                                                                                                                                |
| A08 | Integrity failures        | CSRF Origin check on `/api/v1` writes (`isSameOrigin`); server actions' built-in origin check; webhook HMAC + timestamp; totals recomputed on server; CI before deploy                                                                                           |
| A09 | Logging & alerting        | JSON logs with redaction (`logger.ts`); audit log for sign-ins, role changes, exports, deletes, approvals, payments; alerts on error rate, failed webhooks, queue depth (Phase 17)                                                                               |
| A10 | Exceptional conditions    | Fail closed (no auth → 401; no policy → approval required; unknown condition → false); generic user errors with correlation id (`toSafeError`); timeouts on external calls; quarantine on mismatch                                                               |

### 8.4 Authentication, roles and permissions

- Clerk handles sign-up/sign-in/MFA. Our `users` table stores only the Clerk id, email and display name.
- Roles are per organization; each grants capabilities with a scope: organization › team › assigned › own.
  Default roles (admin, manager, sales, finance, support) follow spec §3 — `src/core/permissions.ts`.
- Finance does **not** read customer conversations by default. Sales cannot assign leads, approve
  non-standard discounts or export data by default.
- Multiple roles combine to the widest scope per capability.

### 8.5 Encryption

In transit: HTTPS (HSTS), TLS to Neon, `rediss://` to Upstash. At rest: Neon/S3 provider encryption +
our AES-256-GCM for tokens/secrets (`src/server/security/crypto.ts`, key `APP_ENCRYPTION_KEY`).

### 8.6 Secrets

Bootstrap secrets (database URLs, Clerk keys, `APP_ENCRYPTION_KEY`) only in `.env.local` (dev) and the
host's environment settings (prod). **All other secrets are entered in Settings**, encrypted per company
and key, write-only in the UI (masked), decrypted only in server code that calls the provider, and
audit-logged on change. Rotating `APP_ENCRYPTION_KEY` requires a re-encryption script (Phase 17). Different values per environment.
Never `NEXT_PUBLIC_` for a secret. Never logged, printed or committed. If one leaks: rotate it at the
provider immediately (deleting the file does not fix a leak).

### 8.7 Rate limiting

`src/server/rate-limit.ts` presets: sign-in 5/min, public form 10/min, writes 60/min, webhooks 600/min,
exports 5/hour. In-memory now (single process); **Phase 17 switches to Upstash Redis** because Vercel runs
many instances.

### 8.8 Logging, monitoring, backups

- Logs: structured JSON, redacted (passwords, tokens, cookies, bodies, card/account numbers; emails masked).
- Monitoring (Phase 17): error tracking, queue depth, retry counts, webhook failures, sync lag.
- Backups: Neon point-in-time restore on; one test restore before launch, recorded in `docs/runbooks/`.

### 8.9 Breach response plan (fill in names before launch)

1. Contain: revoke sessions, rotate `CLERK_SECRET_KEY`, `APP_ENCRYPTION_KEY` (re-encrypt), DB password,
   provider tokens. Disable affected integrations.
2. Assess: audit logs + host logs; which organizations/data subjects are affected.
3. Notify: affected businesses (they are the data controllers); the Data Protection Authority of Sri Lanka
   and affected individuals as the PDPA and its rules require; EU supervisory authority within 72 hours
   if GDPR applies.
4. Record: what happened, decisions, timeline. Fix the root cause and add a test.
   Contacts: owner ______, technical ______, DPA (dpa.gov.lk) ______.

### 8.10 Retention and deletion

- Each organization sets `retentionDays` for closed/inactive records. A daily job (Phase 18) archives
  then deletes records past retention, except where law requires keeping invoices/contracts.
- Disconnecting an integration stops sync; stored history follows the organization's retention setting.
- Deleting an employee account deactivates the membership (history kept, personal profile removed from Clerk).

### 8.11 Data-subject rights (customers of the business)

`data_subject_requests` tracks access, correction, erasure, objection and consent withdrawal with a due
date. Admin tools (Phase 18): export everything about a contact (JSON/CSV), correct it, erase it
(anonymise in audit logs, delete messages/notes/identities, keep legally required invoices with the name
removed where allowed), record consent changes. Employees can export their own profile and request
account deletion.

### 8.12 Laws that apply (not legal advice — confirm with a lawyer)

- **Sri Lanka — Personal Data Protection Act No. 9 of 2022, amended by Act No. 22 of 2025.** By Gazette
  order of 22 July 2026, Sections 2–3, Part I (processing of personal data) and Part III (controllers and
  processors) operate from **1 January 2027**; data-subject rights (Part II) and penalties await a further
  order. The Act also reaches entities outside Sri Lanka that offer goods/services to people in Sri Lanka.
  What it means here:
  - The **business using the CRM is the controller**; if you run this as SaaS you are the **processor**
    → you need a written data processing agreement with each customer organization.
  - Lawful basis and purpose for each data use; data minimisation; accuracy; retention limits;
    security safeguards; breach notification; records of processing; rules for cross-border transfers
    (state where data is hosted — §10).
  - Build the rights features now even though Part II starts later.
  - Check dpa.gov.lk for rules and guidelines as they are issued.
- **EU users → GDPR** (lawful basis, DPA contracts, 72-hour breach notice, rights). **Other countries →
  check local law** (e.g. Japan APPI, Kenya Data Protection Act 2019, Australia Privacy Act) if the
  business serves people there.
- **Messaging rules:** WhatsApp Business Platform, Messenger and Instagram require opt-in and have
  message-window and template rules; follow current Meta policy. No unsolicited marketing; marketing
  needs recorded consent (`consent_preferences`).
- **Call recording:** only with required consent (not in v1).

### 8.13 Accessibility (WCAG 2.2 AA)

Contrast ≥ 4.5:1 (tokens checked), keyboard navigation and visible focus everywhere, skip link, labels on
every input, errors announced, touch targets ≥ 44 px, `prefers-reduced-motion` respected, tables with
captions/headers, drag-and-drop pipeline also movable by menu/keyboard.

### 8.14 Ethics and honesty

No dark patterns (no pre-ticked consent, easy cancel/delete). Estimates labelled ("Weighted pipeline —
estimate"). Sample data labelled. Tax/legal disclaimers where rates are configured. If AI features are
ever added, they are labelled and never send messages or decide outcomes. No discrimination in routing
rules (routing uses workload/team/channel only).

---

## 9. Testing checklist

**Automated (every push, CI):** typecheck · lint · unit tests (`src/core`, `src/lib`, `src/server`) ·
`npm audit --audit-level=high` · production build.

**Integration tests (from Phase 1, against a test database):** constraints (unique conversion, unique
webhook event, unique payment), `tenantDb` isolation with two organizations, optimistic locking, outbox
written in the same transaction.

**Required end-to-end scenarios (spec §15)** — each phase adds the ones it enables:

| Test                                    | Expected                                            |
| --------------------------------------- | --------------------------------------------------- |
| New website inquiry                     | One contact/lead, one assignment, one response task |
| Existing contact inquiry                | Linked to existing contact, no duplicate            |
| Duplicate webhook                       | No duplicate message or lead                        |
| Ambiguous identities                    | Review task, no automatic merge                     |
| Human reply                             | Provider called once, correct tenant, true status   |
| Failed send                             | Failed/uncertain + safe retry                       |
| Qualification                           | Only authorized human                               |
| Repeated conversion                     | Exactly one deal                                    |
| Approval enforcement                    | Unapproved/over-discount quote cannot be sent       |
| Quote edited after approval             | New version needs approval; original kept           |
| Follow-up                               | One task; suppressed if reply arrived first         |
| Payment replay                          | No double reduction                                 |
| Partial/reversed payment                | Correct balance and history                         |
| Cross-tenant API/export/socket/file URL | Denied, nothing leaked                              |
| Employee disabled                       | Access revoked; workload visible for reassignment   |
| Provider outage                         | Retries + admin alert                               |
| Import invalid rows                     | Row-level errors                                    |
| Restore drill                           | Backup restored, history verified                   |

**Security tests (Phase 17/19, local only):** user B opens user A's record URL → 404; `' OR '1'='1` and
`"; DROP TABLE users; --` stored as text; `<script>alert(1)</script>` and `<img src=x onerror=alert(1)>`
render as text; signed-out API → 401; bad id → generic error, no stack; no `sk_`, `DATABASE_URL`, or
`password` in browser sources; headers grade A on securityheaders.com after deploy.

**Manual:** 375 / 768 / 1280 px, keyboard only, dark and light, real phone on the same Wi-Fi.

---

## 10. Git workflow and hosting plan

**Git:** private GitHub repo. One phase = one or more commits with the suggested message. Check
`git status` before every commit (`.env.local` must never appear). Before going public: branch protection
on `main` (CI must pass, no force push), secret scanning + push protection, Dependabot alerts.

**Hosting (production, later):**

| Part               | Service                                                | Notes                                                                                              |
| ------------------ | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| Web app            | Vercel                                                 | HTTPS, env vars per environment                                                                    |
| Worker (Phase 10+) | Always-on Node host (Railway, Render, Fly.io or a VPS) | Vercel functions can't run a long-lived queue worker. Shared cPanel hosting can't run Node apps    |
| Database           | Neon PostgreSQL                                        | Choose a region near users (e.g. Singapore for Sri Lanka); separate dev and prod projects; PITR on |
| Redis              | Upstash                                                | TLS (`rediss://`)                                                                                  |
| Files              | Private S3-compatible bucket (Cloudflare R2 / AWS S3)  | Signed URLs, short expiry                                                                          |
| Auth               | Clerk                                                  | Separate dev and prod instances                                                                    |

State the hosting regions in the privacy policy (cross-border transfer transparency).

---

## 11. Glossary

| Term                   | Meaning                                                                                        |
| ---------------------- | ---------------------------------------------------------------------------------------------- |
| Organization / tenant  | One business using the CRM. Its data is invisible to every other organization                  |
| Membership             | A user's seat in one organization (roles, team, status)                                        |
| Capability / scope     | A permission (e.g. `leads.qualify`) and how far it reaches (organization, team, assigned, own) |
| Lead                   | A possible opportunity, not yet a deal                                                         |
| Deal                   | A concrete sales opportunity moving through pipeline stages                                    |
| Pipeline / stage       | The ordered steps a deal goes through                                                          |
| Qualification          | A person deciding a lead is (or isn't) a real opportunity                                      |
| Quotation version      | One immutable snapshot of a quote; edits after approval create a new version                   |
| Content hash           | Fingerprint of a version; approval is valid only for that exact fingerprint                    |
| Idempotent             | Doing it twice has the same effect as once                                                     |
| Webhook                | A provider calling our server to tell us something happened                                    |
| Outbox                 | Events saved in the same DB transaction as the change, then delivered to the queue             |
| Worker                 | Separate process that runs queued jobs                                                         |
| Reconciliation         | Matching a provider payment to an invoice                                                      |
| Quarantine             | Holding a suspicious event for a human instead of applying it                                  |
| IDOR                   | Accessing someone else's record by changing an id                                              |
| CSP                    | Browser rule listing which scripts may run                                                     |
| RLS                    | Postgres row-level security — the database itself filters rows per tenant                      |
| E.164                  | International phone format, e.g. +94771234567                                                  |
| Controller / processor | PDPA/GDPR roles: who decides why data is used / who processes it for them                      |
