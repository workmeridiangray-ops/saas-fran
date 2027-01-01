"use server";
import { asUser, type Db } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { fail, run, str, uuid } from "@/lib/flash";
import { parseMinor } from "@/lib/rules/money";

async function change(f: FormData, ok: string, fn: (db: Db, company: string, id: string) => Promise<void>) {
  const ctx = await requireCtx(), id = uuid(f, "id");
  return run(`/branches/${id}`, `/branches/${id}`, ok, () => asUser(ctx.user.id, (db) => fn(db, ctx.companyId, id)));
}
export async function saveHours(f: FormData) {
  return change(f, "Opening hours saved.", async (db, company, id) => {
    for (const n of [1, 2, 3, 4, 5, 6, 7]) { const o = str(f, `o${n}`), c = str(f, `c${n}`); if (!o !== !c) fail("Give both an opening and a closing time, or leave the day empty."); if (o && o === c) fail("Opening and closing can't be the same time.");
      await db.q("insert into branch_hours(company_id, branch_id, weekday, opens, closes) values ($1,$2,$3,$4,$5) on conflict (branch_id, weekday) do update set opens = excluded.opens, closes = excluded.closes", [company, id, n, o || null, c || null]); } });
}
export async function saveServices(f: FormData) {
  return change(f, "Services saved.", async (db, _company, id) => {
    const list = [...new Map(str(f, "services").split(/[\n,;]/).map((s) => s.trim().slice(0, 60)).filter(Boolean).map((s) => [s.toLowerCase(), s])).values()]; if (list.length > 30) fail("List up to 30 services.");
    await db.q("update branches set services = $2 where id = $1", [id, list]); });
}
export async function addContact(f: FormData) {
  return change(f, "Contact added.", async (db, company, id) => {
    const name = str(f, "contact_name"); if (name.length < 2) fail("Enter the contact's name."); if (!str(f, "contact_phone") && !str(f, "contact_email")) fail("Give a phone number or an email address.");
    await db.q("insert into branch_contacts(company_id, branch_id, name, job, phone, email) values ($1,$2,$3,$4,$5,$6)", [company, id, name, str(f, "job"), str(f, "contact_phone"), str(f, "contact_email")]); });
}
export async function removeContact(f: FormData) { return change(f, "Contact removed.", async (db, _c, id) => { if ((await db.q("delete from branch_contacts where id = $1 and branch_id = $2 returning id", [uuid(f, "contact"), id])).length === 0) fail("That contact wasn't found."); }); }
export async function saveTarget(f: FormData) {
  return change(f, "Target saved.", async (db, company, id) => {
    const month = str(f, "month"), v = parseMinor(str(f, "target")); if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) fail("Choose a month."); if (!v.ok || v.value <= 0) fail("Enter an amount such as 1250.00.");
    await db.q("insert into branch_targets(company_id, branch_id, month, sales_minor) values ($1,$2,$3::date,$4) on conflict (branch_id, month) do update set sales_minor = excluded.sales_minor", [company, id, `${month}-01`, v.ok ? v.value : 0]); });
}
