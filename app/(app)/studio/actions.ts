"use server";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { fail, run, str, uuid } from "@/lib/flash";
import { ENTITIES, KINDS, keyFromLabel, parseOptions, type Entity, type Kind } from "@/lib/rules/studio";
import { parseStatuses, slugFromName } from "@/lib/rules/records";

export async function addField(f: FormData) {
  const ctx = await requireCtx();
  return run("/studio", "/studio", "Field added.", async () => {
    if (!ctx.has("configure", "studio")) fail("You don't have permission to change the configuration.");
    const where = str(f, "entity"), kind = str(f, "kind") as Kind, label = str(f, "label");
    const recordType = where.startsWith("record:") ? where.slice(7) : null;
    const entity = (recordType ? "records" : where) as Entity | "records";
    if (recordType ? !/^[0-9a-f-]{36}$/i.test(recordType) : !ENTITIES.includes(entity as Entity)) fail("Choose where the field goes.");
    if (!KINDS.includes(kind)) fail("Choose what type the field is.");
    if (label.length < 2) fail("Give the field a name.");
    const options = kind === "select" ? parseOptions(str(f, "options")) : [];
    const link = kind === "link" ? str(f, "link_type") : null; if (kind === "link" && !/^[0-9a-f-]{36}$/i.test(link ?? "")) fail("Choose which record type the field links to.");
    if (kind === "select" && options.length < 2) fail("A list field needs at least two options, separated by commas or new lines.");
    await asUser(ctx.user.id, async (db) => {
      const pos = (await db.one<{ n: string }>("select coalesce(max(position), 0) + 1 n from custom_fields where company_id = $1 and entity = $2 and record_type_id is not distinct from $3", [ctx.companyId, entity, recordType]))!.n;
      await db.q("insert into custom_fields(company_id, entity, record_type_id, key, label, kind, options, required, position, section, link_type_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
        [ctx.companyId, entity, recordType, keyFromLabel(label), label, kind, options, f.get("required") === "on" && kind !== "checkbox", Number(pos), str(f, "section").slice(0, 60), link]);
    });
  });
}

export async function setFieldArchived(f: FormData, archived: boolean) {
  const ctx = await requireCtx(); const id = uuid(f, "id");
  return run("/studio", "/studio", archived ? "Field archived. Existing values are kept." : "Field restored.", async () => {
    if (!ctx.has("configure", "studio")) fail("You don't have permission to change the configuration.");
    const n = await asUser(ctx.user.id, (db) => db.q("update custom_fields set archived = $2 where id = $1 returning id", [id, archived]));
    if (n.length === 0) fail("That field wasn't found.");
  });
}
export async function archiveField(f: FormData) { return setFieldArchived(f, true); }
export async function restoreField(f: FormData) { return setFieldArchived(f, false); }

export async function addOptions(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id");
  return run("/studio", "/studio", "Options added.", async () => {
    if (!ctx.has("configure", "studio")) fail("You don't have permission to change the configuration.");
    const add = parseOptions(str(f, "options")); if (add.length === 0) fail("Type at least one new option.");
    await asUser(ctx.user.id, async (db) => {
      const cur = await db.one<{ options: string[] }>("select options from custom_fields where id = $1 and kind = 'select'", [id]); if (!cur) fail("That field wasn't found.");
      await db.q("update custom_fields set options = $2 where id = $1", [id, [...new Set([...cur!.options, ...add])]]);
    });
  });
}

const TERMS = ["branch", "task", "ticket"] as const;
export async function saveTerms(f: FormData) {
  const ctx = await requireCtx();
  return run("/studio", "/studio", "Terminology saved.", async () => {
    if (!ctx.has("configure", "studio")) fail("You don't have permission to change the configuration.");
    await asUser(ctx.user.id, async (db) => {
      for (const t of TERMS) {
        const s = str(f, `${t}_singular`), p = str(f, `${t}_plural`);
        if (!s && !p) { await db.q("delete from terminology where company_id = $1 and term = $2", [ctx.companyId, t]); continue; }
        if (s.length < 2 || p.length < 2) fail(`Give both the singular and plural for "${t}", or clear both to use the default.`);
        await db.q("insert into terminology(company_id, term, singular, plural) values ($1,$2,$3,$4) on conflict (company_id, term) do update set singular = $3, plural = $4", [ctx.companyId, t, s, p]);
      }
    });
  });
}

