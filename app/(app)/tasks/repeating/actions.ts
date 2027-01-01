"use server";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { fail, run, str, uuid } from "@/lib/flash";

const PAGE = "/tasks/repeating", opt = (f: FormData, k: string) => str(f, k) || null;

export async function addSchedule(f: FormData) {
  const ctx = await requireCtx();
  return run(PAGE, PAGE, "Repeating task saved. Each task appears on its day.", async () => {
    const title = str(f, "title"), every = str(f, "every"), start = str(f, "start_on"), time = str(f, "due_time") || "17:00"; if (title.length < 2) fail("Give the task a title."); if (title.length > 200) fail("Keep the title under 200 characters.");
    if (!["day", "weekday", "week", "month"].includes(every)) fail("Choose how often it repeats.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) fail("Choose the first day."); if (!/^\d{2}:\d{2}$/.test(time)) fail("Choose the time it's due.");
    const priority = ["low", "normal", "high", "urgent"].includes(str(f, "priority")) ? str(f, "priority") : "normal";
    await asUser(ctx.user.id, async (db) => {
      const branch = opt(f, "branch_id");
      if ((await db.one<{ past: boolean }>("select $2::date < (now() at time zone coalesce((select timezone from branches where id = $1), $3))::date past", [branch, start, ctx.company.timezone]))!.past) fail("The first day can't be in the past.");
      await db.q(`insert into task_schedules(company_id, branch_id, title, description, assignee_id, created_by, priority, requires_evidence, every, due_time, start_on, next_on, department_id)
        values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::date, app.next_repeat($9, $11::date, $11::date - 1), $12)`, [ctx.companyId, branch, title, str(f, "description"), opt(f, "assignee_id"), ctx.user.id, priority, f.get("requires_evidence") === "on", every, time, start, opt(f, "department_id")]);
    });
  });
}
export async function toggleSchedule(f: FormData) {
  const ctx = await requireCtx(), id = uuid(f, "id"), on = str(f, "to") === "on";
  return run(PAGE, PAGE, on ? "Started again. Days missed while it was paused are skipped." : "Paused. Tasks already created stay as they are.", async () => {
    const r = await asUser(ctx.user.id, (db) => db.q(`update task_schedules s set active = $2, next_on = case when $2 then greatest(s.next_on, app.next_repeat(s.every, s.start_on, (now() at time zone coalesce((select timezone from branches where id = s.branch_id), $3))::date - 1)) else s.next_on end where id = $1 returning id`, [id, on, ctx.company.timezone]));
    if (r.length === 0) fail("You can't change that repeating task.");
  });
}
