import type { Db } from "@/lib/db";
import type { RecordType } from "@/lib/rules/records";

/** Look up a record type by its address. Returns null if it doesn't exist in this company. */
export async function loadType(db: Db, companyId: string, slug: string): Promise<RecordType | null> {
  return db.one<RecordType>("select id, slug, singular, plural, statuses, flow, archived, approve_statuses, layout from record_types where company_id = $1 and slug = $2", [companyId, slug]);
}
