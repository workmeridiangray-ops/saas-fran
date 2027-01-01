import type { Db } from "@/lib/db";
export const branchOptions = (db: Db, companyId: string) => db.q<{ id: string; name: string; timezone: string }>("select id, name, timezone from branches where company_id = $1 and status in ('active','opening','suspended') order by name", [companyId]);
/** Colleagues for assignment pickers. Goes through a narrow function so people without "view users" can still assign work. */
export const memberOptions = (db: Db, companyId: string) => db.q<{ user_id: string; name: string }>("select user_id, name from public.company_people($1)", [companyId]);
/** Empty for a company that has no departments, and then nothing asks about them. */
export const departmentOptions = (db: Db, companyId: string) => db.q<{ id: string; name: string }>("select id, name from departments where company_id = $1 and status = 'active' order by name", [companyId]);
/** What a document can be aimed at: branches, roles and the course that goes with it. */
export async function audienceOptions(db: Db, company: string) {
  return { branches: await db.q<{ id: string; name: string }>("select id, name from branches where company_id = $1 and status <> 'closed' order by name", [company]), roles: await db.q<{ id: string; name: string }>("select id, name from roles where company_id = $1 order by name", [company]),
    courses: await db.q<{ id: string; title: string }>("select id, title from courses where company_id = $1 and status = 'active' order by title", [company]) };
}
