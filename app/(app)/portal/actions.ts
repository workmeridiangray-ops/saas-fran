"use server";
import { asUser, type Db } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { checkUpload } from "@/lib/files";
import { fail, run, str, uuid } from "@/lib/flash";
import { parseMinor } from "@/lib/rules/money";

const outside = async (what: string, ...kinds: string[]) => { const ctx = await requireCtx(); if (!ctx.externalKind || !kinds.includes(ctx.externalKind)) fail(`Only ${what} portal users can do that.`); return ctx; };
/** An optional file from the same form, checked before anything is saved. */
async function fileFrom(f: FormData) {
  const file = f.get("file"); if (!(file instanceof File) || file.size === 0) return null;
  const bytes = new Uint8Array(await file.arrayBuffer()), chk = checkUpload(file.name, bytes); if (!chk.ok) return fail(chk.error);
  return { name: chk.safeName, type: chk.type, data: Buffer.from(bytes) };
}
const attach = (db: Db, table: string, id: string, x: { name: string; type: string; data: Buffer } | null) => x ? db.q("select public.portal_attach($1,$2,$3,$4,$5)", [table, id, x.name, x.type, x.data]) : null;
const money = (f: FormData, k: string) => { const m = parseMinor(str(f, k)); if (!m.ok) fail(`Amount: ${m.error}`); const v = m.ok ? m.value : 0; if (v <= 0) fail("Enter an amount above zero."); return v; };

export async function acknowledgeOrder(f: FormData) {
  return run("/portal", "/portal", "Order acknowledged. The buyer can see it.", async () => {
    const ctx = await outside("supplier", "supplier"); const note = str(f, "note"); if (note.length > 500) fail("Keep the note under 500 characters.");
    await asUser(ctx.user.id, (db) => db.q("select public.portal_acknowledge($1, $2)", [uuid(f, "id"), note]));
  });
}
export async function planDelivery(f: FormData) {
  return run("/portal", "/portal", "Delivery date saved. The buyer has been told.", async () => {
    const ctx = await outside("supplier", "supplier"); const on = str(f, "on"); if (!/^\d{4}-\d{2}-\d{2}$/.test(on)) fail("Choose the delivery date.");
    await asUser(ctx.user.id, (db) => db.q("select public.portal_plan_delivery($1, $2)", [uuid(f, "id"), on]));
  });
}
export async function submitInvoice(f: FormData) {
  return run("/portal?tab=invoices", "/portal?tab=invoices", "Invoice sent. You'll be told when it's decided.", async () => {
    const ctx = await outside("supplier", "supplier"); const po = uuid(f, "po_id"), number = str(f, "number"), date = str(f, "date"), amount = money(f, "amount"), file = await fileFrom(f);
    if (!number) fail("Enter your invoice number."); if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail("Enter the invoice date.");
    await asUser(ctx.user.id, async (db) => { const r = (await db.one<{ id: string }>("select public.portal_submit_invoice($1,$2,$3,$4,$5) id", [po, number.slice(0, 60), amount, date, str(f, "note").slice(0, 500)]))!; await attach(db, "supplier_invoices", r.id, file); });
  });
}
export async function sendQuote(f: FormData) {
  return run("/portal?tab=quotes", "/portal?tab=quotes", "Quote sent. You can change it until the request closes.", async () => {
    const ctx = await outside("supplier and contractor", "supplier", "contractor"); const id = uuid(f, "id"), amount = money(f, "amount"), lead = str(f, "lead"), file = await fileFrom(f);
    if (lead !== "" && !(Number.isInteger(Number(lead)) && Number(lead) >= 0 && Number(lead) <= 730)) fail("Lead time is a number of days.");
    await asUser(ctx.user.id, async (db) => { await db.q("select public.portal_quote($1,$2,$3,$4)", [id, amount, lead === "" ? null : Number(lead), str(f, "note").slice(0, 2000)]); await attach(db, "quotes", id, file); });
  });
}
export async function declineQuote(f: FormData) {
  return run("/portal?tab=quotes", "/portal?tab=quotes", "Thanks for letting them know.", async () => { const ctx = await outside("supplier and contractor", "supplier", "contractor"); await asUser(ctx.user.id, (db) => db.q("select public.portal_quote($1, null, null, '')", [uuid(f, "id")])); });
}
