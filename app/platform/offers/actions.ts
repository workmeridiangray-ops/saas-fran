"use server";
import { asService } from "@/lib/db";
import { fail, run, str, uuid } from "@/lib/flash";
import { platformAudit, requireStaff } from "@/lib/platform";
import { parseMinor } from "@/lib/rules/money";

const P = "/platform/offers";
const whole = (v: string, max: number, msg: string, min = 1) => { if (v === "") return null; const n = Number(v); if (!Number.isInteger(n) || n < min || n > max) fail(msg); return n; };
export async function createAddon(f: FormData) {
  const staff = await requireStaff(["super_admin"]);
  return run(P, P, "Add-on on sale.", async () => {
    const name = str(f, "name"), price = parseMinor(str(f, "price")), [b, u, s] = ["branches", "users", "storage"].map((k) => whole(str(f, k), 1_000_000, "Enter whole numbers.", 0) ?? 0) as [number, number, number];
    if (name.length < 2) fail("Give it a name."); if (!price.ok || price.value < 0) return fail("Enter a price, such as 20.00."); if (b + u + s === 0) fail("Say what it adds: branches, users or storage.");
    await asService(async (db) => { const r = await db.one<{ id: string }>("insert into addons(name, monthly_price_minor, extra_branches, extra_users, extra_storage_mb) values ($1,$2,$3,$4,$5) returning id", [name.slice(0, 80), price.value, b, u, s]); await platformAudit(db, staff.user.id, null, "addons", "new", r!.id); }, staff.user.id);
  });
}
export async function toggleAddon(f: FormData) {
  const staff = await requireStaff(["super_admin"]); const id = uuid(f, "id");
  return run(P, P, "Saved. Companies that have it keep it at their price.", async () => { await asService(async (db) => { await db.q("update addons set on_sale = not on_sale where id = $1", [id]); await platformAudit(db, staff.user.id, null, "addons", "on_sale", id); }, staff.user.id); });
}
export async function createCoupon(f: FormData) {
  const staff = await requireStaff(["super_admin", "billing"]);
  return run(P, P, "Code created.", async () => {
    const code = str(f, "code").toUpperCase(), pct = whole(str(f, "percent"), 100, "Enter a percentage from 1 to 100."), amt = str(f, "amount"), months = whole(str(f, "months"), 36, "Enter 1 to 36 months, or leave it blank for always."), max = whole(str(f, "max_uses"), 1_000_000, "Enter whole numbers."), until = str(f, "until") || null;
    if (!/^[A-Z0-9-]{4,30}$/.test(code)) fail("Use 4 to 30 letters, numbers or dashes."); const a = amt ? parseMinor(amt) : null; if ((pct === null) === !amt) fail("Enter either a percentage or an amount."); if (a && (!a.ok || a.value <= 0)) fail("Enter a price, such as 20.00.");
    await asService(async (db) => { if (await db.one("select 1 from coupons where code = $1", [code])) fail("That code already exists.");
      const r = await db.one<{ id: string }>("insert into coupons(code, percent, amount_minor, months, valid_until, max_uses) values ($1,$2,$3,$4,$5,$6) returning id", [code, pct, a?.ok ? a.value : null, months, until, max]); await platformAudit(db, staff.user.id, null, "coupons", "new", r!.id); }, staff.user.id);
  });
}
export async function toggleCoupon(f: FormData) {
  const staff = await requireStaff(["super_admin", "billing"]); const id = uuid(f, "id");
  return run(P, P, "Saved. Companies already using it keep their discount.", async () => { await asService(async (db) => { await db.q("update coupons set active = not active where id = $1", [id]); await platformAudit(db, staff.user.id, null, "coupons", "active", id); }, staff.user.id); });
}
