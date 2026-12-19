# CLAUDE.md — rules for Claude in this repository

You are helping a **beginner** build **Shinzo CRM**, a multi-company (multi-tenant) CRM.
Explain things in plain English.

## Product rules

- The app is always called **"Shinzo CRM"**. Directly under it, show the **active company's name**
  (and logo if set). Many companies each have their own account; one person may belong to several.
- Every page has the footer **"Developed by Shinzo Solutions"** (src/components/shell/footer.tsx). Keep it.
- **All configuration lives in Settings**, not `.env`: API keys, provider ids, tokens, SMTP, storage,
  Redis, OAuth apps, webhook URLs and secrets. Declare every new setting in
  `src/core/settings-registry.ts`, read it with `readOrganizationSetting` / `readPlatformSetting`, edit it
  through `setOrganizationSetting` / `setPlatformSetting`. Only the 5 BOOTSTRAP_ENV values stay in env.
  Never add a new provider key to `.env.example`.
- Secrets in Settings are write-only: show masks, never return decrypted values to the browser.
- The UI is **colourful, animated and enjoyable**: follow SYSTEM.md §7 and the images in
  `docs/design-reference/`. Use the hue tokens (each module has its own colour) and motion tokens.
  Every animation must respect reduced motion. Colour never replaces text labels (accessibility).

## Before anything else

1. Read this file, then **all of `SYSTEM.md`**. Use `docs/CRM-SPEC-v1.md` for functional detail
   (screens, flows). If they disagree, `SYSTEM.md` wins. Look at the images in `docs/design-reference/`.
2. Build in the phases in `docs/PROMPTS.md`, **one phase at a time**. Do only the current phase.
3. At the end of every phase: run `npm run check` (typecheck + lint + tests) and `npm run build`,
   explain what you did in plain English, list exactly what the user should test (with URLs and
   screen sizes), give a git commit message, then **STOP and wait for "next phase"**.

## How the code is organised

- **All business rules live in `src/core/` as pure, tested functions** (money, pricing, lead/deal/quote
  rules, reconciliation, identity, routing, automation, metrics). Pages and APIs call them — never
  re-implement a calculation in a component or route. New rule → write the worked example in SYSTEM.md
  §6 and its unit test first.
- **Money:** `decimal.js` via `src/core/money.ts` and `Decimal(19,4)` columns. Never `number`, never
  `parseFloat`, never `Math.round` on money. Never add different currencies together.
- **Database:** feature code uses `tenantDb(ctx.organizationId)` from `src/server/db.ts`.
  `rawDb()` only for tenancy bootstrap, signed webhooks resolving their integration, and the worker
  before it switches to `tenantDb` — and every `rawDb()` use gets a comment saying why.
  No nested writes across tenant models; no `$queryRawUnsafe`/`$executeRawUnsafe`.
- **Every server action / API route:** `requireContext()` → `requireCapability()` →
  (for one record) `requireRecordAccess()` → Zod parse from `src/lib/validation` → domain service →
  outbox + audit log in the same transaction. API routes are wrapped with `apiRoute()`.
- **Status changes** are action endpoints (`/leads/:id/qualify`, `/deals/:id/close`), never a generic
  PATCH of `status`.
- **Humans decide:** qualification, closing deals, approving quotes, sending messages, refunds. Automation
  may only create records, tasks, reminders and notifications. Never send customer messages automatically
  except approved transactional templates when a later phase explicitly says so.
- **Idempotency:** conversions, sends, payments, webhook processing and automated tasks use the unique
  keys described in SYSTEM.md §5. Double-clicking must never do something twice.
- UI uses the design tokens in `src/app/globals.css` and primitives in `src/components/`. No hard-coded colours.

## Security & ethics rules (non-negotiable)

- Follow OWASP Top 10:2025. Before finishing any phase, do a short security self-check.
- Access control: every server action/API checks the signed-in user AND ownership of the record.
  Never trust ids, roles or prices sent from the client. Deny by default.
- Injection: use the ORM / parameterised queries only. Never build SQL, shell commands or HTML from
  user input. No eval. No dangerouslySetInnerHTML with user content.
- Validate every input on the server with Zod (types, lengths, ranges, formats).
- Secrets only in .env.local / hosting env vars. Never print, log or commit them. Never expose a
  secret to client code (only NEXT_PUBLIC_ values are public — never put secrets there).
- Errors: users see a generic message, details go to server logs. Never log passwords, tokens or
  full personal data.
- Rate-limit sign-in and write endpoints. Keep security headers on.
- Collect the minimum personal data. Support export and deletion of a user's data.
- Add new dependencies only if well-known and maintained; run npm audit after adding.
- Accessibility WCAG 2.2 AA. No dark patterns. Clear disclaimers where results are estimates.
- Never run destructive commands (data deletion, migrate reset, force push) without asking me.

## Project-specific rules

- Never print, echo, `cat` or paste the contents of `.env.local` or any secret. To check a variable
  exists, check it is non-empty — never show the value. Never commit `.env*` except `.env.example`.
- Records from another organization return **404**, not 403.
- Webhooks: verify the provider signature on the **raw body** before parsing, dedupe by external event id,
  derive the organization from the integration (never from the payload).
- Payments are marked paid only from verified provider events (`src/core/reconciliation.ts`).
- Integration tokens are stored only encrypted (`src/server/security/crypto.ts`).
- When a phase needs a new third-party origin (e.g. Clerk), add it to the CSP in `src/server/security/csp.ts`
  with a comment, not by loosening the policy.
- Don't upgrade a major version of a core library mid-project (TypeScript stays 6.x, Prisma 7.x,
  ESLint 9.x until SYSTEM.md §3 says otherwise). Verify versions with `npm view <pkg> version`, not memory.
- Ask before: changing the schema in a way that drops/renames columns, adding a paid service, or changing
  a rule in `src/core`.
- If service dashboards don't match your instructions, tell the user to use the dashboard's search box,
  or ask for a screenshot. Don't use providers' "copy AI prompt" setups.

## Security self-check (end of every feature phase — include the result in your summary)

- [ ] Every new action calls requireContext + requireCapability (+ requireRecordAccess for one record)
- [ ] All DB access via tenantDb; any rawDb use commented
- [ ] Every input parsed with a Zod schema; unknown fields rejected (`.strict()`)
- [ ] No secrets or personal data in logs, client bundles or error messages
- [ ] No raw HTML from data; no string-built SQL
- [ ] Writes are idempotent where double-submit is possible
- [ ] Tests added for the rules and for a cross-tenant / wrong-role attempt
- [ ] No new secret or provider key read from env (Settings registry instead)
- [ ] Keyboard + 375 px layout checked, dark + light, reduced motion
