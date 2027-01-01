"use server";
import { asService } from "@/lib/db";
import { fail, run, str } from "@/lib/flash";
import { platformAudit, requireStaff } from "@/lib/platform";
import { SITE_PAGES } from "@/lib/site-pages";

const P = "/platform/pages", keyOf = (f: FormData) => { const k = str(f, "key"); return Object.hasOwn(SITE_PAGES, k) ? k : fail("Choose a page."); };
/** Always a new version: what people read, and agreed to, on an earlier day stays as it was. */
export async function publishPage(f: FormData) {
  const staff = await requireStaff(["super_admin"]); const back = `${P}?edit=${encodeURIComponent(str(f, "key"))}`;
  return run(back, back, "Published.", async () => {
    const key = keyOf(f), [t, b, te, be] = ["title", "body", "title_es", "body_es"].map((k) => String(f.get(k) ?? "").trim()) as [string, string, string, string];
    if (t.length < 3 || b.length < 20) fail("Write a title and the text."); if (!te !== !be) fail("Fill in both Spanish fields, or neither."); if (b.length > 100_000 || be.length > 100_000) fail("That's too long. Keep each page under 100,000 characters.");
    await asService(async (db) => { await db.q("select pg_advisory_xact_lock(hashtextextended('site_pages' || $1, 0))", [key]); const r = await db.one<{ id: string }>("insert into site_pages(key, version, title, body, title_es, body_es, created_by) select $1, coalesce(max(version), 0) + 1, $2, $3, $4, $5, $6 from site_pages where key = $1 returning id", [key, t.slice(0, 200), b, te.slice(0, 200) || null, be || null, staff.user.id]); await platformAudit(db, staff.user.id, null, "site_pages", `publish:${key}`, r!.id); }, staff.user.id);
  });
}
async function show(f: FormData, hidden: boolean) {
  const staff = await requireStaff(["super_admin"]);
  return run(P, P, hidden ? "Taken down. Nothing was deleted." : "Shown again.", async () => { const key = keyOf(f);
    await asService(async (db) => { const r = await db.one<{ id: string }>("update site_pages set hidden = $2 where id = (select id from site_pages where key = $1 order by version desc limit 1) returning id", [key, hidden]); if (!r) fail("Choose a page."); await platformAudit(db, staff.user.id, null, "site_pages", `${hidden ? "hide" : "show"}:${key}`, r!.id); }, staff.user.id); });
}
export async function hidePage(f: FormData) { return show(f, true); }
export async function showPage(f: FormData) { return show(f, false); }
