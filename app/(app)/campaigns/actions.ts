"use server";
import { notChangedSince } from "@/lib/stale";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { fail, run, str, uuid } from "@/lib/flash";
import { parseMinor } from "@/lib/rules/money";
import { parseSteps } from "@/lib/rules/campaigns";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const money = (f: FormData, k: string, label: string) => { const v = str(f, k); if (v === "") return null; const m = parseMinor(v); if (!m.ok) fail(`${label}: ${m.error}`); const n = m.ok ? m.value : 0; if (n < 0) fail(`${label} can't be negative.`); return n; };
const ids = (f: FormData, k: string) => f.getAll(k).map(String).filter((x) => /^[0-9a-f-]{36}$/i.test(x));

export async function saveCampaign(f: FormData) {
  const ctx = await requireCtx(); const id = str(f, "id") || null, back = id ? `/campaigns/${id}/edit` : "/campaigns/new";
  return run(back, "/campaigns", "Campaign saved.", async () => {
    const name = str(f, "name"), from = str(f, "starts_on"), to = str(f, "ends_on"), steps = parseSteps(String(f.get("steps") ?? "")), branches = ids(f, "branch_id");
    if (name.length < 3) fail("Name the campaign."); if (!DATE.test(from) || !DATE.test(to)) fail("Set the start and end dates."); if (to < from) fail("The end is before the start."); if (steps.error) fail(steps.error); if (branches.length === 0) fail("Choose at least one branch.");
    const v = [name, str(f, "brief").slice(0, 8000), from, to, money(f, "budget", "Budget"), JSON.stringify(steps.steps), str(f, "brand_id") || null];
    const out = await asUser(ctx.user.id, async (db) => {
      if (id) await notChangedSince(db, "campaigns", id, ctx.companyId, f);
      const cid = id ?? (await db.one<{ id: string }>("insert into campaigns(name, brief, starts_on, ends_on, budget_minor, steps, brand_id, company_id, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id", [...v, ctx.companyId, ctx.user.id]))!.id;
      if (id && (await db.q("update campaigns set name=$1, brief=$2, starts_on=$3, ends_on=$4, budget_minor=$5, steps=$6, brand_id=$7 where id=$8 returning id", [...v, id])).length === 0) fail("You can't change that campaign.");
      await db.q("delete from campaign_branches where campaign_id = $1 and branch_id <> all($2::uuid[])", [cid, branches]);
      await db.q("insert into campaign_branches(company_id, campaign_id, branch_id) select $1, $2, b from unnest($3::uuid[]) b on conflict do nothing", [ctx.companyId, cid, branches]);
      return cid;
    });
    return `/campaigns/${out}`;
  });
}
const move = (f: FormData, to: string, msg: string, needNote = false) => { const id = uuid(f, "id"); return run(`/campaigns/${id}`, `/campaigns/${id}`, msg, async () => {
  const ctx = await requireCtx(); const note = str(f, "note"); if (needNote && note.length < 3) fail("Say what needs to change.");
  const n = await asUser(ctx.user.id, (db) => db.q("update campaigns set status = $2, review_note = $3 where id = $1 returning id", [id, to, note || null])); if (n.length === 0) fail("You can't change that campaign."); }); };
export async function sendForReview(f: FormData) { return move(f, "in_review", "Sent for approval."); }
export async function sendBack(f: FormData) { return move(f, "draft", "Sent back with your note.", true); }
export async function approveCampaign(f: FormData) { return move(f, "approved", "Approved. The branches have been told."); }
export async function closeCampaign(f: FormData) { return move(f, "closed", "Campaign closed."); }

const part = (f: FormData, msg: string, sql: string, args: () => unknown[]) => { const cb = uuid(f, "cb"), c = uuid(f, "campaign_id"), url = `/campaigns/${c}/branch/${cb}`; return run(url, url, msg, async () => { const ctx = await requireCtx(); const a = args(); await asUser(ctx.user.id, (db) => db.q(sql, [cb, ...a])); }); };
export async function joinCampaign(f: FormData) { return part(f, str(f, "change") ? "You're in. Your change is waiting for a decision." : "You're in.", "select public.campaign_respond($1, true, $2)", () => [str(f, "change")]); }
export async function declineCampaign(f: FormData) { return part(f, "Declined. The central team has been told.", "select public.campaign_respond($1, false, '')", () => []); }
export async function approveChange(f: FormData) { return part(f, "Change approved.", "select public.campaign_decide_change($1, true, $2)", () => [str(f, "note")]); }
export async function refuseChange(f: FormData) { return part(f, "Change refused.", "select public.campaign_decide_change($1, false, $2)", () => [str(f, "note")]); }
export async function finishStep(f: FormData) { return part(f, "Step done.", "select public.campaign_step($1, $2, $3)", () => [str(f, "step"), str(f, "note")]); }
export async function sendResults(f: FormData) {
  return part(f, "Results sent.", "select public.campaign_results($1, $2, $3, $4, $5)", () => { const leads = Number(str(f, "leads") || "NaN"); if (!Number.isInteger(leads) || leads < 0) fail("Enter how many enquiries you had (0 if none)."); return [leads, money(f, "sales", "Sales") ?? 0, money(f, "spend", "Spend") ?? 0, str(f, "note")]; });
}
export async function addEnquiry(f: FormData) {
  const id = uuid(f, "campaign_id");
  return run(`/campaigns/${id}`, `/campaigns/${id}`, "Enquiry added.", async () => { const ctx = await requireCtx(); if (str(f, "name").length < 2 || str(f, "contact").length < 3) fail("Enter a name and how to reach them.");
    await asUser(ctx.user.id, (db) => db.q("insert into campaign_enquiries(company_id, campaign_id, branch_id, name, contact, note, created_by) values ($1,$2,$3,$4,$5,$6,$7)", [ctx.companyId, id, str(f, "branch_id") || null, str(f, "name").slice(0, 120), str(f, "contact").slice(0, 200), str(f, "note").slice(0, 2000), ctx.user.id])); });
}
export async function updateEnquiry(f: FormData) {
  const id = uuid(f, "campaign_id");
  return run(`/campaigns/${id}`, `/campaigns/${id}`, "Enquiry updated.", async () => { const ctx = await requireCtx(); const st = str(f, "status"); if (!["new", "contacted", "won", "lost"].includes(st)) fail("Choose a status.");
    if ((await asUser(ctx.user.id, (db) => db.q("update campaign_enquiries set status = $2, branch_id = $3 where id = $1 returning id", [uuid(f, "id"), st, str(f, "branch_id") || null]))).length === 0) fail("You can't change that enquiry."); });
}
