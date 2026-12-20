# Background jobs

Use a separate Upstash Redis database for each environment. Never share a queue between development and production. Workers consume jobs from the same queue name.

1. Open the [Upstash Console](https://console.upstash.com/), choose Redis and create a database near your worker. Review the plan before confirming. Leave eviction off. [BullMQ polls even while idle](https://upstash.com/docs/redis/integrations/bullmq).
2. In the connection details, copy the TLS Redis connection string beginning with `rediss://`. The worker accepts an Upstash host ending in `.upstash.io`. Keep the password private.
3. As a platform admin, open **Settings → Platform → Background jobs**. Save the Redis URL and test the connection. Restart workers after changing it.
4. From the project root, run `npm run dev` and, in a second terminal, `npm run worker`. Use Ctrl+C to stop the worker. The web app can still record events while the worker is offline.
5. As a company admin, open **Automations → New rule**. Keep the new lead notification defaults, test the preview, enable and save. Create a fresh test lead, then refresh Automations. Expect one successful action and an in-app alert for the team manager or fallback administrator. Disable the rule and create another lead. The automation should produce no second alert. Lead capture still creates the normal response task.

## Operations

- `npm run worker -- --check` reads the encrypted setting and validates its format. Use the connection test in Settings to check connectivity.
- Deploy the worker as a separate always-on Node 24 process on Railway, Render, Fly.io or a VPS. Use the same application revision, database and bootstrap secrets as the web app. Install with `npm ci --include=dev` to include tsx and generate Prisma Client. Run `npm run worker` with automatic restarts. Keep the web app on its own host.
- The worker checks the outbox every five seconds while idle and checks month-end and active contract dates every fifteen minutes in company time. A rule only applies to events created since that rule version was saved.
- Quotation events use the quotation ID. The default follow-up is three business days after sending, at company opening time. Without a quotation-specific reply link, later inbound messages from the contact or message activities on the deal suppress the task.
- Open **Automations → Exception center** to inspect failures. Fix the assignment or connectivity problem first. Retry is available for eligible actions on the same enabled rule version. Successful actions keep their original keys. Webhook failures are visible here and require connector-specific verification before replay.
- Inquiry capture and employee deactivation already perform their core work synchronously. Templates supplement those operations. The payment and month-end templates send internal reminders only. Payment reconciliation and report delivery belong to their respective phases.
