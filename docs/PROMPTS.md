# Build prompts

Paste the **kickoff prompt** once into Claude in VS Code. After that, Claude follows the phase list
below. When a phase is finished and you have tested and committed it, type **`next phase`**.

If you want to paste a phase prompt yourself (for example after restarting VS Code), copy the block
for that phase.

---

## Kickoff prompt (paste once)

```
You are helping me, a beginner, build Shinzo CRM — a multi-company (multi-tenant), automation-first,
human-controlled customer relationship management system for service businesses (inquiries → leads →
deals → quotations → payments → retention). Many companies each get their own Shinzo CRM account; the
company name shows under "Shinzo CRM". The footer says "Developed by Shinzo Solutions". All API keys,
provider settings and webhooks are configured in the app's Settings, not in .env. The UI is colourful,
animated and enjoyable, following the reference images in docs/design-reference/.

Before doing anything, read CLAUDE.md and all of SYSTEM.md, and skim docs/CRM-SPEC-v1.md.
Look at the three images in docs/design-reference/.

This folder is a starter project. The config, database schema, seed data, design tokens, security
helpers and the core logic with its tests already exist. Do not rewrite them unless a phase asks you to.

We will build in the phases listed in docs/PROMPTS.md, ONE phase at a time. Do Phase 0 now.
At the end of every phase: explain what you did in plain English, tell me exactly what to test,
suggest a git commit message, and then wait until I type "next phase".
```

---

## Phase list

| Phase | Builds                                                               | You provide                                        |
| ----- | -------------------------------------------------------------------- | -------------------------------------------------- |
| 0     | Setup check, package check, starter runs                             | —                                                  |
| 1     | Database tables, migration, seed                                     | Neon connection strings                            |
| 2     | Core logic walkthrough + validation review                           | —                                                  |
| 3     | Sign-in, company accounts (multi-company), roles, invites            | Clerk keys, encryption key                         |
| 4     | App shell + Shinzo design (colourful, animated)                      | — (reference images are in docs/design-reference/) |
| 5     | **Settings center**: company + platform settings, API keys, webhooks | —                                                  |
| 6     | Contacts & companies (identity, duplicates, import)                  | —                                                  |
| 7     | Leads (manual + website form, routing, qualify, convert)             | —                                                  |
| 8     | Pipeline & deals (Kanban)                                            | —                                                  |
| 9     | Tasks, activities & notes                                            | —                                                  |
| 10    | Background jobs & automation engine                                  | Redis URL (entered in Settings → Platform)         |
| 11    | Unified inbox + first channel connector                              | Provider keys (entered in Settings → Integrations) |
| —     | **MVP pilot checkpoint**                                             | Real users try it                                  |
| 12    | Catalog & quotations (versions, approvals, PDF, send)                | Storage keys (Settings → Platform)                 |
| 13    | Invoices & payments (optional)                                       | Payment keys (Settings → Integrations)             |
| 14    | Contracts, onboarding & renewals                                     | —                                                  |
| 15    | Dashboard with real data                                             | —                                                  |
| 16    | Reports & exports                                                    | —                                                  |
| 17    | Security hardening                                                   | —                                                  |
| 18    | Privacy features                                                     | Privacy policy details                             |
| 19    | Polish + full testing                                                | —                                                  |

Every feature phase ends with the **security self-check** from CLAUDE.md.

---

## Phase 0 — Setup check

```
Phase 0: setup check. Do not build features.
1. Confirm Node version (node -v) is 22.12 or newer (24 LTS recommended).
2. Run npm install, npm run check, npm run build. Fix only real setup problems.
3. Run `npm outdated` and `npm audit`. For each outdated package say whether it is a patch/minor
   (safe) or a MAJOR. Apply only patch/minor updates with `npm run upgrade:latest`. For majors,
   explain the risk and recommend waiting unless SYSTEM.md §3 says otherwise. Verify any version you
   mention with `npm view <pkg> version`.
4. Confirm .gitignore exists and `git check-ignore -v .env.local` prints a rule.
5. Start `npm run dev` and tell me what I should see at http://localhost:3000 (the setup page).
6. Explain in plain English: the folder structure, where business rules live (src/core), how a request
   is checked (requireContext → requireCapability → Zod → tenantDb), and what each npm script does.
Then stop and wait for "next phase".
```

## Phase 1 — Database

