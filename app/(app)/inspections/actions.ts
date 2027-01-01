"use server";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { todayIn } from "@/lib/format";
import { fail, run, str, uuid } from "@/lib/flash";
import { parseItems, type TemplateItem } from "@/lib/rules/inspection";
import { completeAs } from "@/lib/inspections-complete";

export async function disputeInspection(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id");
  return run(`/inspections/${id}`, `/inspections/${id}`, "Sent for review. You'll be told what is decided.", async () => { await asUser(ctx.user.id, (db) => db.q("select public.dispute_inspection($1, $2)", [id, str(f, "reason")])); });
}
async function decide(f: FormData, aside: boolean) {
  const ctx = await requireCtx(); const id = uuid(f, "id");
  return run(`/inspections/${id}`, `/inspections/${id}`, aside ? "Result set aside. A new inspection is booked for a week from now." : "Result kept. Both people have been told why.", async () => { await asUser(ctx.user.id, (db) => db.q("select public.decide_dispute($1, $2, $3)", [uuid(f, "dispute"), aside, str(f, "note")])); });
}
export async function keepResult(f: FormData) { return decide(f, false); }
export async function setResultAside(f: FormData) { return decide(f, true); }
/** A changed form is a new version: inspections already planned or done keep the questions they were given. */
export async function publishForm(f: FormData) {
  const ctx = await requireCtx(); const old = str(f, "id"), at = `/inspections/forms/${old || "new"}`;
  return run(at, "/inspections?tab=templates", old ? "New version published. Inspections already planned keep the old questions." : "Inspection template saved.", async () => {
    const name = str(f, "name"); if (name.length < 2 || name.length > 120) fail("Name the template.");
    let items: TemplateItem[]; try { items = parseItems(String(f.get("items") ?? "")); } catch (e) { return fail((e as Error).message); }
    if (items.length === 0) fail("Add at least one item."); if (items.length > 200) fail("Keep an inspection to 200 questions or fewer.");
    await asUser(ctx.user.id, async (db) => {
      let family: string | null = null;
      if (old) { const was = await db.one<{ family: string }>("update inspection_templates set status = 'archived' where id = $1 and company_id = $2 and status = 'active' returning family", [uuid(f, "id"), ctx.companyId]); if (!was) fail("Someone has already changed this form. Open it again from the list."); family = was!.family; }
      await db.q("insert into inspection_templates(company_id, name, items, family) values ($1,$2,$3,coalesce($4, gen_random_uuid()))", [ctx.companyId, name, JSON.stringify(items), family]);
    });
  });
}
export async function retireForm(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id");
  return run(`/inspections/forms/${id}`, "/inspections?tab=templates", "Form retired. Past inspections are kept.", async () => {
    await asUser(ctx.user.id, async (db) => {
      const n = (await db.one<{ n: number }>("select count(*)::int n from inspection_schedules s join inspection_templates t on t.id = s.template_id where s.active and t.family = (select family from inspection_templates where id = $1)", [id]))!.n;
      if (n > 0) fail("A repeating inspection still uses this form. Pause it first.");
      if (!(await db.q("update inspection_templates set status = 'archived' where id = $1 and status = 'active' returning id", [id])).length) fail("You can't change that form.");
    });
  });
}

const EVERY = ["week", "month", "quarter", "half", "year"], R = "/inspections?tab=repeating";
export async function repeatInspection(f: FormData) {
  const ctx = await requireCtx();
  return run(R, R, "Saved. Each visit is planned ahead of its day.", async () => {
    const branches = [...new Set(f.getAll("branch_ids").map(String).filter((u) => /^[0-9a-f-]{36}$/i.test(u)))], tpl = uuid(f, "template_id"), who = uuid(f, "inspector_id"), every = str(f, "every"), from = str(f, "start_on"), notice = Number(str(f, "notice_days"));
    if (branches.length === 0) fail("Tick at least one branch."); if (!EVERY.includes(every)) fail("Choose how often it repeats.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || from < todayIn(ctx.company.timezone)) fail("The first visit must be today or later."); if (!Number.isInteger(notice) || notice < 0 || notice > 60) fail("Plan it between 0 and 60 days ahead.");
    await asUser(ctx.user.id, async (db) => { for (const b of branches) await db.q("insert into inspection_schedules(company_id, branch_id, template_id, inspector_id, every, start_on, next_on, notice_days, created_by) values ($1,$2,$3,$4,$5,$6,$6,$7,$8)", [ctx.companyId, b, tpl, who, every, from, notice, ctx.user.id]); });
  });
}
export async function pauseRepeat(f: FormData) { return setRepeat(f, false); }
export async function resumeRepeat(f: FormData) { return setRepeat(f, true); }
async function setRepeat(f: FormData, on: boolean) {
  const ctx = await requireCtx(); const id = uuid(f, "id");
  return run(R, R, on ? "Started again. It picks up at the next visit due." : "Paused. No more visits are planned until you start it again.", async () => {
    // Starting again skips the visits that fell in the pause.
    const n = await asUser(ctx.user.id, (db) => db.q("update inspection_schedules set active = $2, next_on = case when $2 and next_on < app.today(company_id) then app.next_visit(every, start_on, app.today(company_id) - 1) else next_on end where id = $1 returning id", [id, on]));
    if (!n.length) fail("You can't change that.");
  });
}

export async function scheduleInspection(f: FormData) {
  const ctx = await requireCtx(); const branch = uuid(f, "branch_id"), tpl = uuid(f, "template_id"), inspector = uuid(f, "inspector_id"); const date = str(f, "date");
  return run("/inspections/new", "/inspections", "Inspection scheduled.", async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail("Choose the inspection date.");
    await asUser(ctx.user.id, async (db) => {
      await db.q("insert into inspections(company_id, branch_id, template_id, inspector_id, scheduled_for) values ($1,$2,$3,$4,$5)", [ctx.companyId, branch, tpl, inspector, date]);
      if (inspector !== ctx.user.id) await db.q("insert into notifications(company_id, user_id, title, body, href) values ($1,$2,$3,$4,$5)", [ctx.companyId, inspector, "Inspection assigned", `Scheduled for ${date}`, "/inspections"]);
    });
  });
}

