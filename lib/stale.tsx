import type { Db } from "@/lib/db";
import { fail, str } from "@/lib/flash";

type Table = "branches" | "companies" | "tickets" | "records" | "staff_profiles" | "staff_contacts" | "staff_private" | "project_items" | "campaigns";
const where = (t: Table) => (t.startsWith("staff_") ? "user_id = $1 and company_id = $2" : t === "companies" ? "id = $1" : "id = $1 and company_id = $2"), args = (t: Table, id: string, company: string) => (t === "companies" ? [id] : [id, company]);
/** Postgres stamps a row with the transaction that last wrote it, so the stamp a form was opened with tells whether anyone has saved since. */
export const stampOf = async (db: Db, t: Table, id: string, company: string) => (await db.one<{ v: string }>(`select xmin::text v from ${t} where ${where(t)}`, args(t, id, company)))?.v ?? "";
export const Stamp = ({ v }: { v: string }) => <input type="hidden" name="stamp" value={v} />;
/** Call first in the save, in the same transaction. Two people saving at once: the second is told, and what they typed is still in the form. */
export async function notChangedSince(db: Db, t: Table, id: string, company: string, f: FormData) {
  const was = str(f, "stamp"); if (!was) return;
  const now = await db.one<{ v: string }>(`select xmin::text v from ${t} where ${where(t)} for update`, args(t, id, company));
  if (now && now.v !== was) fail("Someone else changed this while you had it open. What you typed is still in the form: save again to replace theirs, or reload the page to see it.");
}
