"use server";
import { notChangedSince } from "@/lib/stale";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { todayIn } from "@/lib/format";
import { fail, run, str, uuid } from "@/lib/flash";

const day = (f: FormData, k: string) => { const v = str(f, k); if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) fail("That date isn't valid."); return v || null; };
const save = async (f: FormData, table: "staff_profiles" | "staff_contacts" | "staff_private", message: string, sql: string, values: (f: FormData) => unknown[]) => {
  const ctx = await requireCtx(); const user = uuid(f, "user_id"), at = `/staff/${user}`;
  return run(at, at, message, async () => { if (!(await asUser(ctx.user.id, async (db) => { await notChangedSince(db, table, user, ctx.companyId, f); return db.q(`update ${table} set ${sql} where company_id = $1 and user_id = $2 returning id`, [ctx.companyId, user, ...values(f)]); })).length) fail("You can't change this person's record."); });
};
export async function saveJob(f: FormData) {
  return save(f, "staff_profiles", "Job details saved.", "job_title = $3, employment = $4, started_on = $5, ends_on = $6, department_id = $7", (x) => {
    const from = day(x, "started_on"), to = day(x, "ends_on"); if (from && to && to < from) fail("The last day can't be before the first.");
    return [str(x, "job_title").slice(0, 120), ["full_time", "part_time", "temporary", "contractor"].includes(str(x, "employment")) ? str(x, "employment") : "full_time", from, to, /^[0-9a-f-]{36}$/i.test(str(x, "department_id")) ? str(x, "department_id") : null]; });
}
export async function saveContact(f: FormData) {
  return save(f, "staff_contacts", "Contact details saved.", "phone = $3, emergency_name = $4, emergency_phone = $5, emergency_relation = $6", (x) => {
    for (const k of ["phone", "emergency_phone"]) if (str(x, k) && !/^[+()\d\s./-]{5,30}$/.test(str(x, k))) fail("Enter a phone number using digits, spaces and + only.");
    return ["phone", "emergency_name", "emergency_phone", "emergency_relation"].map((k) => str(x, k).slice(0, 120)); });
}
export async function savePrivate(f: FormData) {
  return save(f, "staff_private", "Private details saved.", "address = $3, born_on = $4", (x) => [str(x, "address").slice(0, 500), day(x, "born_on")]);
}
async function start(f: FormData, kind: "joining" | "leaving", message: string) {
  const ctx = await requireCtx(); const user = uuid(f, "user_id"), at = `/staff/${user}`;
  return run(at, at, message, async () => { await asUser(ctx.user.id, (db) => db.q("select public.start_staff_list($1,$2,$3)", [ctx.companyId, user, kind])); });
}
// One server action per button (formAction): the button pressed decides what runs.
export async function startJoining(f: FormData) { return start(f, "joining", "Joining checklist started."); }
export async function startLeaving(f: FormData) { return start(f, "leaving", "Leaving checklist started."); }
async function tick(f: FormData, done: boolean, message: string) {
  const ctx = await requireCtx(); const at = `/staff/${uuid(f, "user_id")}`;
  return run(at, at, message, async () => { await asUser(ctx.user.id, (db) => db.q("select public.tick_staff_step($1,$2)", [uuid(f, "id"), done])); });
}
export async function tickStep(f: FormData) { return tick(f, true, "Step done."); }
export async function untickStep(f: FormData) { return tick(f, false, "Step reopened."); }
export async function saveList(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id");
  return run("/staff/lists", "/staff/lists", "Checklist saved. People already on it keep the steps they have.", async () => {
    const items = String(f.get("steps") ?? "").split("\n").map((x) => x.trim()).filter(Boolean).map((text, i) => ({ id: `s${i + 1}`, text: text.slice(0, 200) })); if (!items.length) fail("Write at least one step."); if (items.length > 50) fail("A checklist can have up to 50 steps.");
    if (!(await asUser(ctx.user.id, (db) => db.q("update staff_lists set items = $2 where id = $1 returning id", [id, JSON.stringify(items)]))).length) fail("You can't change this checklist.");
  });
}

/** A manager records what someone can do. Nobody signs off their own skill, except in a company of one. */
export async function addSkill(f: FormData) {
  const ctx = await requireCtx(); const user = uuid(f, "user_id"), at = `/staff/${user}`;
  return run(at, at, "Skill saved.", async () => {
    const skill = str(f, "skill"), level = str(f, "level"), until = str(f, "expires_on"); if (skill.length < 2 || skill.length > 80) fail("Name the skill (2 to 80 characters).");
    if (!["learning", "able", "teaches"].includes(level)) fail("Choose how well they can do it."); if (until && (!/^\d{4}-\d{2}-\d{2}$/.test(until) || until < todayIn(ctx.company.timezone))) fail("The date it runs out must be in the future.");
    await asUser(ctx.user.id, (db) => db.q("insert into staff_skills(company_id, user_id, skill, level, checked_by, checked_on, expires_on) values ($1,$2,$3,$4,$5,app.today($1),$6) on conflict (company_id, user_id, lower(skill)) do update set level = excluded.level, checked_by = excluded.checked_by, checked_on = excluded.checked_on, expires_on = excluded.expires_on, reminded_on = null", [ctx.companyId, user, skill, level, ctx.user.id, until || null]));
  });
}
export async function removeSkill(f: FormData) {
  const ctx = await requireCtx(); const at = `/staff/${uuid(f, "user_id")}`;
  return run(at, at, "Skill removed.", async () => { if (!(await asUser(ctx.user.id, (db) => db.q("delete from staff_skills where id = $1 returning id", [uuid(f, "id")]))).length) fail("You can't change this person's record."); });
}