/** Goes back to check the same things, with the questions the first inspection asked, so the scores compare. */
export async function followUp(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id"), inspector = uuid(f, "inspector_id"), date = str(f, "date"), at = `/inspections/${id}`;
  return run(at, at, "Follow-up planned. The inspector has been told.", async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail("Choose the inspection date."); if (date < todayIn(ctx.company.timezone)) fail("The date can't be in the past.");
    await asUser(ctx.user.id, async (db) => {
      if (await db.one("select 1 from inspections where follows = $1 and status = 'scheduled'", [id])) fail("A follow-up is already planned.");
      const n = await db.one<{ id: string }>("insert into inspections(company_id, branch_id, template_id, inspector_id, scheduled_for, follows) select company_id, branch_id, template_id, $2, $3, id from inspections where id = $1 returning id", [id, inspector, date]); if (!n) fail("You can't plan that inspection.");
      if (inspector !== ctx.user.id) await db.q("insert into notifications(company_id, user_id, title, body, href) values ($1,$2,$3,$4,$5)", [ctx.companyId, inspector, "Inspection assigned", `Scheduled for ${date}`, `/inspections/${n!.id}`]);
    });
  });
}
export async function completeInspection(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id");
  return run(`/inspections/${id}`, `/inspections/${id}`, "Inspection completed. Findings were raised for each failed item.", async () => {
    await asUser(ctx.user.id, (db) => completeAs(db, { userId: ctx.user.id, companyId: ctx.companyId, mayApprove: ctx.has("approve", "inspections") }, id, {
      answers: Object.fromEntries([...f.entries()].filter(([k]) => k.startsWith("a:")).map(([k, v]) => [k.slice(2), v])), comments: Object.fromEntries([...f.entries()].filter(([k]) => k.startsWith("c:")).map(([k, v]) => [k.slice(2), v])) }));
  });
}

export async function assignAction(f: FormData) {
  const ctx = await requireCtx(); const finding = uuid(f, "finding_id"), assignee = uuid(f, "assignee_id"); const due = str(f, "due"), desc = str(f, "description");
  return run(`/inspections/findings/${finding}`, `/inspections/findings/${finding}`, "Corrective action assigned.", async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) fail("Set a due date."); if (desc.length < 3) fail("Describe what must be fixed.");
    await asUser(ctx.user.id, async (db) => {
      const fd = await db.one<{ branch_id: string; text: string }>("select branch_id, text from findings where id = $1", [finding]);
      if (!fd) fail("That finding wasn't found.");
      await db.q("insert into corrective_actions(company_id, finding_id, branch_id, assignee_id, due_at, description) values ($1,$2,$3,$4,$5,$6)", [ctx.companyId, finding, fd!.branch_id, assignee, due, desc]);
      await db.q("insert into notifications(company_id, user_id, title, body, href) values ($1,$2,$3,$4,$5)", [ctx.companyId, assignee, `Corrective action: ${fd!.text}`, `Due ${due}`, `/inspections/findings/${finding}`]);
    });
  });
}

export async function completeAction(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id"), finding = uuid(f, "finding_id"); const proof = str(f, "proof");
  return run(`/inspections/findings/${finding}`, `/inspections/findings/${finding}`, "Marked fixed. It now waits for independent verification.", async () => {
    if (proof.length < 3) fail("Describe what you did and where the proof is. Attach photos to the action below if you can.");
    const n = await asUser(ctx.user.id, (db) => db.q("update corrective_actions set status = 'done', proof_note = $2 where id = $1 and status = 'open' and assignee_id = $3 returning id", [id, proof, ctx.user.id]));
    if (n.length === 0) fail("Only the person it's assigned to can mark it fixed.");
  });
}

async function verify(f: FormData, accept: boolean) {
  const ctx = await requireCtx(); const id = uuid(f, "id"), finding = uuid(f, "finding_id"); const note = str(f, "note");
  return run(`/inspections/findings/${finding}`, `/inspections/findings/${finding}`, accept ? "Verified. The finding is closed." : "Sent back. The finding is reopened.", async () => {
    if (!ctx.has("approve", "inspections")) fail("You don't have permission to verify corrections.");
    if (!accept && note.length < 3) fail("Say what is still wrong so it can be fixed.");
    await asUser(ctx.user.id, async (db) => {
      const a = await db.one<{ assignee_id: string; status: string }>("select assignee_id, status from corrective_actions where id = $1", [id]);
      if (!a) fail("That action wasn't found."); if (a!.status !== "done") fail("It isn't waiting for verification.");
      if (a!.assignee_id === ctx.user.id) fail("Someone other than the person who did the work must verify it.");
      if (accept) await db.q("update corrective_actions set status = 'verified', verify_note = $2 where id = $1", [id, note || null]);
      else await db.q("update corrective_actions set status = 'open', verify_note = $2 where id = $1", [id, note]);
    });
  });
}

export async function verifyAccept(f: FormData) { return verify(f, true); }
export async function verifyReject(f: FormData) { return verify(f, false); }