```
Phase 1: database. Read SYSTEM.md §5 and prisma/schema.prisma.
1. Tell me exactly how to create a Neon project (region near Sri Lanka, e.g. Singapore), where to
   copy the POOLED connection string (DATABASE_URL) and the UNPOOLED one (DIRECT_DATABASE_URL), both
   with sslmode=require. I paste them into .env.local myself. Never print their values.
2. Review the schema with me in plain English (main tables and why). Suggest fixes only if something
   is wrong; ask before changing it.
3. Run `npm run db:migrate -- --name init` to create the first migration, then `npm run db:seed`.
4. Add integration tests (tests/integration/*.test.ts, run with a separate script
   `npm run test:integration` that requires a TEST database URL — never the dev DB) for:
   - tenantDb isolation: create two organizations; a query through tenantDb(orgA) never returns orgB rows
     for findMany, findUnique-by-id, update and delete
   - unique constraints: one deal per lead, one webhook event per integration, one payment per provider txn
   - optimistic locking pattern (update where id+version)
5. Show me how to open Prisma Studio (npm run db:studio) and what I should see.
Security self-check, then stop.
```

## Phase 2 — Core logic walkthrough + validation

```
Phase 2: core logic and validation. Do not change any rule without asking me.
1. Walk me through each file in src/core in plain English using the worked examples in SYSTEM.md §6.
2. Run the tests with coverage (npm run test:coverage) and add tests for any important branch in
   src/core or src/lib/validation that isn't covered.
3. Review src/lib/validation: every schema is .strict(), money is a string, text is length-limited.
   Add any schema we will need in phases 6–9 (company, deal, stage move, close deal, task, note).
4. Check the setup page still shows the John example total (LKR 172,870.00).
Security self-check, then stop.
```

## Phase 3 — Sign-in, organizations, roles

```
Phase 3: authentication and tenancy. Read SYSTEM.md §4 and §8.4.
1. Tell me how to create a Clerk application and where to find NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY and
   CLERK_SECRET_KEY. Tell me how to generate APP_ENCRYPTION_KEY. I paste them into .env.local myself.
2. Install @clerk/nextjs (verify the current version with npm view). Wrap src/proxy.ts with
   clerkMiddleware(), keeping our CSP nonce logic, and add only the Clerk origins it needs to
   src/server/security/csp.ts with comments. Protect every route except /, sign-in, sign-up,
   /api/v1/health and /api/v1/webhooks/* and the public website-form endpoint.
3. Replace getAuthSubject() in src/server/auth/context.ts with Clerk's auth(). On first sign-in,
   create our users row (Clerk id, email, display name only — never passwords).
4. Company accounts (multi-company): a signed-in user with no membership creates a company account
   (name, timezone, currency, country, optional logo). One person can belong to several companies.
   Platform admins (users.isPlatformAdmin, set ONLY by a new script `npm run platform:admin -- --email x`)
   can also create a company account and invite its first owner. Company creation creates the 5 system roles from DEFAULT_ROLES, the default pipeline,
   lead sources and an owner membership with the admin role — all in one transaction, audited.
5. Company switcher under the "Shinzo CRM" brand (shows the active company name + logo; sets the
   crm_active_org cookie; requireContext still verifies membership).
6. Members page (admin): invite by email (expiring token, single use), assign roles and team,
   deactivate a member (open records go to a reassignment queue). All server-checked + audited.
7. Rate-limit sign-in related endpoints. MFA: tell me how to require it for admins in Clerk.
8. Tests: unauthenticated → 401, member of org A cannot act in org B (404), deactivated member loses
   access, sales role cannot open the members page.
Security self-check, then stop.
```

## Phase 4 — App shell + Shinzo design

