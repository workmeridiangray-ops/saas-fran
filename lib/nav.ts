import type { Action, Resource } from "@/lib/rules/permissions";

export interface NavItem { label: string; href: string; resource: Resource; module?: string; /** Seeing this instead is enough too. */ or?: Resource; /** Needed to see it, when viewing the resource isn't enough. */ action?: Action; icon: string; term?: "branch" | "task" | "ticket" }
export interface NavGroup { label: string; items: NavItem[] }

/** Groups follow brief B3. An item shows only if the role can view it and the plan includes its module. */
export const NAV: NavGroup[] = [
  { label: "Operations", items: [
    { label: "Command centre", href: "/", resource: "tasks", icon: "layout" },
    { label: "Announcements", href: "/announcements", resource: "tasks", icon: "megaphone" },
    { label: "Approvals", href: "/approvals", resource: "approvals", icon: "check" },
    { label: "Tasks", href: "/tasks", resource: "tasks", module: "tasks", icon: "list", term: "task" },
    { label: "Checklists", href: "/checklists", resource: "tasks", module: "tasks", icon: "ticks" },
    { label: "Calendar", href: "/calendar", resource: "tasks", icon: "calendar" },
    { label: "Handover", href: "/handover", resource: "tasks", module: "tasks", icon: "message" },
    { label: "Inspections", href: "/inspections", resource: "inspections", module: "inspections", icon: "clipboard" },
    { label: "Knowledge", href: "/knowledge", resource: "documents", module: "documents", icon: "book" },
    { label: "Tickets", href: "/tickets", resource: "tickets", module: "tickets", icon: "life", term: "ticket" },
  ]},
  { label: "Network", items: [
    { label: "Branches", href: "/branches", resource: "branches", icon: "store", term: "branch" },
    { label: "Organisation", href: "/organisation", resource: "organisation", icon: "tree" },
    { label: "Franchise", href: "/franchise", resource: "franchise", module: "franchise", icon: "handshake" },
    { label: "Opening projects", href: "/projects", resource: "projects", module: "projects", icon: "rocket" },
    { label: "Assets & licences", href: "/assets", resource: "assets", module: "assets", icon: "wrench" },
    { label: "Campaigns", href: "/campaigns", resource: "marketing", module: "marketing", icon: "megaphone" },
    { label: "Customer feedback", href: "/surveys", resource: "marketing", module: "marketing", icon: "message" },
    { label: "Industry tools", href: "/industry", resource: "industry", module: "industry", icon: "factory" },
  ]},
  { label: "People", items: [
    { label: "People & access", href: "/people", resource: "users", module: "people", icon: "users" },
    { label: "Staff records", href: "/staff", resource: "people", module: "people", icon: "users" },
    { label: "Roster & leave", href: "/roster", resource: "people", module: "people", icon: "calendar" },
    { label: "Time clock", href: "/time", resource: "people", module: "payroll", icon: "clock" },
    { label: "Payroll", href: "/payroll", resource: "people", action: "sensitive", module: "payroll", icon: "coins" },
    { label: "Training", href: "/training", resource: "training", module: "training", icon: "cap" },
  ]},
  { label: "Purchasing", items: [{ label: "Purchasing", href: "/purchasing", resource: "purchasing", module: "purchasing", icon: "cart" },
    { label: "Stock", href: "/stock", resource: "inventory", module: "stock", icon: "box" }]},
  { label: "Finance", items: [{ label: "Sales & royalties", href: "/royalties", resource: "royalties", or: "sales", module: "royalties", icon: "coins" }]},
  { label: "Reports", items: [{ label: "Reports & exports", href: "/reports", resource: "reports", icon: "chart" }]},
  { label: "Settings", items: [
    { label: "Plan & billing", href: "/billing", resource: "billing", icon: "card" },
    { label: "Configuration studio", href: "/studio", resource: "studio", icon: "sliders" },
    { label: "Integrations", href: "/integrations", resource: "integrations", module: "integrations", icon: "plug" },
    { label: "Audit log", href: "/audit", resource: "organisation", icon: "shield" },
  ]},
];
