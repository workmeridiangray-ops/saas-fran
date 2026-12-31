import { NextResponse } from "next/server";
import { asService } from "@/lib/db";
import { verifyStripeSignature } from "@/lib/billing/stripe";

export const dynamic = "force-dynamic";

/** Stripe tells us a checkout finished. The signature is checked on the raw body before anything is parsed. */
export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > 512_000) return new NextResponse("Too large", { status: 413 });
  if (!verifyStripeSignature(process.env.STRIPE_WEBHOOK_SECRET ?? "", raw, req.headers.get("stripe-signature"))) return new NextResponse("Bad signature", { status: 400 });
  const ev = JSON.parse(raw) as { id: string; type: string; data: { object: { id: string; payment_status?: string; amount_total?: number; currency?: string } } };
  const o = ev.data.object;
  // Recording the event and acting on it share one transaction: a failure leaves neither, so Stripe's retry works.
  const result = await asService(async (db) => {
    const first = await db.one("insert into payment_events(event_id, type) values ($1,$2) on conflict do nothing returning event_id", [ev.id, ev.type]);
    if (!first) return "repeat";
    if (ev.type === "checkout.session.expired") { await db.q("update payment_attempts set status = 'expired', settled_at = now() where session_id = $1 and status = 'created'", [o.id]); return "expired"; }
    const settled = (ev.type === "checkout.session.completed" && o.payment_status === "paid") || ev.type === "checkout.session.async_payment_succeeded";
    if (!settled) return "ignored";
    return (await db.one<{ r: string }>("select app.settle_checkout($1,$2,$3) r", [o.id, o.amount_total ?? null, o.currency ?? null]))!.r;
  });
  if (result === "mismatch" || result === "duplicate" || result === "unknown") console.error(`[billing] checkout ${o.id}: ${result}`);
  return NextResponse.json({ received: true, result });
}
