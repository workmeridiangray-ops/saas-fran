import { tr } from "@/lib/t";

/** One line of our own invoice, as app.invoice_lines writes it. */
export interface InvoiceLine { kind: "plan" | "part" | "addon" | "discount"; name: string; qty: number; amount: number }
export const lineLabel = (l: InvoiceLine) => l.kind === "plan" ? tr("{0} plan", l.name) : l.kind === "addon" ? tr("{0} × {1}", l.qty, l.name) : l.kind === "part" ? tr("{0} × {1}, for the days since it was added", l.qty, l.name) : tr("Discount {0}", l.name);
