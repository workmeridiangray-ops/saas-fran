"use server";
import { asService } from "@/lib/db";
import { platformAudit, requireStaff } from "@/lib/platform";
import { fail, run, str, uuid } from "@/lib/flash";
import { parseChecklist } from "@/lib/rules/checklist";
import { parseItems } from "@/lib/rules/inspection";
import { INDUSTRIES } from "@/lib/starters";

export async function saveStarter(f: FormData) {
  const staff = await requireStaff(["super_admin", "support"]); const id = str(f, "id"), at = `/platform/forms?edit=${id || "new"}`;
  return run(at, "/platform/forms", "Saved. Companies that already started from it keep their own copy.", async () => {
    const kind = str(f, "kind"), industry = str(f, "industry"), name = str(f, "name"), items = str(f, "items"), es = str(f, "items_es"), nameEs = str(f, "name_es"); if (!["checklist", "inspection"].includes(kind) || !Object.hasOwn(INDUSTRIES, industry)) fail("A required choice is missing.");
    if (name.length < 2 || name.length > 120) fail("Name the template."); const read = (t: string) => { try { return (kind === "checklist" ? parseChecklist(t) : parseItems(t)).length; } catch (e) { return fail((e as Error).message); } };
    const n = read(items); if (n === 0) fail("Write at least one question."); if (es && read(es) !== n) fail("The Spanish text needs the same number of questions.");
    if (!!es !== !!nameEs) fail("Give both the Spanish name and the Spanish questions, or neither.");
    await asService(async (db) => { const v = [kind, industry, name, items, nameEs || null, es || null];
      const r = id ? await db.one<{ id: string }>("update starter_forms set kind = $1, industry = $2, name = $3, items = $4, name_es = $5, items_es = $6, updated_at = now() where id = $7 returning id", [...v, uuid(f, "id")]) : await db.one<{ id: string }>("insert into starter_forms(kind, industry, name, items, name_es, items_es) values ($1,$2,$3,$4,$5,$6) returning id", v);
      if (!r) fail("That template wasn't found."); await platformAudit(db, staff.user.id, null, "starter_forms", id ? "UPDATE" : "INSERT", r!.id); });
  });
}
export async function hideStarter(f: FormData) { return show(f, false); }
export async function showStarter(f: FormData) { return show(f, true); }
async function show(f: FormData, on: boolean) {
  const staff = await requireStaff(["super_admin", "support"]); const id = uuid(f, "id");
  return run("/platform/forms", "/platform/forms", on ? "Offered to companies again." : "No longer offered. Copies already made are untouched.", async () => { await asService(async (db) => { await db.q("update starter_forms set hidden = $2, updated_at = now() where id = $1", [id, !on]); await platformAudit(db, staff.user.id, null, "starter_forms", on ? "SHOW" : "HIDE", id); }); });
}
