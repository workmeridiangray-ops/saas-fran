"use server";
import { revalidatePath } from "next/cache";
import { asUser, friendly } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { fail, run, str, UserError, uuid } from "@/lib/flash";
import { checkUpload } from "@/lib/files";
import { loadLocale, trMessage } from "@/lib/t";
import { knownFor, pageChoices } from "@/lib/designer";
import { LayoutError, parseBlocks, RECORD_KINDS, unfinished } from "@/lib/rules/layout";
import { slugFromName } from "@/lib/rules/records";
import type { SaveResult } from "@/components/studio/Designer";

async function configure() { const ctx = await requireCtx(); if (!ctx.has("configure", "studio")) fail("You don't have permission to change the configuration."); return ctx; }
/** The editor saves without leaving the page, so a refusal comes back as words instead of a redirect and nothing arranged is lost. */
async function answer<T extends object>(fn: () => Promise<T>): Promise<T | { err: string }> {
  await loadLocale();
  try { return await fn(); } catch (e) { if ((e as { digest?: string }).digest?.startsWith("NEXT_")) throw e; return { err: trMessage(e instanceof UserError || e instanceof LayoutError ? e.message : friendly(e)) }; }
}
const STALE = "Someone else changed this while you had it open. Save again to replace theirs, or reload the page to see it.";

export async function addPage(f: FormData) {
  return run("/studio/pages", "/studio/pages", "Page added. Now design it.", async () => {
    const ctx = await configure(), title = str(f, "title"); if (title.length < 2) fail("Give the page a title.");
    return asUser(ctx.user.id, async (db) => {
      const base = slugFromName(title), taken = new Set((await db.q<{ slug: string }>("select slug from company_pages where company_id = $1", [ctx.companyId])).map((x) => x.slug)); let slug = base.length < 2 ? `${base}-1` : base; for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
      return `/studio/pages/${(await db.one<{ id: string }>("insert into company_pages(company_id, slug, title, created_by, position) values ($1,$2,$3,$4,(select least(999, coalesce(max(position), 0) + 1) from company_pages where company_id = $1)) returning id", [ctx.companyId, slug, title, ctx.user.id]))!.id}`;
    });
  });
}
export async function savePageSettings(f: FormData) {
  const id = uuid(f, "id");
  return run(`/studio/pages/${id}`, `/studio/pages/${id}`, "Page settings saved.", async () => {
    const ctx = await configure(), title = str(f, "title"), roles = f.getAll("role").map(String).filter((r) => /^[0-9a-f-]{36}$/i.test(r)); if (title.length < 2) fail("Give the page a title.");
    if (str(f, "who") === "some" && roles.length === 0) fail("Choose at least one role, or show the page to everyone.");
    await asUser(ctx.user.id, (db) => db.q("update company_pages set title = $3, role_ids = $4, in_menu = $5, position = $6 where id = $1 and company_id = $2", [id, ctx.companyId, title, str(f, "who") === "some" ? roles : [], f.get("in_menu") === "on", Math.min(999, Math.max(0, Math.round(Number(str(f, "position"))) || 0))]));
    revalidatePath("/", "layout");
  });
}
export async function takeDown(f: FormData) {
  const id = uuid(f, "id");
  return run(`/studio/pages/${id}`, `/studio/pages/${id}`, "Page taken down. Your draft is still here.", async () => { const ctx = await configure(); await asUser(ctx.user.id, (db) => db.q("update company_pages set live = null where id = $1 and company_id = $2", [id, ctx.companyId])); });
}
export async function deletePage(f: FormData) {
  const id = uuid(f, "id");
  return run(`/studio/pages/${id}`, "/studio/pages", "Page deleted.", async () => { const ctx = await configure(); await asUser(ctx.user.id, (db) => db.q("delete from company_pages where id = $1 and company_id = $2", [id, ctx.companyId])); });
}

export async function savePageBlocks(id: string, json: string, stamp: string, intent: string): Promise<SaveResult> {
  return answer(async () => {
    const ctx = await configure(), live = intent === "publish"; if (json.length > 250_000) fail("The page is too large.");
    return asUser(ctx.user.id, async (db) => {
      const now = await db.one<{ v: string }>("select md5(draft::text) v from company_pages where id = $1 and company_id = $2 for update", [id, ctx.companyId]); if (!now) fail("That page no longer exists.");
      if (now!.v !== stamp) return { err: trMessage(STALE), stamp: now!.v };
      const blocks = parseBlocks(json, knownFor(await pageChoices(db, ctx, id))), todo = live && unfinished(blocks); if (todo) fail(todo); if (live && blocks.length === 0) fail("Add at least one block before publishing.");
      const r = await db.one<{ v: string }>(`update company_pages set draft = $3::jsonb${live ? ", live = $3::jsonb" : ""} where id = $1 and company_id = $2 returning md5(draft::text) v`, [id, ctx.companyId, JSON.stringify(blocks)]);
      if (live) revalidatePath("/", "layout");                          // the menu and the "Published" label
      return { ok: trMessage(live ? "Published. Everyone it's for can see it now." : "Draft saved."), stamp: r!.v };
    });
  });
}
export async function uploadPicture(id: string, f: FormData): Promise<{ id?: string; name?: string; err?: string }> {
  return answer(async () => {
    const ctx = await configure(), file = f.get("file"); if (!(file instanceof File) || file.size === 0) fail("Choose a file to attach.");
    const bytes = new Uint8Array(await (file as File).arrayBuffer()), c = checkUpload((file as File).name, bytes); if (!c.ok) fail(c.error); const ok = c as Extract<typeof c, { ok: true }>;
    const r = await asUser(ctx.user.id, (db) => db.one<{ id: string }>("insert into attachments(company_id, subject_table, subject_id, filename, content_type, size_bytes, data, uploaded_by) values ($1,'company_pages',$2,$3,$4,$5,$6,$7) returning id", [ctx.companyId, id, ok.safeName, ok.type, bytes.length, Buffer.from(bytes), ctx.user.id]));
    return { id: r!.id, name: ok.safeName };
  });
}

export async function saveRecordLayout(id: string, json: string, stamp: string): Promise<SaveResult> {
  return answer(async () => {
    const ctx = await configure(); if (json.length > 250_000) fail("The page is too large.");
    return asUser(ctx.user.id, async (db) => {
      const now = await db.one<{ v: string }>("select md5(coalesce(layout::text, '')) v from record_types where id = $1 and company_id = $2 for update", [id, ctx.companyId]); if (!now) fail("That record type no longer exists.");
      if (now!.v !== stamp) return { err: trMessage(STALE), stamp: now!.v };
      const fields = (await db.q<{ key: string }>("select key from custom_fields where record_type_id = $1 and not archived", [id])).map((x) => x.key), blocks = parseBlocks(json, { kinds: [...RECORD_KINDS, "field"], fields }), todo = unfinished(blocks); if (todo) fail(todo);
      const r = await db.one<{ v: string }>("update record_types set layout = $3::jsonb where id = $1 and company_id = $2 returning md5(layout::text) v", [id, ctx.companyId, JSON.stringify(blocks)]);
      return { ok: trMessage("Layout saved. Everyone sees it from now on."), stamp: r!.v };
    });
  });
}
export async function standardAgain(f: FormData) {
  const id = uuid(f, "id");
  return run(`/studio/types/${id}/layout-editor`, `/studio/types/${id}`, "Back to the standard layout.", async () => { const ctx = await configure(); await asUser(ctx.user.id, (db) => db.q("update record_types set layout = null where id = $1 and company_id = $2", [id, ctx.companyId])); });
}
