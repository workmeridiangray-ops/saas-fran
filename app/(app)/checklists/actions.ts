"use server";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { fail, run, str, uuid } from "@/lib/flash";
import { missingRequired, parseChecklist, type ChecklistItem } from "@/lib/rules/checklist";

async function save(f: FormData, submit: boolean) {
  const ctx = await requireCtx(); const branch = uuid(f, "branch_id"), tpl = uuid(f, "template_id");
  const back = `/checklists/${branch}/${tpl}`;
  return run(back, submit ? "/checklists" : back, submit ? "Checklist submitted for review." : "Progress saved.", async () => {
    await asUser(ctx.user.id, async (db) => {
      const t = await db.one<{ items: ChecklistItem[]; open: boolean }>("select t.items, t.status = 'active' or exists (select 1 from checklist_runs r join branches b on b.id = r.branch_id where r.template_id = t.id and r.branch_id = $2 and r.run_date = (now() at time zone b.timezone)::date) open from checklist_templates t where t.id = $1", [tpl, branch]);
      if (!t) fail("That checklist wasn't found.");
      if (!t!.open) fail("This checklist has been replaced. Open today's list and start the new one.");
      const answers: Record<string, string> = {};
      for (const i of t!.items) { const v = str(f, `a:${i.id}`); if (v) answers[i.id] = v; const n = str(f, `n:${i.id}`); if (n) answers[`${i.id}:note`] = n; }
      if (submit) { const miss = missingRequired(t!.items, answers); if (miss.length) fail(`Complete the required items first: ${miss.map((m) => m.text).join("; ")}.`); }
      const row = await db.one<{ id: string; status: string }>(
        `insert into checklist_runs(company_id, branch_id, template_id, run_date, answers, status)
         select $1, b.id, $3, (now() at time zone b.timezone)::date, $4, 'draft' from branches b where b.id = $2
         on conflict (branch_id, template_id, run_date) do update set answers = excluded.answers
           where checklist_runs.status in ('draft','rejected') returning id, status`, [ctx.companyId, branch, tpl, JSON.stringify(answers)]);
      if (!row) fail("Today's checklist was already submitted and can't be changed.");
      if (submit) await db.q("update checklist_runs set status = 'submitted', submitted_by = $2, submitted_at = now(), review_note = null where id = $1", [row!.id, ctx.user.id]);
    });
  });
}

async function review(f: FormData, approve: boolean) {
  const ctx = await requireCtx(); const id = uuid(f, "id"); const note = str(f, "note");
  return run("/checklists?tab=review", "/checklists?tab=review", approve ? "Checklist approved." : "Sent back for correction.", async () => {
    if (!approve && note.length < 3) fail("Say what needs fixing so they can correct and resubmit.");
    const n = await asUser(ctx.user.id, (db) => db.q("update checklist_runs set status = $2, reviewed_by = $3, review_note = $4 where id = $1 and status = 'submitted' returning id", [id, approve ? "approved" : "rejected", ctx.user.id, note || null]));
    if (n.length === 0) fail("That checklist isn't waiting for review.");
  });
}

// One server action per button (formAction): the button pressed decides what runs.
export async function saveRunDraft(f: FormData) { return save(f, false); }
export async function submitRun(f: FormData) { return save(f, true); }
export async function approveRun(f: FormData) { return review(f, true); }
export async function rejectRun(f: FormData) { return review(f, false); }

/** A changed checklist is a new version: what branches already filled in keeps the questions it was asked. */
export async function publishChecklist(f: FormData) {
  const ctx = await requireCtx(); const old = str(f, "id"), at = `/checklists/forms/${old || "new"}`;
  return run(at, "/checklists?tab=forms", old ? "New version published. Checklists already started today keep the old questions." : "Checklist published.", async () => {
    const name = str(f, "name"), kind = str(f, "kind"), days = [...new Set(f.getAll("days").map(Number))].filter((n) => n >= 1 && n <= 7).sort(), branches = [...new Set(f.getAll("branch_ids").map(String).filter((u) => /^[0-9a-f-]{36}$/i.test(u)))];
    if (name.length < 2 || name.length > 120) fail("Name the checklist (2 to 120 characters).");
    if (!["opening", "closing", "other"].includes(kind)) fail("Choose what kind of checklist it is.");
    if (days.length === 0) fail("Choose at least one day.");
    let items: ChecklistItem[]; try { items = parseChecklist(String(f.get("items") ?? "")); } catch (e) { return fail((e as Error).message); }
    if (items.length === 0) fail("Write at least one question."); if (items.length > 100) fail("Keep a checklist to 100 questions or fewer.");
    await asUser(ctx.user.id, async (db) => {
      let family: string | null = null;
      if (old) { const was = await db.one<{ family: string }>("update checklist_templates set status = 'archived' where id = $1 and company_id = $2 and status = 'active' returning family", [uuid(f, "id"), ctx.companyId]); if (!was) fail("Someone has already changed this checklist. Open it again from the list."); family = was!.family; }
      await db.q("insert into checklist_templates(company_id, name, kind, items, days, branch_ids, family) values ($1,$2,$3,$4,$5,$6,coalesce($7, gen_random_uuid()))", [ctx.companyId, name, kind, JSON.stringify(items), days, branches, family]);
    });
  });
}
export async function retireChecklist(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id");
  return run(`/checklists/forms/${id}`, "/checklists?tab=forms", "Checklist retired. Everything already filled in is kept.", async () => {
    if (!(await asUser(ctx.user.id, (db) => db.q("update checklist_templates set status = 'archived' where id = $1 and status = 'active' returning id", [id]))).length) fail("You can't change that checklist.");
  });
}
