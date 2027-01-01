"use server";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { fail, run, str, uuid } from "@/lib/flash";
import { zonedToIso } from "@/lib/format";
import { loadFields } from "@/lib/studio";
import { parseCustom } from "@/lib/rules/studio";

const opt = (f: FormData, k: string) => { const v = str(f, k); return v === "" ? null : v; };

export async function createTask(f: FormData) {
  const ctx = await requireCtx();
  return run("/tasks/new", "/tasks", "Task created.", async () => {
    const title = str(f, "title"); if (title.length < 2) fail("Give the task a title.");
    const branch = opt(f, "branch_id"), assignee = opt(f, "assignee_id"), due = opt(f, "due");
    const priority = ["low", "normal", "high", "urgent"].includes(str(f, "priority")) ? str(f, "priority") : "normal";
    await asUser(ctx.user.id, async (db) => {
      // Deadlines are entered in the branch's time zone.
      const tz = branch ? (await db.one<{ timezone: string }>("select timezone from branches where id = $1", [branch]))?.timezone ?? ctx.company.timezone : ctx.company.timezone;
      const cf = parseCustom(await loadFields(db, ctx.companyId, "tasks"), (n) => f.get(n) as string | null); if (cf.error) fail(cf.error);
      const id = (await db.one<{ id: string }>("insert into tasks(company_id, branch_id, title, description, assignee_id, created_by, priority, due_at, requires_evidence, custom) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id",
        [ctx.companyId, branch, title, str(f, "description"), assignee, ctx.user.id, priority, due ? zonedToIso(due, tz) : null, f.get("requires_evidence") === "on", JSON.stringify(cf.values)]))!.id;
      if (assignee && assignee !== ctx.user.id) await db.q("insert into notifications(company_id, user_id, title, body, href) values ($1,$2,$3,$4,$5)", [ctx.companyId, assignee, `New task: ${title}`, due ? `Due ${due.replace("T", " ")} (${tz})` : "", `/tasks/${id}`]);
    });
  });
}

export async function setTaskStatus(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id"); const to = str(f, "to");
  const back = str(f, "back") === "board" ? "/tasks?view=board" : `/tasks/${id}`;
  return run(back, back, to === "done" ? "Task completed." : "Task updated.", async () => {
    if (!["open", "in_progress", "blocked", "done", "cancelled"].includes(to)) fail("Unknown status.");
    const note = str(f, "evidence_note");
    if (back !== `/tasks/${id}` && to === "done" && (await asUser(ctx.user.id, (db) => db.one<{ r: boolean }>("select requires_evidence and length(coalesce(evidence_note, '')) < 3 r from tasks where id = $1", [id])))?.r) fail("This task needs proof of completion. Open it to add the proof.");
    const n = await asUser(ctx.user.id, (db) => db.q("update tasks set status = $2, evidence_note = coalesce(nullif($3,''), evidence_note) where id = $1 returning id", [id, to, note]));
    if (n.length === 0) fail("You can't update that task.");
  });
}

export async function addTaskComment(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id");
  return run(`/tasks/${id}`, `/tasks/${id}`, "Comment added.", async () => {
    const body = str(f, "body"); if (!body) fail("Write a comment first.");
    await asUser(ctx.user.id, (db) => db.q("insert into task_comments(company_id, task_id, author_id, body) values ($1,$2,$3,$4)", [ctx.companyId, id, ctx.user.id, body]));
  });
}

export async function addTaskNeed(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id");
  return run(`/tasks/${id}`, `/tasks/${id}`, "Saved. This task can't be marked done until that one is.", async () => {
    const needs = uuid(f, "needs_id"); if (needs === id) fail("A task can't wait for itself.");
    await asUser(ctx.user.id, (db) => db.q("insert into task_needs(company_id, task_id, needs_id) values ($1,$2,$3) on conflict do nothing", [ctx.companyId, id, needs]));
  });
}
export async function removeTaskNeed(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id");
  return run(`/tasks/${id}`, `/tasks/${id}`, "Removed. It no longer waits for that task.", async () => {
    if ((await asUser(ctx.user.id, (db) => db.q("delete from task_needs where task_id = $1 and needs_id = $2 returning task_id", [id, uuid(f, "needs_id")]))).length === 0) fail("You can't update that task.");
  });
}