```
Phase 4: app shell and design. Read SYSTEM.md §7 and look at all three images in docs/design-reference/:
01 = dark dashboard (navigation rail, pastel KPI tiles, soft area charts), 02 = Kanban deal board,
03 = bright light analytics with a rose accent. Copy the STYLE, not the content or logos.
The starter setup page (src/app/page.tsx) and src/components/shell/* already show the direction — reuse them.
1. Shell: desktop sidebar with the Brand block ("Shinzo CRM" + the ACTIVE COMPANY name and logo
   underneath, from the signed-in user's organization) and the company switcher; top bar with search,
   notifications, theme toggle, user menu; tablet icon rail; mobile bottom tab bar.
2. Navigation from src/components/shell/nav.ts, filtered on the SERVER by the user's grants.
3. Footer "Developed by Shinzo Solutions" on every page (already in src/app/layout.tsx — keep it).
4. Colour: every module has its own hue (nav.ts); statuses use the semantic colours; the company's
   accent colour comes from Settings → Branding in Phase 5 (for now the preview picker).
   Keep text contrast ≥ 4.5:1 in both themes — check each new colour pair.
5. Animation everywhere, using the motion tokens in globals.css and the `motion` package:
   staggered card entrance, page transitions, hover lift on cards, press feedback on buttons, count-up
   numbers (AnimatedNumber), skeleton shimmer while loading, toast slide-in, dialog scale-in, Kanban
   drag with a smooth drop. Durations 150–500 ms, nothing blocks input, and EVERYTHING respects
   prefers-reduced-motion and Settings → Branding → Animations = reduced.
6. Shared UI primitives in src/components: Button (primary/secondary/ghost/danger), Input, Select,
   Textarea, Field (label + error), Table, EmptyState (friendly illustration made of shapes + colour, no
   stock art), ErrorState, LoadingState (skeleton), Dialog (confirm destructive actions), Toast, Tabs,
   Avatar, Badge. Keyboard accessible, visible focus, 44 px touch targets.
7. Replace the setup page at /: signed out → a colourful landing with Sign in; signed in → /dashboard.
   Move the setup checks to /setup (platform admins, development only).
8. Check 375 / 768 / 1280 px, dark and light, keyboard only, reduced motion.
Security self-check, then stop.
```

## Phase 5 — Settings center (API keys, webhooks, company settings)

```
Phase 5: Settings center. Read SYSTEM.md §6.13, src/core/settings-registry.ts and src/server/settings.ts.
RULE: no provider key, token, webhook secret, SMTP password or bucket key may ever be read from .env.
Only the bootstrap values in BOOTSTRAP_ENV stay in .env.local.
1. /settings layout with tabs, each guarded on the server:
   - General (org.settings.manage): company name, legal name, logo upload (to storage when configured,
     else a URL), timezone, currency, country, working days, business hours, holidays.
   - Branding: accent colour, default theme, animations — applied server-side as data-accent /
     data-theme / data-motion on <html> for everyone in that company.
   - Team & roles (members.manage): reuse Phase 3 pages.
   - Integrations (integrations.manage): one card per group in GROUP_INFO with scope "organization"
     (Company email, WhatsApp, Facebook & Instagram, Website form, PayHere, Stripe, Xero, Automation
     defaults). Each field shows its label, help and "where to get it" text from the registry.
   - Platform (platform admins only, return 404 to everyone else): storage, Redis, system email,
     Google and Microsoft OAuth apps; list of company accounts with create/suspend.
2. Secret fields are WRITE-ONLY: show "••••••••1234" when set, with Replace and Clear buttons.
   Never send a decrypted secret to the browser, a log or an error. Use server actions that call
   setOrganizationSetting / setPlatformSetting (they validate, encrypt and audit).
3. Webhooks panel per provider in WEBHOOK_PROVIDERS: when the admin enables the provider, create its
   integrations row with webhookKey = generateToken() (unique), then show the webhook URL
   (buildWebhookUrl with APP_URL) with a copy button, the verify token (regenerateOrganizationSecret —
   shown ONCE right after generating), the events to subscribe to, and a "Regenerate URL" button that
   rotates webhookKey (audited, old URL stops working immediately).
4. "Test connection" buttons per integration (server-side call with a 10 s timeout, result shown as
   success/failure with a plain message, never the provider's raw response).
5. Status chips (Not set up / Connected / Needs attention) on each card; animated save feedback.
6. Tests: sales/finance roles cannot open or change settings (404/403); secrets never appear in any
   server action response or rendered HTML (search the HTML for the value); webhook URL from
   company A cannot be used to post into company B; invalid values rejected with friendly messages.
Security self-check, then stop.
```

## Phase 6 — Contacts & companies

