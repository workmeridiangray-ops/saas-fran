"use server";
import { notChangedSince } from "@/lib/stale";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { fail, run, str, uuid } from "@/lib/flash";
import { loadFields } from "@/lib/studio";
import { parseCustom } from "@/lib/rules/studio";
import { canMove, type Flow } from "@/lib/rules/records";

const slugOf = (f: FormData) => { const s = str(f, "type"); if (!/^[a-z][a-z0-9-]{1,30}$/.test(s)) fail("Unknown record type."); return s; };
const opt = (f: FormData, k: string) => { const v = str(f, k); return v === "" ? null : v; };

export async function createRecord(f: FormData) {
  const ctx = await requireCtx(); const slug = slugOf(f);
  return run(`/records/${slug}/new`, `/records/${slug}`, "Saved.", async () => {
    const title = str(f, "title"); if (title.length < 2) fail("Give it a title.");
    const id = await asUser(ctx.user.id, async (db) => {
      const t = await db.one<{ id: string; singular: string; archived: boolean }>("select id, singular, archived from record_types where company_id = $1 and slug = $2", [ctx.companyId, slug]); if (!t) fail("Unknown record type.");
      if (t!.archived) fail("This record type is archived, so nothing new can be added.");
      const cf = parseCustom(await loadFields(db, ctx.companyId, "records", t!.id), (n) => f.get(n) as string | null); if (cf.error) fail(cf.error);
      const number = (await db.one<{ n: string }>("select app.next_number($1, $2, $3) n", [ctx.companyId, `record:${slug}`, slug.replace(/[^a-z]/g, "").slice(0, 3).toUpperCase() || "REC"]))!.n;
      return (await db.one<{ id: string }>("insert into records(company_id, record_type_id, number, title, status, branch_id, custom, created_by) values ($1,$2,$3,$4,'-',$5,$6,$7) returning id", [ctx.companyId, t!.id, number, title, opt(f, "branch_id"), JSON.stringify(cf.values), ctx.user.id]))!.id;
    });
    return `/records/${slug}/${id}`;
  });
}

export async function updateRecord(f: FormData) {
  const ctx = await requireCtx(); const slug = slugOf(f); const id = uuid(f, "id");
  return run(`/records/${slug}/${id}`, `/records/${slug}/${id}`, "Saved.", async () => {
    const title = str(f, "title"); if (title.length < 2) fail("Give it a title.");
    await asUser(ctx.user.id, async (db) => {
      const r = await db.one<{ record_type_id: string }>("select record_type_id from records where id = $1", [id]); if (!r) fail("You can't change that record.");
      const cf = parseCustom(await loadFields(db, ctx.companyId, "records", r!.record_type_id), (n) => f.get(n) as string | null); if (cf.error) fail(cf.error);
      await notChangedSince(db, "records", id, ctx.companyId, f);
      const n = await db.q("update records set title = $2, custom = $3 where id = $1 returning id", [id, title, JSON.stringify(cf.values)]); if (n.length === 0) fail("You can't change that record.");
    });
  });
}

export async function moveRecord(f: FormData) {
  const ctx = await requireCtx(); const slug = slugOf(f); const id = uuid(f, "id"); const to = str(f, "to");
  return run(`/records/${slug}/${id}`, `/records/${slug}/${id}`, `Moved to ${to}.`, async () => {
    await asUser(ctx.user.id, async (db) => {
      const r = await db.one<{ status: string; statuses: string[]; flow: Flow }>("select r.status, t.statuses, t.flow from records r join record_types t on t.id = r.record_type_id and t.company_id = r.company_id where r.id = $1 for update of r", [id]); if (!r) fail("You can't change that record.");
      if (!canMove(r!.flow, r!.statuses, r!.status, to)) fail(`From ${r!.status} it can't go to ${to}.`);
      const n = await db.q("update records set status = $2 where id = $1 returning id", [id, to]); if (n.length === 0) fail("You can't change that record.");
    });
  });
}

/** Sends the record to the first approver. The database works out the steps and the amount, and moves it after the last yes. */
export async function askToMove(f: FormData) {
  const ctx = await requireCtx(); const slug = slugOf(f); const id = uuid(f, "id"); const to = str(f, "to");
  return run(`/records/${slug}/${id}`, `/records/${slug}/${id}`, "Sent for approval.", async () => {
    await asUser(ctx.user.id, (db) => db.q("insert into approval_requests(company_id, kind, subject_id, title, requester_id, steps, to_status) values ($1,'record',$2,'',$3,'[]',$4)", [ctx.companyId, id, ctx.user.id, to]));
  });
}
