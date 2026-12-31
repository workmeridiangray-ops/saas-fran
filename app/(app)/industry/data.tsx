import type { Db } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { tr } from "@/lib/t";

export const gate = async (what: string, action?: "create") => { const ctx = await requireCtx(); return { ctx, denied: guard(ctx, "industry", { module: "industry", what: tr(what), action }) }; };
/** Branches this person may use the tools for, for pickers. */
export const myBranches = (db: Db, company: string) => db.q<{ value: string; label: string }>("select b.id value, b.name label from public.industry_branches($1) b where b.status in ('active','opening','suspended') order by b.name", [company]);
export const people = async (db: Db, company: string) => (await db.q<{ user_id: string; name: string }>("select user_id, name from public.company_people($1)", [company])).map((p) => ({ value: p.user_id, label: p.name }));