export async function addRecordType(f: FormData) {
  const ctx = await requireCtx();
  return run("/studio", "/studio", "Record type added. Add fields to it below, and give people access under Roles.", async () => {
    if (!ctx.has("configure", "studio")) fail("You don't have permission to change the configuration.");
    const singular = str(f, "singular"), plural = str(f, "plural"); if (singular.length < 2 || plural.length < 2) fail("Give both the singular and plural name, for example Equipment check and Equipment checks.");
    const st = parseStatuses(str(f, "statuses")); if (st.error) fail(st.error);
    const flow = str(f, "flow") === "free" ? "free" : "sequential";
    await asUser(ctx.user.id, (db) => db.q("insert into record_types(company_id, slug, singular, plural, statuses, flow) values ($1,$2,$3,$4,$5,$6)", [ctx.companyId, slugFromName(plural), singular, plural, st.statuses, flow]));
  });
}
export async function archiveRecordType(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id");
  return run("/studio", "/studio", "Record type archived. Existing records are kept and can still be read.", async () => {
    if (!ctx.has("configure", "studio")) fail("You don't have permission to change the configuration.");
    const n = await asUser(ctx.user.id, (db) => db.q("update record_types set archived = true where id = $1 returning id", [id])); if (n.length === 0) fail("That record type wasn't found.");
  });
}
export async function addStatuses(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id");
  return run("/studio", "/studio", "Statuses added.", async () => {
    if (!ctx.has("configure", "studio")) fail("You don't have permission to change the configuration.");
    const more = parseStatuses(`x, y, ${str(f, "statuses")}`).statuses.slice(2); if (more.length === 0) fail("Type at least one new status.");
    await asUser(ctx.user.id, async (db) => {
      const cur = await db.one<{ statuses: string[] }>("select statuses from record_types where id = $1", [id]); if (!cur) fail("That record type wasn't found.");
      const have = new Set(cur!.statuses.map((x) => x.toLowerCase())); const add = more.filter((x) => !have.has(x.toLowerCase()));
      if (add.length === 0) fail("Those statuses already exist.");
      await db.q("update record_types set statuses = $2 where id = $1", [id, [...cur!.statuses, ...add]]);
    });
  });
}

const configure = async () => { const ctx = await requireCtx(); if (!ctx.has("configure", "studio")) fail("You don't have permission to change the configuration."); return ctx; };

export async function saveField(f: FormData) {
  const id = uuid(f, "id");
  return run(`/studio/fields/${id}`, "/studio", "Field saved.", async () => {
    const ctx = await configure(); const label = str(f, "label"), cond = str(f, "show_if"); if (label.length < 2) fail("Give the field a name.");
    const [key, value] = cond ? (JSON.parse(cond) as [string, string]) : [null, null];
    const n = await asUser(ctx.user.id, (db) => db.q("update custom_fields set label = $2, section = $3, required = $4 and kind <> 'checkbox', show_if_key = $5, show_if_value = $6 where id = $1 returning id", [id, label, str(f, "section").slice(0, 60), f.get("required") === "on", key, value]));
    if (n.length === 0) fail("That field wasn't found.");
  });
}
async function moveField(f: FormData, up: boolean) {
  const id = uuid(f, "id");
  return run("/studio", "/studio", "Order saved.", async () => {
    const ctx = await configure();
    await asUser(ctx.user.id, async (db) => {
      const me = await db.one<{ entity: string; record_type_id: string | null }>("select entity, record_type_id from custom_fields where id = $1", [id]); if (!me) fail("That field wasn't found.");
      const ids = (await db.q<{ id: string }>("select id from custom_fields where company_id = $1 and entity = $2 and record_type_id is not distinct from $3 and not archived order by position, created_at for update", [ctx.companyId, me!.entity, me!.record_type_id])).map((x) => x.id);
      const i = ids.indexOf(id), j = i + (up ? -1 : 1); if (i < 0 || j < 0 || j >= ids.length) return; [ids[i], ids[j]] = [ids[j]!, ids[i]!];
      await db.q("update custom_fields c set position = o.n from unnest($1::uuid[]) with ordinality o(id, n) where c.id = o.id", [ids]);
    });
  });
}
export async function moveFieldUp(f: FormData) { return moveField(f, true); }
export async function moveFieldDown(f: FormData) { return moveField(f, false); }

