/**
 * Capabilities and scopes (SYSTEM.md §8.4, spec §3).
 * Enforced on the SERVER for every request, search, export, file and job.
 * Hiding a button is not access control.
 */

export const CAPABILITIES = [
  "org.settings.manage",
  "members.manage",
  "integrations.manage",
  "automation.manage",
  "catalog.manage",
  "audit.read",
  "contacts.read",
  "contacts.write",
  "contacts.merge",
  "leads.read",
  "leads.write",
  "leads.assign",
  "leads.qualify",
  "deals.read",
  "deals.write",
  "deals.close",
  "deals.reopen",
  "messages.read",
  "messages.send",
  "tasks.read",
  "tasks.write",
  "quotes.create",
  "quotes.approve",
  "quotes.send",
  "discounts.approve_nonstandard",
  "invoices.read",
  "invoices.manage",
  "payments.manage",
  "reports.read",
  "data.export",
  "privacy.requests.manage",
] as const;

export type Capability = (typeof CAPABILITIES)[number];

/** Widest first. "own" = records the user created/owns personally (reports). */
export const SCOPES = ["organization", "team", "assigned", "own"] as const;
export type Scope = (typeof SCOPES)[number];

const SCOPE_RANK: Record<Scope, number> = { organization: 4, team: 3, assigned: 2, own: 1 };

export type Grant = { capability: Capability; scope: Scope };
export type Grants = ReadonlyMap<Capability, Scope>;

export function isCapability(value: string): value is Capability {
  return (CAPABILITIES as readonly string[]).includes(value);
}

/** Combine grants from all of a member's roles, keeping the widest scope per capability. */
export function mergeGrants(grants: ReadonlyArray<{ capability: string; scope: string }>): Grants {
  const result = new Map<Capability, Scope>();
  for (const g of grants) {
    if (!isCapability(g.capability) || !(SCOPES as readonly string[]).includes(g.scope)) continue; // unknown → ignored (deny)
    const scope = g.scope as Scope;
    const current = result.get(g.capability);
    if (!current || SCOPE_RANK[scope] > SCOPE_RANK[current]) result.set(g.capability, scope);
  }
  return result;
}

export function can(grants: Grants, capability: Capability): boolean {
  return grants.has(capability);
}

export interface Viewer {
  membershipId: string;
  teamId: string | null;
}

export interface OwnedRecord {
  ownerId: string | null;
  /** Team of the record owner (resolved by the caller) */
  ownerTeamId: string | null;
  /** Optional extra people the record is shared with */
  sharedWith?: ReadonlyArray<string>;
}

/** Can this viewer use `capability` on this specific record? Deny by default. */
export function canAccessRecord(
  grants: Grants,
  capability: Capability,
  viewer: Viewer,
  record: OwnedRecord,
): boolean {
  const scope = grants.get(capability);
  if (!scope) return false;
  switch (scope) {
    case "organization":
      return true;
    case "team":
      return (
        record.ownerId === viewer.membershipId ||
        (viewer.teamId !== null && record.ownerTeamId === viewer.teamId) ||
        (record.sharedWith?.includes(viewer.membershipId) ?? false)
      );
    case "assigned":
    case "own":
      return (
        record.ownerId === viewer.membershipId ||
        (record.sharedWith?.includes(viewer.membershipId) ?? false)
      );
  }
}

type RoleDef = { key: string; name: string; grants: Grant[] };

const g = (scope: Scope, ...caps: Capability[]): Grant[] =>
  caps.map((capability) => ({ capability, scope }));

/** Recommended defaults from spec §3. Admins can change them per organization. */
export const DEFAULT_ROLES: readonly RoleDef[] = [
  {
    key: "admin",
    name: "Administrator",
    grants: g("organization", ...CAPABILITIES),
  },
  {
    key: "manager",
    name: "Sales manager",
    grants: [
      ...g(
        "team",
        "contacts.read",
        "contacts.write",
        "contacts.merge",
        "leads.read",
        "leads.write",
        "leads.assign",
        "leads.qualify",
      ),
      ...g(
        "team",
        "deals.read",
        "deals.write",
        "deals.close",
        "deals.reopen",
        "messages.read",
        "messages.send",
      ),
      ...g(
        "team",
        "tasks.read",
        "tasks.write",
        "quotes.create",
        "quotes.approve",
        "quotes.send",
        "invoices.read",
        "reports.read",
      ),
    ],
  },
  {
    key: "sales",
    name: "Sales representative",
    grants: [
      ...g(
        "assigned",
        "contacts.read",
        "contacts.write",
        "leads.read",
        "leads.write",
        "leads.qualify",
      ),
      ...g(
        "assigned",
        "deals.read",
        "deals.write",
        "deals.close",
        "messages.read",
        "messages.send",
      ),
      ...g(
        "assigned",
        "tasks.read",
        "tasks.write",
        "quotes.create",
        "quotes.send",
        "invoices.read",
      ),
      ...g("own", "reports.read"),
    ],
  },
  {
    key: "finance",
    name: "Finance",
    grants: [
      ...g("organization", "invoices.read", "invoices.manage", "payments.manage", "reports.read"),
      ...g("organization", "deals.read", "contacts.read"),
    ],
  },
  {
    key: "support",
    name: "Support / account manager",
    grants: [
      ...g(
        "assigned",
        "contacts.read",
        "contacts.write",
        "deals.read",
        "messages.read",
        "messages.send",
        "tasks.read",
        "tasks.write",
      ),
      ...g("own", "reports.read"),
    ],
  },
];
