import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { addField, addOptions, addRecordType, addStatuses, archiveField, archiveRecordType, moveFieldDown, moveFieldUp, restoreField, saveTerms } from "./actions";
import { Field, FormCard, Select, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { ButtonLink, PageHeader, Panel, TableWrap, Td, Th } from "@/components/ui";
import { ENTITIES, ENTITY_LABEL, KINDS, KIND_LABEL, type Entity, type Kind } from "@/lib/rules/studio";

export const generateMetadata = pageTitle("Configuration studio");
interface Row { id: string; entity: Entity | "records"; record_type_id: string | null; key: string; label: string; kind: Kind; options: string[]; required: boolean; archived: boolean; section: string; show_if_key: string | null; show_if_value: string | null }
const DEFAULTS = { branch: ["Branch", "Branches"], task: ["Task", "Tasks"], ticket: ["Ticket", "Tickets"] } as const;

export default async function Studio({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "studio", { what: tr("the configuration studio") }); if (denied) return denied;
  const { ok, err } = await searchParams; const canEdit = ctx.has("configure", "studio");
  const d = await asUser(ctx.user.id, async (db) => ({
    fields: await db.q<Row>("select id, entity, record_type_id, key, label, kind, options, required, archived, section, show_if_key, show_if_value from custom_fields where company_id = $1 order by entity, position, created_at", [ctx.companyId]),
    types: await db.q<{ id: string; singular: string; plural: string; statuses: string[]; flow: string; archived: boolean }>("select id, singular, plural, statuses, flow, archived from record_types where company_id = $1 order by plural", [ctx.companyId]),
    terms: await db.q<{ term: keyof typeof DEFAULTS; singular: string; plural: string }>("select term, singular, plural from terminology where company_id = $1", [ctx.companyId]),
  }));
  const term = (t: keyof typeof DEFAULTS) => d.terms.find((x) => x.term === t);
  return (
    <>
      <PageHeader title={tr("Configuration studio")} description={tr("Add your own fields to branches, tasks and tickets, and rename the words the app uses. Changes apply to everyone in this company straight away.")} actions={<>{canEdit && <ButtonLink href="/studio/pages">{tr("Your pages")}</ButtonLink>}<ButtonLink href="/studio/settings">{tr("Modules and numbering")}</ButtonLink>{ctx.has("configure", "organisation") && <ButtonLink href="/studio/history">{tr("Set-up history")}</ButtonLink>}</>} />
      <Flash ok={ok} err={err} />
      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title={tr("Your fields")}>
          {d.fields.length === 0 ? <p className="text-sm text-muted">{tr("No custom fields yet. Add one on the right; it appears on the matching form straight away.")}</p> : (
            <TableWrap label={tr("Custom fields")}>
              <thead><tr><Th>{tr("Field")}</Th><Th>{tr("On")}</Th><Th>{tr("Type")}</Th><Th><span className="sr-only">{tr("Actions")}</span></Th></tr></thead>
              <tbody>{d.fields.map((f) => (
                <tr key={f.id}>
                  <Td>{f.label}{f.required && <span className="text-danger"> *</span>}{f.archived && <span className="ml-1 text-xs text-muted">{tr("(archived)")}</span>}
                    {f.kind === "select" && <div className="text-xs text-muted">{f.options.join(", ")}</div>}
                    {f.section && <div className="text-xs text-muted">{tr("Section: {0}", f.section)}</div>}
                    {f.show_if_key && <div className="text-xs text-muted">{tr("Shown when {0} is {1}", d.fields.find((x) => x.key === f.show_if_key && x.entity === f.entity && x.record_type_id === f.record_type_id)?.label ?? f.show_if_key, f.show_if_value === "true" ? tr("yes") : f.show_if_value === "false" ? tr("no") : f.show_if_value)}</div>}</Td>
                  <Td>{f.entity === "records" ? d.types.find((x) => x.id === f.record_type_id)?.plural ?? tr("Records") : tr(ENTITY_LABEL[f.entity])}</Td><Td>{tr(KIND_LABEL[f.kind])}</Td>
                  <Td>{canEdit && (
                    <form className="flex items-center gap-1"><input type="hidden" name="id" value={f.id} />
                      {f.archived ? <button formAction={restoreField} className="text-sm font-medium text-brand">{tr("Restore")}</button> : <><Link href={`/studio/fields/${f.id}`} className="inline-flex min-h-touch items-center text-sm font-medium text-brand">{tr("Edit")}<span className="sr-only"> {f.label}</span></Link><button formAction={moveFieldUp} aria-label={tr("Move {0} up", f.label)} className="min-h-touch min-w-touch text-sm text-brand">↑</button><button formAction={moveFieldDown} aria-label={tr("Move {0} down", f.label)} className="min-h-touch min-w-touch text-sm text-brand">↓</button><button formAction={archiveField} className="min-h-touch text-sm font-medium text-brand">{tr("Archive")}</button></>}
                    </form>)}
                    {canEdit && f.kind === "select" && !f.archived && (
                      <form action={addOptions} className="mt-1 flex items-end gap-1"><input type="hidden" name="id" value={f.id} />
                        <input name="options" aria-label={tr("New options for {0}", f.label)} placeholder={tr("Add options")} className="min-h-touch w-28 rounded-md border border-line-strong bg-surface px-1 text-sm" />
                        <button className="min-h-touch text-sm font-medium text-brand">{tr("Add")}</button></form>)}
                  </Td>
                </tr>))}</tbody>
            </TableWrap>)}
          <p className="mt-1 text-xs text-muted">{tr("A field's type and place can't change once added. Archive it and add a new one. Archiving hides it but keeps the values already saved.")}</p>
        </Panel>
        {canEdit && (
          <FormCard title={tr("Add a field")}>
            <form action={addField} className="space-y-2">
              <Select label={tr("Add it to")} name="entity" options={[...ENTITIES.map((e) => ({ value: e, label: tr(ENTITY_LABEL[e]) })), ...d.types.filter((x) => !x.archived).map((x) => ({ value: `record:${x.id}`, label: x.plural }))]} />
              <Field label={tr("Field name")} name="label" required maxLength={60} hint={tr("For example Seating capacity or Lease end date.")} />
              <Select label={tr("Type")} name="kind" options={KINDS.map((k) => ({ value: k, label: tr(KIND_LABEL[k]) }))} />
              <TextArea label={tr("Options (for list fields)")} name="options" rows={2} hint={tr("Separate with commas or new lines.")} />
              {d.types.some((x) => !x.archived) && <Select label={tr("Links to (for link fields)")} name="link_type" placeholder={tr("Choose…")} options={d.types.filter((x) => !x.archived).map((x) => ({ value: x.id, label: x.plural }))} />}
              <Field label={tr("Section")} name="section" maxLength={60} hint={tr("Optional heading. Fields with the same section are shown together.")} />
              <label className="flex min-h-touch items-center gap-1.5 text-sm"><input type="checkbox" name="required" className="h-2 w-2" />{tr("Required")}</label>
              <SubmitButton pending={tr("Adding…")}>{tr("Add field")}</SubmitButton>
            </form>
          </FormCard>)}
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Panel title={tr("Your record types")}>
          {d.types.length === 0 ? <p className="text-sm text-muted">{tr("None yet. A record type is your own kind of record, such as an equipment check or a site visit, with its own fields and statuses.")}</p> : (
            <ul className="divide-y divide-line">{d.types.map((t) => (
              <li key={t.id} className="py-1.5 text-sm"><span className="font-medium">{t.plural}</span>{t.archived && <span className="ml-1 text-xs text-muted">{tr("(archived)")}</span>}
                <span className="block text-xs text-muted">{t.statuses.join(" → ")} · {t.flow === "free" ? tr("any order") : tr("one step at a time")}</span>
                {canEdit && !t.archived && (<div className="mt-1 flex flex-wrap items-end gap-2">
                  <form action={addStatuses} className="flex items-end gap-1"><input type="hidden" name="id" value={t.id} /><input name="statuses" aria-label={tr("New statuses for {0}", t.plural)} placeholder={tr("Add statuses")} className="min-h-touch w-32 rounded-md border border-line-strong bg-surface px-1 text-sm" /><button className="min-h-touch text-sm font-medium text-brand">{tr("Add")}</button></form>
                  <Link href={`/studio/types/${t.id}`} className="inline-flex min-h-touch items-center text-sm font-medium text-brand">{tr("Approvals and automatic actions")}<span className="sr-only"> {tr("for {0}", t.plural)}</span></Link>
                  <Link href={`/studio/types/${t.id}/layout-editor`} className="inline-flex min-h-touch items-center text-sm font-medium text-brand">{tr("Screen layout")}<span className="sr-only"> {tr("for {0}", t.plural)}</span></Link>
                  <form action={archiveRecordType}><input type="hidden" name="id" value={t.id} /><button className="min-h-touch text-sm font-medium text-brand">{tr("Archive")}</button></form></div>)}</li>))}</ul>)}
        </Panel>
        {canEdit && (
          <FormCard title={tr("Add a record type")}>
            <form action={addRecordType} className="space-y-2">
              <div className="grid gap-2 sm:grid-cols-2"><Field label={tr("Name (singular)")} name="singular" required maxLength={40} placeholder={tr("Equipment check")} /><Field label={tr("Name (plural)")} name="plural" required maxLength={40} placeholder={tr("Equipment checks")} /></div>
              <TextArea label={tr("Statuses, in order")} name="statuses" rows={2} required hint={tr("For example Open, Checked, Done. New records start at the first one.")} />
              <Select label={tr("Moving between statuses")} name="flow" options={[{ value: "sequential", label: tr("One step forward or back at a time") }, { value: "free", label: tr("Any status to any other") }]} />
              <SubmitButton pending={tr("Adding…")}>{tr("Add record type")}</SubmitButton>
            </form>
          </FormCard>)}
      </div>
      {canEdit && (
        <FormCard title={tr("Terminology")} className="mt-3">
          <p className="text-sm text-muted">{tr("Use your own words in menus and headings. Leave both boxes empty to keep the default.")}</p>
          <form action={saveTerms} className="space-y-2">
            {(Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[]).map((t) => (
              <div key={t} className="grid gap-2 sm:grid-cols-2">
                <Field label={tr("{0} (singular)", tr(DEFAULTS[t][0]))} name={`${t}_singular`} defaultValue={term(t)?.singular ?? ""} placeholder={tr(DEFAULTS[t][0])} maxLength={30} />
                <Field label={tr("{0} (plural)", tr(DEFAULTS[t][0]))} name={`${t}_plural`} defaultValue={term(t)?.plural ?? ""} placeholder={tr(DEFAULTS[t][1])} maxLength={30} />
              </div>))}
            <SubmitButton pending={tr("Saving…")}>{tr("Save terminology")}</SubmitButton>
          </form>
        </FormCard>)}
    </>
  );
}
