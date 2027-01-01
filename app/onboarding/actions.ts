"use server";
import { redirect } from "next/navigation";
import { asService, asUser } from "@/lib/db";
import { fillSample } from "@/lib/sample";
import { fail, run, str } from "@/lib/flash";
import { randomToken } from "@/lib/auth/password";
import { requireUser, setWorkspace } from "@/lib/auth/session";
import { getLocale, trIn } from "@/lib/t";

const slugFor = (name: string) => `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 28) || "company"}-${randomToken(3).toLowerCase().replace(/[^a-z0-9]/g, "x").slice(0, 4)}`;
/** The starter checklists, inspection and rules belong to the company from here on, so they are written in its owner's language. */
async function translateStarters(userId: string, id: string) {
  const locale = await getLocale();
  if (locale !== "en") await asService(async (db) => {
    for (const table of ["checklist_templates", "inspection_templates", "approval_rules", "staff_lists"] as const) for (const r of await db.q<{ id: string; name: string; items: { text: string }[] | null }>(`select id, name, ${table === "approval_rules" ? "null" : "items"} items from ${table} where company_id = $1`, [id]))
      await db.q(`update ${table} set name = $2${r.items ? ", items = $3" : ""} where id = $1`, [r.id, trIn(locale, r.name), ...(r.items ? [JSON.stringify(r.items.map((i) => ({ ...i, text: trIn(locale, i.text) })))] : [])]);
  }, userId);
}
/** A workspace of made-up data to look around in: one for each person, never invoiced, deleted when they say or when the trial ends. */
export async function openSample() {
  const u = await requireUser();
  return run("/onboarding", "/", "This is your sample workspace. Look around and change anything.", async () => {
    const own = await asUser(u.id, (db) => db.one<{ id: string }>("select c.id from companies c join memberships m on m.company_id = c.id where m.user_id = $1 and m.status = 'active' and c.is_sample_data", [u.id])); if (own) { await setWorkspace(own.id); return; }
    const locale = await getLocale(), name = trIn(locale, "Sample: Riverside Cafés"), id = await asUser(u.id, async (db) => (await db.one<{ id: string }>("select public.create_sample_company($1, $2, 'US', 'USD', 'America/New_York') id", [name, slugFor("sample")]))!.id);
    try { await translateStarters(u.id, id); await asService((db) => fillSample(db, id, u.id, (s, ...a) => trIn(locale, s, ...a)), u.id); }
    catch (e) { await asUser(u.id, (db) => db.q("select public.delete_sample_company($1)", [id])); throw e; }   // never leave a half-filled one behind
    await setWorkspace(id);
  });
}
export async function deleteSample(f: FormData) {
  const u = await requireUser(), id = str(f, "id");
  await asUser(u.id, (db) => db.q("select public.delete_sample_company($1)", [id]));
  redirect("/workspaces");
}

const MODELS = ["company_owned", "franchise", "mixed", "internal", "service_network"];
export async function createCompany(f: FormData) {
  const u = await requireUser();
  const name = str(f, "name"), model = str(f, "model"), industry = str(f, "industry") || "general";
  const country = str(f, "country").toUpperCase() || "US", currency = str(f, "currency").toUpperCase() || "USD", tz = str(f, "timezone") || "UTC";
  return run("/onboarding", "/", "Your workspace is ready. Start with the checklist below.", async () => {
    if (name.length < 2) fail("Enter your company name.");
    if (!MODELS.includes(model)) fail("Choose how your network operates.");
    if (!/^[A-Z]{3}$/.test(currency)) fail("Enter a 3-letter currency code, such as USD.");
    try { new Intl.DateTimeFormat("en", { timeZone: tz }); } catch { fail("That time zone isn't recognised."); }
    const slug = slugFor(name);
    const id = await asUser(u.id, async (db) => (await db.one<{ id: string }>("select public.create_company($1,$2,$3,$4,$5,$6,$7) as id", [name, slug, model, industry, country, currency, tz]))!.id);
    await translateStarters(u.id, id);
    await setWorkspace(id);
  });
}
