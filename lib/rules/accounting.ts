/** Turns what happened into balanced journal lines an accountant can import. Amounts are minor units. */
export const ACCOUNTS = { bank: "Bank", receivable: "Owed by franchise partners", royalty_income: "Royalty income", sales: "Sales", takings: "Takings to bank", payables: "Owed to suppliers", purchases: "Purchases" } as const;
export type Account = keyof typeof ACCOUNTS;
export type EntryKind = "royalty" | "credit" | "partner_payment" | "sales" | "supplier_invoice" | "supplier_payment";
export interface Entry { kind: EntryKind; day: string; number: string; party: string; branch: string; amount: number }
/** Which account goes up on the left (debit) and on the right (credit). */
export const POSTING: Record<EntryKind, { label: string; debit: Account; credit: Account }> = {
  royalty: { label: "Royalty statement", debit: "receivable", credit: "royalty_income" },
  credit: { label: "Credit note", debit: "royalty_income", credit: "receivable" },
  partner_payment: { label: "Payment from partner", debit: "bank", credit: "receivable" },
  sales: { label: "Sales, own branch", debit: "takings", credit: "sales" },
  supplier_invoice: { label: "Supplier invoice", debit: "purchases", credit: "payables" },
  supplier_payment: { label: "Payment to supplier", debit: "payables", credit: "bank" },
};
export const HEADERS = ["Date", "Type", "Number", "Party", "Branch", "Account code", "Account", "Debit", "Credit", "Currency"];
const plain = (n: number) => `${Math.floor(n / 100)}.${String(n % 100).padStart(2, "0")}`;

/** Two lines for each entry. A negative amount (a month of more refunds than sales) swaps the sides; zero writes nothing. */
export function journal(entries: Entry[], codes: Partial<Record<Account, string>>, currency: string): string[][] {
  return entries.flatMap((e) => {
    if (e.amount === 0) return [];
    const p = POSTING[e.kind], [dr, cr] = e.amount > 0 ? [p.debit, p.credit] : [p.credit, p.debit], v = plain(Math.abs(e.amount));
    const line = (a: Account, d: string, c: string) => [e.day, p.label, e.number, e.party, e.branch, codes[a] ?? "", ACCOUNTS[a], d, c, currency];
    return [line(dr, v, ""), line(cr, "", v)];
  });
}
