"use server";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { fail, run, str, uuid } from "@/lib/flash";
import { zonedToIso } from "@/lib/format";
import { attemptsLeft, expiryFrom, gradeQuiz, type Question } from "@/lib/rules/training";

/** Quiz format, one question per block, blank line between:  Question? / * correct option / other option */
function parseQuiz(text: string): Question[] {
  return text.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean).map((block, i) => {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean); const q = lines.shift()!; const options = lines.map((l) => l.replace(/^\*\s*/, ""));
    const answer = lines.findIndex((l) => l.startsWith("*"));
    if (options.length < 2 || answer < 0) throw new Error(`Question ${i + 1}: give at least two options and mark the right one with *.`);
    return { q, options, answer };
  });
}
export async function createCourse(f: FormData) {
  const ctx = await requireCtx();
  return run("/training/new", "/training", "Course created.", async () => {
    const title = str(f, "title"); if (title.length < 3) fail("Give the course a title.");
    let questions: Question[]; try { questions = parseQuiz(String(f.get("quiz") ?? "")); } catch (e) { return fail((e as Error).message); }
    const pass = Number(str(f, "pass_mark") || "80"), attempts = Number(str(f, "max_attempts") || "3"), validity = str(f, "validity_days");
    if (!(pass >= 1 && pass <= 100)) fail("The pass mark must be between 1 and 100."); if (!(attempts >= 1)) fail("Allow at least one attempt.");
    await asUser(ctx.user.id, (db) => db.q("insert into courses(company_id, title, description, lesson, pass_mark, max_attempts, validity_days, questions, practical) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
      [ctx.companyId, title, str(f, "description"), String(f.get("lesson") ?? ""), pass, attempts, validity ? Number(validity) : null, JSON.stringify(questions), str(f, "practical")]));
  });
}
export async function assignCourse(f: FormData) {
  const ctx = await requireCtx(); const course = uuid(f, "course_id"); const users = f.getAll("user_ids").map(String).filter((u) => /^[0-9a-f-]{36}$/i.test(u));
  return run(`/training/${course}`, `/training/${course}`, `Assigned to ${users.length} ${users.length === 1 ? "person" : "people"}.`, async () => {
    if (users.length === 0) fail("Choose at least one person."); const due = str(f, "due_on"); if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) fail("That date isn't valid.");
    await asUser(ctx.user.id, async (db) => {
      for (const u of users) {
        // Retraining: an expired or failed enrolment is reset to assigned; a current pass is left alone.
        await db.q(`insert into enrolments(company_id, course_id, user_id, due_on) values ($1,$2,$3,$4)
                    on conflict (course_id, user_id) do update set status = 'assigned', attempts = 0, score = null, due_on = coalesce(excluded.due_on, enrolments.due_on), reminded_at = null where enrolments.status <> 'passed' or enrolments.expires_at < now()`, [ctx.companyId, course, u, due || null]);
        await db.q("insert into notifications(company_id, user_id, title, body, href) values ($1,$2,'Training assigned','', $3)", [ctx.companyId, u, `/training/${course}`]);
      }
    });
  });
}
export async function takeQuiz(f: FormData) {
  const ctx = await requireCtx(); const course = uuid(f, "course_id");
  return run(`/training/${course}`, `/training/${course}`, "Quiz submitted.", async () => {
    await asUser(ctx.user.id, async (db) => {
      const c = await db.one<{ questions: Question[]; pass_mark: number; max_attempts: number; validity_days: number | null }>("select questions, pass_mark, max_attempts, validity_days from courses where id = $1", [course]);
      const e = await db.one<{ id: string; status: string; attempts: number }>("select id, status, attempts from enrolments where course_id = $1 and user_id = $2 for update", [course, ctx.user.id]);
      if (!c || !e) fail("This course isn't assigned to you.");
      if (e!.status === "practical") fail("You've passed the quiz. A trainer still has to see you do it.");
      if (e!.status === "passed") fail("You've already passed this course.");
      if (attemptsLeft(c!.max_attempts, e!.attempts) === 0) fail("You've used all your attempts. Ask your manager to reassign the course.");
      const given = c!.questions.map((_, i) => { const v = str(f, `q${i}`); return v === "" ? undefined : Number(v); });
      if (given.some((g) => g === undefined)) fail("Answer every question.");
      const r = gradeQuiz(c!.questions, given, c!.pass_mark); const now = new Date();
      await db.q("update enrolments set attempts = attempts + 1, score = $2, status = $3, completed_at = $4, expires_at = $5 where id = $1",
        [e!.id, r.score, r.passed ? "passed" : "failed", r.passed ? now : null, r.passed ? expiryFrom(now, c!.validity_days) : null]);
    });
  });
}
async function sign(f: FormData, ok: boolean) {
  const ctx = await requireCtx(); const course = uuid(f, "course_id");
  return run(`/training/${course}`, `/training/${course}`, ok ? "Signed off. They've passed the course." : "They've been told what to practise.", async () => { await asUser(ctx.user.id, (db) => db.q("select public.sign_practical($1, $2, $3)", [uuid(f, "enrolment"), ok, str(f, "note")])); });
}
export async function signPractical(f: FormData) { return sign(f, true); }
export async function notYet(f: FormData) { return sign(f, false); }
const ids = (f: FormData, k: string) => [...new Set(f.getAll(k).map(String).filter((u) => /^[0-9a-f-]{36}$/i.test(u)))];
export async function createPath(f: FormData) {
  const ctx = await requireCtx();
  return run("/training/paths", "/training/paths", "Learning path created.", async () => {
    const title = str(f, "title"); if (title.length < 3) fail("Give the path a title.");
    // Courses are chosen in numbered lists: the first list is the first course.
    const courses = [...f.keys()].filter((k) => /^course:\d+$/.test(k)).sort((a, b) => Number(a.slice(7)) - Number(b.slice(7))).map((k) => str(f, k)).filter(Boolean);
    if (courses.length < 2) fail("Choose at least two courses."); if (new Set(courses).size !== courses.length) fail("Each course can be on the path once.");
    return asUser(ctx.user.id, async (db) => {
      const id = (await db.one<{ id: string }>("insert into learning_paths(company_id, title, description) values ($1,$2,$3) returning id", [ctx.companyId, title, str(f, "description")]))!.id;
      for (const [i, c] of courses.entries()) await db.q("insert into path_courses(path_id, course_id, company_id, position) values ($1,$2,$3,$4)", [id, c, ctx.companyId, i + 1]);
      return `/training/paths/${id}`;
    });
  });
}
export async function assignPath(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "path_id"), users = ids(f, "user_ids"), at = `/training/paths/${id}`;
  return run(at, at, `Assigned to ${users.length} ${users.length === 1 ? "person" : "people"}.`, async () => { if (!users.length) fail("Choose at least one person."); await asUser(ctx.user.id, (db) => db.q("select public.assign_path($1, $2)", [id, users])); });
}
export async function planSession(f: FormData) {
  const ctx = await requireCtx();
  return run("/training/sessions/new", "/training/sessions", "Session planned. Everyone invited has been told.", async () => {
    const title = str(f, "title"), at = str(f, "starts"), minutes = Number(str(f, "minutes") || "60"), branch = str(f, "branch_id") || null, course = str(f, "course_id") || null, users = ids(f, "user_ids"), completes = f.get("completes") === "on";
    if (title.length < 3) fail("Give the session a title."); if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at)) fail("Choose when it starts."); if (!(Number.isInteger(minutes) && minutes >= 5 && minutes <= 1440)) fail("A session lasts between 5 minutes and a day.");
    if (completes && !course) fail("Choose the course that attending completes."); if (!users.length) fail("Choose at least one person.");
    return asUser(ctx.user.id, async (db) => {
      const tz = branch ? (await db.one<{ timezone: string }>("select timezone from branches where id = $1", [branch]))?.timezone ?? ctx.company.timezone : ctx.company.timezone;
      return `/training/sessions/${(await db.one<{ id: string }>("select public.plan_session($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) id", [ctx.companyId, course, branch, title, zonedToIso(at, tz), minutes, str(f, "place"), str(f, "trainer"), completes, users]))!.id}`;
    });
  });
}
export async function saveAttendance(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id"), at = `/training/sessions/${id}`;
  return run(at, at, "Attendance recorded.", async () => { await asUser(ctx.user.id, (db) => db.q("select public.mark_attendance($1, $2)", [id, ids(f, "came")])); });
}
export async function cancelSession(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id"), at = `/training/sessions/${id}`;
  return run(at, at, "Session cancelled. Everyone invited has been told.", async () => { await asUser(ctx.user.id, (db) => db.q("select public.cancel_session($1)", [id])); });
}
/** Who must take a course or path. Saving one gives it to everyone it covers straight away. */
export async function addCourseRule(f: FormData) {
  const ctx = await requireCtx(), at = "/training/rules";
  return run(at, at, "Rule saved. Everyone it covers has the course on their list.", async () => {
    const [kind, id] = str(f, "what").split(":"); if (!["course", "path"].includes(kind ?? "") || !/^[0-9a-f-]{36}$/i.test(id ?? "")) fail("Choose a course.");
    const days = Number(str(f, "due_days")); if (!Number.isInteger(days) || days < 1 || days > 365) fail("Give them between 1 and 365 days.");
    const roles = [...new Set(f.getAll("role_ids").map(String).filter((x) => /^[0-9a-f-]{36}$/i.test(x)))];
    await asUser(ctx.user.id, async (db) => {
      if (await db.one("select 1 from course_rules where company_id = $1 and active and coalesce(course_id, path_id) = $2", [ctx.companyId, id])) fail("There is already a rule for that one. Remove it first.");
      await db.q(`insert into course_rules(company_id, ${kind === "path" ? "path_id" : "course_id"}, role_ids, due_days) values ($1,$2,$3,$4)`, [ctx.companyId, id, roles, days]); });
  });
}
export async function endCourseRule(f: FormData) {
  const ctx = await requireCtx(), at = "/training/rules", id = uuid(f, "id");
  return run(at, at, "Rule removed. People who already have the course keep it.", async () => { if (!(await asUser(ctx.user.id, (db) => db.q("update course_rules set active = false where id = $1 returning id", [id]))).length) fail("You can't change that rule."); });
}
