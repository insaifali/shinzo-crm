/**
 * Make an existing user a Shinzo platform admin (or remove it):
 *   npm run platform:admin -- --email you@example.com
 *   npm run platform:admin -- --email you@example.com --remove
 * The user must have signed in once (Phase 3) so their account exists.
 * This is deliberately a terminal-only action: no web page can grant platform admin.
 */
import { config as loadEnv } from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

loadEnv({ path: ".env.local", quiet: true });

const args = process.argv.slice(2);
const emailIndex = args.indexOf("--email");
const email = emailIndex >= 0 ? args[emailIndex + 1]?.trim().toLowerCase() : undefined;
const remove = args.includes("--remove");

if (!email) {
  console.error("Usage: npm run platform:admin -- --email you@example.com [--remove]");
  process.exit(1);
}
const connectionString = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;
if (!connectionString) {
  console.error("Set DATABASE_URL in .env.local first.");
  process.exit(1);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

async function main() {
  const user = await prisma.user.findUnique({ where: { email: email! } });
  if (!user) throw new Error("No user with that email. Sign in once first.");
  await prisma.user.update({ where: { id: user.id }, data: { isPlatformAdmin: !remove } });
  await prisma.auditLog.create({
    data: {
      actorType: "SYSTEM",
      action: remove ? "platform_admin.revoked" : "platform_admin.granted",
      targetType: "user",
      targetId: user.id,
    },
  });
  console.log(`${email} is ${remove ? "no longer" : "now"} a platform admin.`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
