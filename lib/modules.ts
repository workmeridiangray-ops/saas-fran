/** What each plan module is called on screen. */
export const MODULE_LABEL: Record<string, string> = { tasks: "Tasks and checklists", inspections: "Inspections", documents: "Knowledge", tickets: "Tickets", franchise: "Franchise", projects: "Opening projects", assets: "Assets & licences", marketing: "Campaigns and customer feedback", industry: "Industry tools", people: "People & access", payroll: "Time clock and payroll", training: "Training", purchasing: "Purchasing", stock: "Stock", royalties: "Sales & royalties", integrations: "Integrations", reports: "Reports" };
/** Access is managed in People, so it always stays on. */
export const ALWAYS_ON = ["people"];
export const NUMBERED = { ticket: ["Tickets", "TCK"], requisition: ["Requisitions", "REQ"], po: ["Purchase orders", "PO"], quote_request: ["Quote requests", "RFQ"], supplier_return: ["Supplier returns", "RTN"], agreement: ["Franchise agreements", "AGR"], royalty: ["Royalty statements", "ROY"], credit_note: ["Credit notes", "CRN"], pay: ["Pay runs", "PAY"] } as const;
export type Numbered = keyof typeof NUMBERED;
