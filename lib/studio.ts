import type { Db } from "@/lib/db";
import type { Entity, FieldDef } from "@/lib/rules/studio";

/** Fields for a built-in record (branches, tasks, tickets) or, with a type id, for one of the company's record types. */
export async function loadFields(db: Db, companyId: string, entity: Entity | "records", recordTypeId: string | null = null): Promise<FieldDef[]> {
  return db.q<FieldDef>("select key, label, kind, options, required from custom_fields where company_id = $1 and entity = $2 and record_type_id is not distinct from $3 and not archived order by position, created_at", [companyId, entity, recordTypeId]);
}

/** Custom fields only exist for branches, tasks and tickets; other report datasets have none. */
export async function loadDatasetFields(db: Db, companyId: string, dataset: string): Promise<FieldDef[]> {
  return dataset === "branches" || dataset === "tasks" || dataset === "tickets" ? loadFields(db, companyId, dataset) : [];
}
