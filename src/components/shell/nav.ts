import {
  Building2,
  CalendarDays,
  ChartColumn,
  FileText,
  Inbox,
  LayoutDashboard,
  ListChecks,
  type LucideIcon,
  Plug,
  Receipt,
  Settings,
  SquareKanban,
  Users,
  Workflow,
} from "lucide-react";
import { can, type Capability, type Grants } from "@/core/permissions";
import type { Hue } from "../ui";

/** Main navigation (spec §12). Each item shows only if the user has `capability` (checked on the server). */
export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  hue: Hue;
  capability: Capability | null;
  phase: number;
}

export const NAV: readonly NavItem[] = [
  {
    label: "Dashboard",
    href: "/dashboard",
    icon: LayoutDashboard,
    hue: "mint",
    capability: null,
    phase: 15,
  },
  {
    label: "Inbox",
    href: "/inbox",
    icon: Inbox,
    hue: "sky",
    capability: "messages.read",
    phase: 11,
  },
  { label: "Leads", href: "/leads", icon: Users, hue: "amber", capability: "leads.read", phase: 7 },
  {
    label: "Contacts",
    href: "/contacts",
    icon: Users,
    hue: "pink",
    capability: "contacts.read",
    phase: 6,
  },
  {
    label: "Companies",
    href: "/companies",
    icon: Building2,
    hue: "violet",
    capability: "contacts.read",
    phase: 6,
  },
  {
    label: "Deals",
    href: "/deals",
    icon: SquareKanban,
    hue: "mint",
    capability: "deals.read",
    phase: 8,
  },
  {
    label: "Tasks",
    href: "/tasks",
    icon: ListChecks,
    hue: "coral",
    capability: "tasks.read",
    phase: 9,
  },
  {
    label: "Calendar",
    href: "/calendar",
    icon: CalendarDays,
    hue: "sky",
    capability: "tasks.read",
    phase: 9,
  },
  {
    label: "Quotations",
    href: "/quotations",
    icon: FileText,
    hue: "violet",
    capability: "quotes.create",
    phase: 12,
  },
  {
    label: "Invoices",
    href: "/invoices",
    icon: Receipt,
    hue: "green",
    capability: "invoices.read",
    phase: 13,
  },
  {
    label: "Reports",
    href: "/reports",
    icon: ChartColumn,
    hue: "pink",
    capability: "reports.read",
    phase: 16,
  },
  {
    label: "Automations",
    href: "/automations",
    icon: Workflow,
    hue: "amber",
    capability: "automation.manage",
    phase: 10,
  },
  {
    label: "Integrations",
    href: "/settings/integrations",
    icon: Plug,
    hue: "sky",
    capability: "integrations.manage",
    phase: 5,
  },
  {
    label: "Settings",
    href: "/settings",
    icon: Settings,
    hue: "violet",
    capability: "org.settings.manage",
    phase: 5,
  },
];

export function visibleNavigation(grants: Grants) {
  return NAV.filter((item) => !item.capability || can(grants, item.capability));
}
