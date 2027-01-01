import { asUser } from "@/lib/db";

/** Left out of a company's export: each person's own screen settings and messages, delivery logs, and codes that would let someone in. */
const SKIP = ["join_codes", "webhook_deliveries", "notifications", "notification_mutes", "favourites", "saved_views", "handover_reads", "product_notices", "report_runs"];
const FILES_AT_ONCE = 10;
/** Every table that holds something of a company's. Read from the database, so a new one is never forgotten. */
const tables = (userId: string) => asUser(userId, async (db) => (await db.q<{ t: string }>(
  `select c.relname t from pg_class c join pg_namespace n on n.oid = c.relnamespace join pg_attribute a on a.attrelid = c.oid and a.attname = 'company_id' and not a.attisdropped
    where n.nspname = 'public' and c.relkind = 'r' and has_table_privilege(c.oid, 'select') and not c.relname = any ($1) order by 1`, [SKIP])).map((x) => x.t));

/** The whole workspace as JSON, a table at a time so a large company doesn't have to fit in memory. Every query runs as the person asking, so row-level security applies. Files are base64. */
export async function* companyExport(userId: string, company: string, name: string): AsyncGenerator<string> {
  const rows = (sql: string, p: unknown[]) => asUser(userId, (db) => db.q<Record<string, unknown>>(sql, p)), put = (k: string, v: unknown) => `,\n${JSON.stringify(k)}: ${JSON.stringify(v)}`;
  const names = await tables(userId);
  yield `{"exported_at": ${JSON.stringify(new Date().toISOString())}, "company": ${JSON.stringify(name)}`;
  yield put("company_profile", (await rows("select * from companies where id = $1", [company]))[0] ?? null);
  yield put("people", await rows("select p.id, p.display_name, p.email from profiles p where p.id in (select user_id from memberships where company_id = $1) order by 2", [company]));
  for (const t of names) {
    if (t === "attachments") continue;
    const all = await rows(`select * from "${t}" where company_id = $1`, [company]);
    yield put(t, t === "company_branding" ? all.map((r) => ({ ...r, logo: Buffer.isBuffer(r.logo) ? r.logo.toString("base64") : null })) : all);
  }
  yield `,\n"attachments": [`;
  for (let after = "00000000-0000-0000-0000-000000000000", first = true; ;) {
    const part = await rows(`select id, subject_table, subject_id, filename, content_type, size_bytes, uploaded_by, created_at, encode(data, 'base64') data_base64 from attachments where company_id = $1 and id > $2 order by id limit ${FILES_AT_ONCE}`, [company, after]);
    for (const r of part) { yield `${first ? "" : ","}\n${JSON.stringify({ ...r, data_base64: String(r.data_base64).replace(/\n/g, "") })}`; first = false; }
    if (part.length < FILES_AT_ONCE) break; after = String(part.at(-1)!.id);
  }
  yield "]}\n";
}
