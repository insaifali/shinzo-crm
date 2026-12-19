# Shinzo CRM — starter project

A colourful, multi-company CRM that automates the admin work around sales conversations: capturing
inquiries, routing them, reminders, quotations, payment tracking and reports. People still do the
selling. Each company gets its own Shinzo CRM account, with its name shown under "Shinzo CRM".

This is the **starter**. It runs, and it has:

- the database schema
- the core business rules, with 128 passing tests
- the Settings registry for API keys and webhooks
- the security helpers
- the colourful, animated design system

You build the features with Claude in VS Code, one phase at a time.

_Developed by Shinzo Solutions._

---

## 1. What you need

- **Node.js 24 LTS** (22.12 or newer works). Check with `node -v`. Download from nodejs.org.
- **VS Code** with the Claude extension
- A **GitHub** account
- Later: free accounts at **Neon** (database, Phase 1) and **Clerk** (sign-in, Phase 3).
  Everything else (WhatsApp, email, payments, Redis, file storage…) is entered **inside the app**
  under Settings, not in files.

## 2. First run (about 5 minutes)

1. Unzip this folder somewhere simple, e.g. `Documents/shinzo-crm`.
2. In VS Code: **File → Open Folder…** → choose the folder. Accept the recommended extensions.
3. Open the terminal: **Ctrl + `** (backtick).
4. Run these one by one:

   ```bash
   npm install
   npm test
   npm run dev
   ```

5. Open http://localhost:3000. You should see the colourful Shinzo CRM setup page:
   - **"Setup is running"** with animated tiles
   - a sample pipeline
   - a sample quotation totalling **LKR 172,870.00**
   - the footer "Developed by Shinzo Solutions"

   Try the theme buttons (top right) and the accent colours.

6. Stop the server with **Ctrl + C**.

### Check that your secrets file is protected

On Windows, files whose names start with a dot can get lost when unzipping. Run:

```bash
git init
git check-ignore -v .env.local
```

It must print a line that mentions `.gitignore`. If it prints nothing, tell Claude before going further.

## 3. Put it on GitHub (private)

1. In VS Code, open **Source Control** (left bar) → **Publish to GitHub** → choose **private**.
2. Before you click Commit, look at the file list: **`.env.local` must never be in it.**
3. On GitHub → your repo → **Settings → Code security**, turn on:
   - Dependabot alerts
   - Dependabot security updates
   - secret scanning and push protection (if offered)
4. Turn on two-factor authentication for GitHub, Neon, Clerk and your hosting account.

## 4. Start building

Open the Claude panel in VS Code and paste the **kickoff prompt** from `docs/PROMPTS.md`.
Claude does Phase 0, explains it, and waits. For every phase:

1. Claude finishes and tells you what to test.
2. You test it in the browser, also at phone size (DevTools → **Ctrl/Cmd + Shift + M**).
3. Commit (check `.env.local` is not listed) → **Sync**.
4. Type **`next phase`**.

## 5. Scripts

| Command                                       | What it does                                             |
| --------------------------------------------- | -------------------------------------------------------- |
| `npm run dev`                                 | Start the app at http://localhost:3000                   |
| `npm test`                                    | Run the unit tests                                       |
| `npm run check`                               | Typecheck + lint + tests (run before every commit)       |
| `npm run build` then `npm start`              | Production build and run it locally                      |
| `npm run db:migrate`                          | Apply database changes (Phase 1 onwards)                 |
| `npm run db:seed`                             | Add two demo company accounts to your local database     |
| `npm run db:studio`                           | Browse the database in your browser                      |
| `npm run platform:admin -- --email you@x.com` | Make yourself a Shinzo platform admin (after Phase 3)    |
| `npm run audit`                               | Check packages for known vulnerabilities                 |
| `npm run upgrade:latest`                      | Safely apply minor/patch updates, then re-run all checks |
| `npm run format`                              | Tidy code formatting                                     |

## 6. Where things are

| Path                            | What's there                                                                   |
| ------------------------------- | ------------------------------------------------------------------------------ |
| `SYSTEM.md`                     | The build specification. Claude reads it before every phase                    |
| `CLAUDE.md`                     | Rules Claude must follow in this repo (security, money, settings, design)      |
| `docs/PROMPTS.md`               | Kickoff prompt + one prompt per phase                                          |
| `docs/CRM-SPEC-v1.md`           | The full functional specification                                              |
| `docs/design-reference/`        | The three design reference images                                              |
| `src/core/`                     | Business rules (money, pricing, approvals, payments, routing…) with tests      |
| `src/core/settings-registry.ts` | Every setting, API key and webhook the app can be configured with              |
| `prisma/schema.prisma`          | The database design                                                            |
| `.env.local`                    | **Only 5 bootstrap secrets** (database, Clerk, encryption key). Never share it |

## 7. Secrets — rules that always apply

- The 5 bootstrap values go only in `.env.local` (and later in your hosting dashboard).
- All other keys (WhatsApp, email, Stripe, PayHere, Redis, storage…) go in **Settings** inside the app.
  They're stored encrypted and never shown again in full.
- Never paste secrets into chat, code or GitHub.
- If a secret was ever pushed, even to a private repo: **reset it** in that service's dashboard.
  Deleting the file doesn't undo a leak.

## 8. Notes

- Sample data (the "John" quotation, the 18% VAT rate, the demo companies) is fictional. Configure real
  tax rates and check them with your tax authority.
- Privacy law: if you store personal data about people in Sri Lanka, the core obligations of the
  Personal Data Protection Act apply from 1 January 2027. See SYSTEM.md §8.12. This is not legal advice.
