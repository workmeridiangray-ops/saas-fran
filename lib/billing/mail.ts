import { asService } from "@/lib/db";
import { link, sendMail } from "@/lib/mail";
import { formatMinor } from "@/lib/rules/money";

type Due = { kind: "invoice" | "late" | "receipt"; number: string; amount_minor: string; currency: string; due_at: string; company: string; recipients: string[] };
/** Emails new invoices, late notices and receipts to each company's billing contacts. Each goes out once; one that fails to send is tried again with the other mail. */
export async function mailInvoices(): Promise<number> {
  const due = await asService((db) => db.q<Due>("select * from app.take_invoice_mail()")); let n = 0;
  for (const i of due) for (const to of i.recipients) {
    const amount = formatMinor(Number(i.amount_minor), i.currency), where = link("/billing");
    await sendMail(to, (tr, date) => i.kind === "receipt" ? [tr("Receipt for invoice {0}", i.number), tr("We have received {0} for invoice {1} of {2}. Thank you.\n\nYour invoices: {3}", amount, i.number, i.company, where)]
      : i.kind === "late" ? [tr("Invoice {0} is late", i.number), tr("Invoice {0} of {1} for {2} was due on {3} and hasn't been paid yet. If you have just paid, there is nothing more to do.\n\nSee it and pay: {4}", i.number, i.company, amount, date(i.due_at), where)]
      : [tr("Invoice {0}", i.number), tr("There is a new invoice for {0}: {1}, {2}, due on {3}.\n\nSee it and pay: {4}", i.company, i.number, amount, date(i.due_at), where)]);
    n++;
  }
  return n;
}