export async function saveApprovals(f: FormData) {
  const id = uuid(f, "id");
  return run(`/studio/types/${id}`, `/studio/types/${id}`, "Approval rule saved.", async () => {
    const ctx = await configure(); const n = await asUser(ctx.user.id, (db) => db.q("update record_types set approve_statuses = $2 where id = $1 returning id", [id, f.getAll("approve").map(String)])); if (n.length === 0) fail("That record type wasn't found.");
  });
}
export async function addAutomation(f: FormData) {
  const id = uuid(f, "id");
  return run(`/studio/types/${id}`, `/studio/types/${id}`, "Automatic action added.", async () => {
    const ctx = await configure(); const action = str(f, "action"), msg = str(f, "message"), opt = (k: string) => str(f, k) || null;
    if (action === "notify_role" && !opt("role_id")) fail("Choose which role to tell."); if (action === "create_task" && msg.length < 2) fail("Give the task a title in the text box.");
    await asUser(ctx.user.id, async (db) => {
      let value: unknown = null;
      if (action === "set_field") {
        const d = await db.one<{ kind: Kind; label: string }>("select kind, label from custom_fields where record_type_id = $1 and key = $2", [id, str(f, "field_key")]); if (!d) fail("Choose the field to fill in."); const raw = str(f, "field_value");
        if (raw === "") fail("Type the value to set."); value = d!.kind === "number" ? Number(raw) : d!.kind === "checkbox" ? /^(yes|true)$/i.test(raw) : d!.kind === "date" ? raw.toLowerCase() : raw;
        if (d!.kind === "number" && !Number.isFinite(value as number)) fail(`${d!.label} needs a number.`); if (d!.kind === "date" && value !== "today") fail("A date field can be set to: today.");
      }
      const due = str(f, "due_days");
      await db.q("insert into automations(company_id, record_type_id, on_status, action, role_id, message, assignee_id, due_days, field_key, field_value) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
        [ctx.companyId, id, str(f, "on_status"), action, action === "notify_role" ? opt("role_id") : null, msg.slice(0, 200), action === "create_task" ? opt("assignee_id") : null, action === "create_task" && due !== "" ? Number(due) : null, action === "set_field" ? opt("field_key") : null, value === null ? null : JSON.stringify(value)]);
    });
  });
}
export async function removeAutomation(f: FormData) {
  const type = uuid(f, "type");
  return run(`/studio/types/${type}`, `/studio/types/${type}`, "Automatic action removed.", async () => { const ctx = await configure(); await asUser(ctx.user.id, (db) => db.q("delete from automations where id = $1", [uuid(f, "id")])); });
}

export async function saveSteps(f: FormData) {
  const id = uuid(f, "id");
  return run(`/studio/types/${id}`, `/studio/types/${id}`, "Approval steps saved.", async () => {
    const ctx = await configure(), amount = str(f, "amount_key") || null, steps = [1, 2, 3, 4, 5].flatMap((n) => { const role = str(f, `role${n}`), from = str(f, `from${n}`); if (!role) { if (from) fail("Choose a role for each step that has an amount."); return []; }
      if (from && !amount) fail("Choose the amount field too, or leave the amounts empty."); return [{ role_id: role, ...(from && Number(from) > 0 && { from: Number(from) }) }]; });
    if (steps.length === 0) fail("Choose at least one approver role."); if (!/^[0-9a-f-]{36}$/i.test(steps.map((s) => s.role_id).join("").slice(0, 36))) fail("A required choice is missing.");
    await asUser(ctx.user.id, (db) => db.q("insert into record_approvals(company_id, record_type_id, status, amount_key, steps) values ($1,$2,$3,$4,$5) on conflict (record_type_id, status) do update set amount_key = excluded.amount_key, steps = excluded.steps", [ctx.companyId, id, str(f, "status"), amount, JSON.stringify(steps)]));
  });
}
export async function removeSteps(f: FormData) {
  const id = uuid(f, "id");
  return run(`/studio/types/${id}`, `/studio/types/${id}`, "Approval steps removed.", async () => { const ctx = await configure(); await asUser(ctx.user.id, (db) => db.q("delete from record_approvals where record_type_id = $1 and status = $2", [id, str(f, "status")])); });
}
