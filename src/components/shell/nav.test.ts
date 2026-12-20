import { expect, it } from "vitest";
import { DEFAULT_ROLES, mergeGrants } from "@/core/permissions";
import { NAV, visibleNavigation } from "./nav";

it("keeps ungranted modules out of the workspace and module lookup", () => {
  expect(visibleNavigation(new Map()).map((item) => item.href)).toEqual(["/dashboard"]);
  const modules = (key: string) =>
    visibleNavigation(mergeGrants(DEFAULT_ROLES.find((role) => role.key === key)!.grants)).map(
      (item) => item.href,
    );
  expect(modules("admin")).toHaveLength(NAV.length);
  expect(modules("finance")).not.toContain("/inbox");
  expect(modules("sales")).not.toContain("/settings");
  expect(modules("sales")).toContain("/leads");
});
