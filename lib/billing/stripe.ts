import { createHmac, timingSafeEqual } from "node:crypto";

/** Stripe's REST API over fetch: hosted Checkout only, so card details never touch this app. */
const base = () => (process.env.STRIPE_API_BASE ?? "https://api.stripe.com").replace(/\/$/, "");
/** Currencies Stripe charges in whole units. The app stores hundredths everywhere, so these are refused rather than overcharged 100x. */
const ZERO_DECIMAL = new Set(["BIF", "CLP", "DJF", "GNF", "JPY", "KMF", "KRW", "MGA", "PYG", "RWF", "UGX", "VND", "VUV", "XAF", "XOF", "XPF"]);

export interface CheckoutInput { invoiceId: string; number: string; amountMinor: number; currency: string; email?: string; successUrl: string; cancelUrl: string; attempt: number }

export function checkoutForm(i: CheckoutInput): URLSearchParams {
  if (ZERO_DECIMAL.has(i.currency.toUpperCase())) throw new Error(`Card payment isn't available in ${i.currency}.`);
  const p = new URLSearchParams({
    mode: "payment", client_reference_id: i.invoiceId, "metadata[invoice_id]": i.invoiceId, "payment_intent_data[metadata][invoice_id]": i.invoiceId,
    "line_items[0][quantity]": "1", "line_items[0][price_data][currency]": i.currency.toLowerCase(),
    "line_items[0][price_data][unit_amount]": String(i.amountMinor), "line_items[0][price_data][product_data][name]": `Network Manager invoice ${i.number}`,
    success_url: i.successUrl, cancel_url: i.cancelUrl,
  });
  if (i.email) p.set("customer_email", i.email);
  return p;
}

export async function createCheckout(i: CheckoutInput): Promise<{ id: string; url: string; livemode: boolean }> {
  const res = await fetch(`${base()}/v1/checkout/sessions`, {
    method: "POST", signal: AbortSignal.timeout(15_000), body: checkoutForm(i),
    // The key makes a double click return the same checkout instead of a second one.
    headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`, "Idempotency-Key": `nm-${i.invoiceId}-${i.attempt}` },
  });
  const j = (await res.json().catch(() => ({}))) as { id?: string; url?: string; livemode?: boolean; error?: { message?: string } };
  if (!res.ok || !j.id || !j.url) throw new Error(`Stripe refused the checkout (${res.status}): ${j.error?.message ?? "no detail"}`);
  return { id: j.id, url: j.url, livemode: !!j.livemode };
}

/** Verify a `Stripe-Signature` header over the raw body. Several v1 values may be present while a secret is being rolled. */
export function verifyStripeSignature(secret: string, raw: string, header: string | null, nowSec = Math.floor(Date.now() / 1000), toleranceSec = 300): boolean {
  if (!secret || !header) return false;
  const parts = header.split(",").map((x) => x.trim().split("=") as [string, string]);
  const t = parts.find(([k]) => k === "t")?.[1] ?? "";
  if (!/^\d+$/.test(t) || Math.abs(nowSec - Number(t)) > toleranceSec) return false;
  const want = createHmac("sha256", secret).update(`${t}.${raw}`).digest();
  return parts.some(([k, v]) => { if (k !== "v1" || !/^[0-9a-f]{64}$/.test(v ?? "")) return false; return timingSafeEqual(Buffer.from(v, "hex"), want); });
}

async function call<T>(path: string, init: RequestInit = {}, key?: string): Promise<T> {
  const res = await fetch(`${base()}${path}`, { ...init, signal: AbortSignal.timeout(15_000), headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`, ...(key && { "Idempotency-Key": key }) } });
  const j = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  // 4xx is Stripe's "no": nothing moved. Anything else leaves us not knowing, and the caller has to ask again.
  if (!res.ok) throw Object.assign(new Error(j.error?.message ?? `Stripe answered ${res.status}.`), { refused: res.status >= 400 && res.status < 500 && res.status !== 409 && res.status !== 429 });
  return j;
}
interface Refund { id: string; status: string; metadata?: { nm_ref?: string }; failure_reason?: string }
/**
 * Sends money back to the card that paid a checkout. `ref` is our own record of it: Stripe is asked first whether that
 * refund already exists, so trying again after a lost answer never pays twice. Without an amount, all of it goes back.
 */
export async function refundCheckout(i: { sessionId: string; ref: string; amountMinor?: number }): Promise<{ id: string; status: "done" | "pending" | "failed"; problem?: string }> {
  const s = await call<{ payment_intent?: string | { id: string } }>(`/v1/checkout/sessions/${encodeURIComponent(i.sessionId)}`), pi = typeof s.payment_intent === "string" ? s.payment_intent : s.payment_intent?.id;
  if (!pi) throw Object.assign(new Error("Stripe has no payment for that checkout."), { refused: true });
  const had = (await call<{ data: Refund[] }>(`/v1/refunds?payment_intent=${encodeURIComponent(pi)}&limit=100`)).data.find((r) => r.metadata?.nm_ref === i.ref);
  const r = had ?? (await call<Refund>("/v1/refunds", { method: "POST", body: new URLSearchParams({ payment_intent: pi, "metadata[nm_ref]": i.ref, ...(i.amountMinor !== undefined && { amount: String(i.amountMinor) }) }) }, `nm-refund-${i.ref}`));
  return { id: r.id, status: r.status === "succeeded" ? "done" : r.status === "failed" || r.status === "canceled" ? "failed" : "pending", ...(r.failure_reason && { problem: r.failure_reason }) };
}
