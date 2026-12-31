import { asService } from "@/lib/db";
import { link } from "@/lib/mail";
import { createCheckout } from "./stripe";

/**
 * How a customer pays a SaaS invoice. With STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET set, invoices get a
 * "Pay by card" button that opens Stripe's hosted checkout; the signed webhook marks the invoice paid.
 * Without them, invoices are paid by bank transfer and platform billing staff record the payment.
 */
export interface Invoice { id: string; number: string; amountMinor: number; currency: string; companyId: string }
export const cardPayments = () => !!process.env.STRIPE_SECRET_KEY && !!process.env.STRIPE_WEBHOOK_SECRET;
export const instructions = (inv: { number: string }) =>
  process.env.BILLING_INSTRUCTIONS ?? `Pay by bank transfer and quote ${inv.number} as the reference. We confirm payment within one business day.`;

/** The checkout page for an open invoice. An unexpired one is reused, so two tabs lead to the same payment. */
export async function checkoutUrl(inv: Invoice, email: string): Promise<string> {
  const prior = await asService((db) => db.one<{ checkout_url: string; fresh: boolean; n: string; same: boolean }>(
    `select checkout_url, created_at > now() - interval '23 hours' and status = 'created' fresh, amount_minor = $2 same,
            (select count(*) from payment_attempts where invoice_id = $1) n
       from payment_attempts where invoice_id = $1 order by created_at desc limit 1`, [inv.id, inv.amountMinor]));
  if (prior?.fresh && prior.same) return prior.checkout_url;
  const s = await createCheckout({ invoiceId: inv.id, number: inv.number, amountMinor: inv.amountMinor, currency: inv.currency, email, attempt: Number(prior?.n ?? 0) + 1,
    successUrl: link(`/billing?paid=${encodeURIComponent(inv.number)}`), cancelUrl: link("/billing?cancelled=1") });
  await asService((db) => db.q(
    "insert into payment_attempts(invoice_id, provider, session_id, checkout_url, amount_minor, currency, livemode) values ($1,'stripe',$2,$3,$4,$5,$6) on conflict (session_id) do nothing",
    [inv.id, s.id, s.url, inv.amountMinor, inv.currency, s.livemode]));
  return s.url;
}