```
Phase 6: contacts and companies. Read spec §6.3 and SYSTEM.md §6.7.
1. Module src/server/modules/contacts: create/update/archive contacts and companies, add identities
   (normalizeEmail / normalizePhone with the org's country), consent preferences.
2. On create/add identity, use resolveIdentity: MATCH → offer to open the existing contact;
   AMBIGUOUS → create an identity_conflicts row; never merge automatically.
3. Merge review screen: pick the surviving contact, move identities/leads/deals/conversations/tasks,
   set mergedIntoId on the old one, audit everything. Requires contacts.merge.
4. List (search, filter by owner/lifecycle, pagination), detail page with timeline placeholder.
5. CSV import: upload, map columns, preview with row-level errors, duplicate review, then import.
   Limit file size and row count. Never execute anything from the file. Formula injection: prefix
   cells starting with = + - @ when we later export.
6. Tests: duplicates, ambiguous identities, merge keeps references, sales sees only assigned contacts,
   cross-tenant id → 404.
Security self-check, then stop.
```

## Phase 7 — Leads

```
Phase 7: leads. Read spec §6.2, §5, §8 (assignment) and SYSTEM.md §6.3, §6.9.
1. Module src/server/modules/leads: create (manual), list with filters, detail.
2. Assignment via chooseAssignee (routing rules + round robin cursor updated in the same transaction,
   using a transaction-level lock so two leads don't get the same cursor). Manager override is audited.
   Creates a "Respond to inquiry" task with an occurrenceKey.
3. Actions: POST /leads/:id/assign, /qualify (human only, checkLeadTransition), /disqualify (reason),
   /convert (only QUALIFIED; creates the deal in the default pipeline's first stage; idempotent thanks
   to deals.leadId unique — a second click returns the same deal).
4. Public website form endpoint POST /api/v1/forms/:formKey: the formKey maps to a WEBSITE_FORM
   integration (organization derived on the server), websiteInquirySchema, honeypot, rate limit
   publicForm, consent recorded, identity resolution → contact + lead + conversation. Returns a
   generic success message. Give me an HTML snippet to embed on a website.
5. Routing rules admin page (simple), unassigned queue page.
6. Tests: one inquiry → one contact/lead/assignment/task; same person again → linked, no duplicate;
   repeated convert → one deal; automation can't qualify; cross-tenant form key can't write elsewhere.
Security self-check, then stop.
```

## Phase 8 — Pipeline & deals

```
Phase 8: pipeline and deals. Read spec §6.5 and SYSTEM.md §6.4.
1. Pipeline settings (admin): stages, order, probability, won/lost stages.
2. Kanban board styled like docs/design-reference/02 (stage columns with totals, colourful cards,
   rotting/overdue highlight, won badge, activity popover) using @dnd-kit (verify version) with smooth
   animated drag and drop AND a keyboard/menu "Move to…" alternative; table view with filters.
   Column totals per currency, excluding lost deals (openPipelineByCurrency).
3. Actions: POST /deals/:id/stage (checkStageMove, stage history row, optimistic lock → 409 on conflict),
   /deals/:id/close (checkClose, evidence/reason dialog), /deals/:id/reopen (permission).
4. Deal detail: contact, value, currency, expected close, stage history, activities placeholder.
5. Emit outbox events (deal.stage_changed, deal.won, deal.lost) in the same transaction.
6. Tests: invalid moves rejected, closing needs evidence/reason, two people moving the same deal →
   one gets 409, totals don't mix currencies.
Security self-check, then stop.
```

## Phase 9 — Tasks, activities & notes

```
Phase 9: tasks, activities, notes. Read spec §6.6.
1. Tasks: create/complete/cancel, due dates in the org timezone, priority, linked record, "My tasks"
   (today, overdue, upcoming). Automated tasks must use occurrenceKey (unique).
2. Activities: log call/meeting/note on contact/lead/deal; timeline on detail pages (newest first,
   paginated). Stage/status changes appear automatically.
3. Notes are plain text (rendered as text, never HTML).
4. Tests: same occurrenceKey twice → one task; user can't complete someone else's task without scope.
Security self-check, then stop.
```

## Phase 10 — Background jobs & automation

