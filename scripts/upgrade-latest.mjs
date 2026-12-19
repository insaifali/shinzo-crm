#!/usr/bin/env node
/**
 * Safe upgrade: `npm run upgrade:latest`
 *  1. Shows what is outdated.
 *  2. Updates packages WITHIN their allowed ranges (minor + patch only — no breaking majors).
 *  3. Runs the security audit, typecheck, lint and tests.
 * Major versions are listed for you to decide on, one at a time, with Claude's help.
 * If anything fails: `git checkout package.json package-lock.json && npm install` to undo.
 */
import { execSync } from "node:child_process";

const run = (cmd, { allowFail = false } = {}) => {
  console.log(`\n$ ${cmd}`);
  try {
    execSync(cmd, { stdio: "inherit" });
    return true;
  } catch {
    if (!allowFail) {
      console.error(
        `\n✖ "${cmd}" failed. Undo with: git checkout package.json package-lock.json && npm install`,
      );
      process.exit(1);
    }
    return false;
  }
};

console.log(
  'Outdated packages ("Latest" above "Wanted" means a MAJOR upgrade — not applied automatically):',
);
run("npm outdated", { allowFail: true });
run("npm update");
run("npm audit --audit-level=high", { allowFail: true });
run("npm run typecheck");
run("npm run lint");
run("npm test");
console.log("\n✔ Minor/patch updates applied and checks passed. Review the diff, then commit.");
