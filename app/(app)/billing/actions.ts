"use server";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { redirect } from "next/navigation";
import { fail, run, str, uuid } from "@/lib/flash";
import { cardPayments, checkoutUrl } from "@/lib/billing/provider";

export async function changePlan(f: FormData) {
  const ctx = await requireCtx(); const to = str(f, "to");
  return run(`/billing?to=${to}`, "/billing", "", async () => {
    if (!ctx.has("configure", "billing")) fail("Only a billing owner can change the plan.");
    const when = await asUser(ctx.user.id, async (db) => (await db.one<{ w: string }>("select public.request_plan_change($1, $2) w", [ctx.companyId, to]))!.w);
    return `/billing?changed=${when}`;
  });
}
export async function cancelPendingChange() {
  const ctx = await requireCtx();
  return run("/billing", "/billing", "Scheduled plan change cancelled.", async () => {
    if (!ctx.has("configure", "billing")) fail("Only a billing owner can change the plan.");
    await asUser(ctx.user.id, async (db) => {
      const s = await db.one<{ plan_id: string }>("select plan_id from subscriptions where company_id = $1", [ctx.companyId]);
      // Re-requesting the current plan clears nothing on its own, so use the same function and let it store "current" as pending.
      await db.q("select public.request_plan_change($1, $2)", [ctx.companyId, s!.plan_id]);
    });
  });
}
export async function closeCompany(f: FormData) {
  const ctx = await requireCtx(); const confirm = str(f, "confirm");
  return run("/billing", "/billing", "Closure started. The workspace stays readable so you can export your data.", async () => {
    if (confirm !== ctx.company.name) fail("Type the company name exactly to confirm.");
    await asUser(ctx.user.id, (db) => db.q("select public.close_company($1)", [ctx.companyId]));
  });
}

/** Opens the hosted card checkout for one open invoice. Works while the workspace is read-only, so a late payer can fix it. */
export async function payInvoice(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id"); let url: string | null = null;
  try {
    if (ctx.has("configure", "billing") && cardPayments()) {
      const inv = await asUser(ctx.user.id, (db) => db.one<{ id: string; number: string; amount_minor: string; currency: string }>("select id, number, amount_minor, currency from platform_invoices where id = $1 and company_id = $2 and status = 'open'", [id, ctx.companyId]));
      if (inv) url = await checkoutUrl({ id: inv.id, number: inv.number, amountMinor: Number(inv.amount_minor), currency: inv.currency, companyId: ctx.companyId }, ctx.user.email);
    }
  } catch (e) { console.error("[billing] checkout", e); }
  redirect(url ?? `/billing?err=${encodeURIComponent("Card payment couldn't be started. Try again in a minute, or pay by bank transfer.")}`);
}
export async function addAddon(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "addon"), qty = Number(str(f, "qty"));
  return run("/billing", "/billing", "Added. Your new limits apply now.", async () => {
    if (!Number.isInteger(qty) || qty < 1 || qty > 50) fail("Choose between 1 and 50.");
    await asUser(ctx.user.id, (db) => db.q("select public.add_addon($1,$2,$3)", [ctx.companyId, id, qty]));
  });
}
export async function removeAddon(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id");
  return run("/billing", "/billing", "Add-on removed. If it was already paid for, it stays until this month ends.", async () => { await asUser(ctx.user.id, (db) => db.q("select public.remove_addon($1)", [id])); });
}
export async function applyCode(f: FormData) {
  const ctx = await requireCtx(); const code = str(f, "code");
  return run("/billing", "/billing", "Discount added.", async () => { await asUser(ctx.user.id, (db) => db.q("select public.redeem_coupon($1,$2)", [ctx.companyId, code])); });
}
export async function saveBillingContacts(f: FormData) {
  const ctx = await requireCtx();
  return run("/billing", "/billing", "Saved. The next invoice goes to these addresses.", async () => {
    const emails = [...new Set(str(f, "emails").split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean))];
    await asUser(ctx.user.id, (db) => db.q("select public.set_billing_contacts($1, $2)", [ctx.companyId, emails]));
  });
}