```
Phase 10: background jobs and the automation engine. Read spec §8 and SYSTEM.md §6.10.
1. Tell me how to create an Upstash Redis database; I paste the rediss:// URL into
   Settings → Platform → Background jobs myself. The worker reads it with readPlatformSetting("redis.url").
2. Install bullmq and ioredis (verify versions). If Redis isn't configured yet, the worker logs a clear
   message and exits — the web app keeps working. Create src/worker/index.ts and `npm run worker`.
   Outbox publisher: polls unpublished outbox_events (FOR UPDATE SKIP LOCKED), enqueues, marks published.
3. Rule engine: load enabled rules for the event's tenant, evaluateConditions on FRESH state,
   actions from the allow-list only (automationRuleSchema), actionKey idempotency in automation_runs,
   retries with retryDelayMs + jitter, MAX_ATTEMPTS then NEEDS_REVIEW, cascade depth limit.
4. Delayed jobs (e.g. quote follow-up after 3 business days via followUpDate) re-check conditions
   before acting.
5. Admin: rules list/editor (form, not raw JSON), "test against sample data" preview, run history,
   disable switch. Exception center page: failed runs, failed webhooks, unassigned leads, conflicts,
   with safe "retry" for eligible items.
6. Built-in rules from spec §8 (lead untouched → alert, employee deactivated → reassignment queue, …),
   all disabled by default.
7. Tell me how the worker will be hosted later (SYSTEM.md §10) and how to run it locally.
8. Tests: event processed twice → actions once; reply before follow-up → no task; loop stops at depth 3.
Security self-check, then stop.
```

## Phase 11 — Unified inbox + first connector

```
Phase 11: unified inbox. Read spec §6.4 and §7. First ask me which ONE channel to connect first
(Gmail/Outlook email or WhatsApp Business Platform), then check the provider's CURRENT official docs
online before writing the adapter. All credentials come from Settings (Phase 5) via
readOrganizationSetting — never from .env. Webhook URLs and verify tokens come from the Phase 5 panel.
1. Inbox UI: conversation list (filters: channel, assigned, unread, open, resolved, unassigned),
   conversation pane, customer context pane (contact, lead/deal, next task), internal notes
   (conversation_notes — never sent). Mobile: one pane at a time.
2. Sending: employee writes or picks an editable template → server checks permission, channel status,
   provider rules (e.g. message window/templates) → stores message QUEUED with clientRequestId →
   worker submits → status only advances from provider responses/webhooks. Failed/uncertain shows a
   reason and a safe retry. Warn when another employee is viewing/typing the same conversation.
3. Webhook route /api/v1/webhooks/:provider/:connection: verify signature on raw body, dedupe by
   external event id, org from the integration record, store minimal payload, enqueue processing.
4. Integration settings (extend the Phase 5 Integrations tab): connect via the provider's official
   OAuth/setup flow (OAuth app keys from Settings → Platform), tokens stored as encrypted settings,
   status/health, disconnect (stops sync, follows retention setting).
5. Manual logging for channels we can't sync (phone call summary, in-person).
6. Tests (mocked provider): duplicate webhook → one message; reply goes to correct tenant once; failed
   send recoverable; finance can't read messages by default.
Security self-check, then stop. Then help me plan the MVP pilot.
```

## Phase 12 — Catalog & quotations

```
Phase 12: catalog and quotations. Read spec §6.7–6.8 and SYSTEM.md §6.2, §6.5, §6.12.
1. Catalog admin: items, dated prices per currency, tax rates (with a note that rates must be verified),
   approval policies.
2. Quote builder: pick deal, add catalog lines (server copies description + current price snapshot),
   quantity, discount; totals ONLY from calculateQuote on the server; preview.
3. Versions: contentHash on save; editBehaviour rules; approval request → approvers notified →
   approve/reject bound to contentHash; checkCanSend before sending.
4. PDF generated on the server from a template, stored in the private bucket (tell me how to create it
   and enter its keys in Settings → Platform → File storage myself), documents row, short-lived signed download URL after a permission check.
5. Send through the connected channel or download; record delivery; sent version immutable.
6. Numbering with nextSequence inside a transaction (no duplicates under concurrency).
7. Tests: unapproved/over-discount quote can't be sent; edit after approval → new version, original
   kept; totals match the John example.
Security self-check, then stop.
```

## Phase 13 — Invoices & payments (optional)

