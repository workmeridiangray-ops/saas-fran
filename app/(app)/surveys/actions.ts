"use server";
import { asUser, type Db } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { fail, run, str, uuid } from "@/lib/flash";
import { readQuestions } from "@/lib/rules/survey";

const ids = (f: FormData) => f.getAll("branch_id").map(String).filter((x) => /^[0-9a-f-]{36}$/i.test(x));
const open = (db: Db, id: string, branches: string[]) => db.q("select public.open_survey($1, $2)", [id, branches]);

async function save(f: FormData, start: boolean) {
  const ctx = await requireCtx(), id = str(f, "id") || null, back = id ? `/surveys/${id}` : "/surveys/new", branches = ids(f);
  return run(back, "/surveys", start ? "Open. Customers can answer now." : "Survey saved.", async () => {
    const name = str(f, "name"), question = str(f, "question"), low = Number(str(f, "low_at")); if (name.length < 3) fail("Name the survey."); if (question.length < 3) fail("Write the main question."); if (start && branches.length === 0) fail("Choose at least one branch.");
    const v = [name, question, str(f, "intro").slice(0, 1000), JSON.stringify(readQuestions((k) => str(f, k))), low >= 1 && low <= 4 ? low : 2, f.get("ask_contact") === "on"];
    const out = await asUser(ctx.user.id, async (db) => {
      const sid = id ?? (await db.one<{ id: string }>("insert into surveys(name, question, intro, questions, low_at, ask_contact, company_id, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id", [...v, ctx.companyId, ctx.user.id]))!.id;
      if (id && (await db.q("update surveys set name=$1, question=$2, intro=$3, questions=$4, low_at=$5, ask_contact=$6 where id=$7 and status = 'draft' returning id", [...v, id])).length === 0) fail("You can't change that survey.");
      if (start) await open(db, sid, branches); return sid;
    });
    return `/surveys/${out}${start ? "?tab=links" : ""}`;
  });
}
export async function saveSurvey(f: FormData) { return save(f, false); }
export async function startSurvey(f: FormData) { return save(f, true); }
export async function openFor(f: FormData) { const ctx = await requireCtx(), id = uuid(f, "id"), url = `/surveys/${id}?tab=links`; return run(url, url, "Open. Customers can answer now.", async () => { const b = ids(f); if (b.length === 0) fail("Choose at least one branch."); await asUser(ctx.user.id, (db) => open(db, id, b)); }); }
export async function closeSurvey(f: FormData) { const ctx = await requireCtx(), id = uuid(f, "id"), url = `/surveys/${id}?tab=links`; return run(url, url, "Closed. The links no longer take answers.", async () => { await asUser(ctx.user.id, (db) => db.q("select public.close_survey($1)", [id])); }); }
export async function resolveFeedback(f: FormData) { const ctx = await requireCtx(), id = uuid(f, "id"), url = `/surveys/${uuid(f, "survey_id")}?tab=follow`; return run(url, url, "Recorded as dealt with.", async () => { await asUser(ctx.user.id, (db) => db.q("select public.resolve_feedback($1, $2, $3)", [id, str(f, "note"), f.get("forget") === "on"])); }); }
