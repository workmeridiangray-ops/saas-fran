import type { Db } from "@/lib/db";
import type { Entity, FieldDef } from "@/lib/rules/studio";

/** Fields for a built-in record (branches, tasks, tickets) or, with a type id, for one of the company's record types. */
export async function loadFields(db: Db, companyId: string, entity: Entity | "records", recordTypeId: string | null = null): Promise<FieldDef[]> {
  const defs = await db.q<FieldDef>("select f.key, f.label, f.kind, f.options, f.required, f.section, f.show_if_key, f.show_if_value, f.link_type_id, t.slug link_slug from custom_fields f left join record_types t on t.id = f.link_type_id where f.company_id = $1 and f.entity = $2 and f.record_type_id is not distinct from $3 and not f.archived order by f.position, f.created_at", [companyId, entity, recordTypeId]);
  // Links offer the records this person can see, newest first.
  for (const d of defs) if (d.kind === "link") d.linkOptions = await db.q<{ value: string; label: string }>("select id::text value, number || ' · ' || title label from records where company_id = $1 and record_type_id = $2 order by created_at desc limit 500", [companyId, d.link_type_id]);
  return defs;
}

/** Custom fields only exist for branches, tasks and tickets; other report datasets have none. */
export async function loadDatasetFields(db: Db, companyId: string, dataset: string): Promise<FieldDef[]> {
  return dataset === "branches" || dataset === "tasks" || dataset === "tickets" ? loadFields(db, companyId, dataset) : [];
}