```
Phase 13: billing. Read spec §6.9 and SYSTEM.md §6.6. First ask me: will an accounting system (Xero /
QuickBooks) be the source of truth, and which payment provider (PayHere / Stripe)? Check their current
docs online. Keys and webhook secrets come from Settings → Integrations (Phase 5), never .env.
1. Deal won + prerequisites → draft invoice (or request one in the accounting system and mirror it).
   Issue only with invoices.manage.
2. Optional payment link via the provider. Payment webhooks: verify, dedupe, then confirm with a
   provider lookup before reconcilePayment. Quarantined events go to the finance exception queue.
3. Refunds/adjustments only by authorized finance users, recorded as separate payment rows.
4. Tests: replay → no double payment; partial, overpayment, reversal; browser redirect alone never
   marks paid.
Security self-check, then stop.
```

## Phase 14 — Contracts, onboarding & renewals

```
Phase 14: post-sale. Read spec §6.9 (contracts) and §6.10.
1. Contracts: upload or generate from an approved template, status, start/expiry, renewal notice days.
2. On deal won: onboarding checklist tasks and account manager assignment (automation, once).
3. Renewal rule: contract nearing expiry → renewal task for the owner.
4. Tests: renewal task created once; custom terms flagged for human review.
Security self-check, then stop.
```

## Phase 15 — Dashboard

```
Phase 15: dashboard with real data (spec §6.1), styled like docs/design-reference/01 (pastel KPI tiles
with icons, soft area charts, top lists with progress bars) using recharts (verify version) with
animated entry. Only figures the user may see; every number links to
the filtered records behind it; per-currency money; empty states. Queries scoped by tenantDb and the
user's scope. Tests: sales user's dashboard excludes others' records. Security self-check, then stop.
```

## Phase 16 — Reports & exports

```
Phase 16: reports (spec §13, SYSTEM.md §6.11), styled like docs/design-reference/03 (bright cards,
chips, comparison bars, trend line). Date range + timezone + currency filters, metric
definitions shown on hover, N/A for zero denominators, drill-down, same permission filters as records.
Exports: data.export only, rate-limited, audited, CSV with formula-injection protection, generated in
the worker for big files, download via signed URL. Tests for each metric. Security self-check, then stop.
```

## Phase 17 — Security hardening

```
Phase 17: security hardening. Act as a security auditor against OWASP Top 10:2025 and SYSTEM.md §8.
1. Postgres row-level security as a second layer: a migration enabling RLS on tenant tables with a
   policy on current_setting('app.organization_id'), and tenantDb setting it per transaction. Test it.
2. Swap the in-memory rate limiter for Redis from Settings → Platform (same interface).
3. Verify headers/CSP, CSRF origin checks on every /api/v1 write, webhook signature checks.
4. Audit log coverage: sign-in events, role changes, exports, deletes, approvals, payments, merges.
5. npm audit, search the code and git history for hard-coded secrets, check no personal data in logs.
6. Error monitoring + alerts plan (queue depth, failed webhooks, error rate).
7. Write tests: user B can't read/update/delete user A's data via any route; injection and XSS strings
   stored as text; unauthenticated blocked; validation rejects bad input; rate limits work.
8. Write docs/SECURITY-REVIEW.md with the OWASP table: category, what protects us, status.
Don't print any secret values. Then stop.
```

## Phase 18 — Privacy features

```
Phase 18: privacy (SYSTEM.md §8.10–8.12). Not legal advice — remind me to have a lawyer review.
1. Data-subject requests: log a request, due date, export everything about a contact (JSON + CSV),
   correct, erase (delete messages/notes/identities; anonymise in audit logs; keep legally required
   invoices with the name removed where allowed), record consent withdrawal.
2. Retention job in the worker using organizations.retentionDays.
3. Employee: export my profile, delete my account (deactivate membership, remove from Clerk).
4. Pages: privacy policy and terms (plain language, hosting regions, sub-processors: Neon, Clerk,
   Vercel, Upstash, storage, messaging providers), data processing agreement template note.
   Cookie notice only if we add non-essential cookies (we currently don't).
5. Tests: erasure really removes the data (check the database), export contains everything.
Security self-check, then stop.
```

## Phase 19 — Polish + full testing

```
Phase 19: polish and full testing. Run the full testing section of SYSTEM.md §9: typecheck, lint, unit,
integration, production build. Add Playwright end-to-end tests for the spec §15 scenarios (mocked
providers). Accessibility review (keyboard, labels, contrast, focus, reduced motion) and responsive
review at 375/768/1280. Fix everything. Then give me the manual checklist from my playbook, including:
a second account can't see the first account's data, bad input shows friendly errors, every
calculation matches the worked examples on screen.
```
