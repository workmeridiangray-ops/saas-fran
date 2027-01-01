import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { ButtonLink, PageHeader, Panel } from "@/components/ui";
import { FormCard } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { ALWAYS_ON, MODULE_LABEL, NUMBERED, type Numbered } from "@/lib/modules";
import { titleCase } from "@/lib/format";
import { saveModules, saveNumbering } from "./actions";

export const generateMetadata = pageTitle("Modules and numbering");

export default async function Settings({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "studio", { what: tr("the configuration studio") }); if (denied) return denied;
  const { ok, err } = await searchParams, may = ctx.has("configure", "studio"), plan = [...ctx.modules, ...ctx.modulesOff].sort((a, b) => tr(MODULE_LABEL[a] ?? a).localeCompare(tr(MODULE_LABEL[b] ?? b)));
  const d = await asUser(ctx.user.id, async (db) => ({
    formats: await db.q<{ kind: Numbered; prefix: string; digits: number }>("select kind, prefix, digits from number_formats where company_id = $1", [ctx.companyId]),
    next: await db.q<{ kind: string; next: string }>("select kind, next from public.numbering($1)", [ctx.companyId]) }));
  const box = "min-h-touch rounded-md border border-line-strong bg-surface px-1 text-sm";
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/studio" className="text-brand underline">{tr("Configuration studio")}</Link> / {tr("Modules and numbering")}</nav>
      <PageHeader title={tr("Modules and numbering")} actions={ctx.has("configure", "organisation") && <ButtonLink href="/studio/history">{tr("Set-up history")}</ButtonLink>} /><Flash ok={ok} err={err} />
      <div className="grid items-start gap-3 xl:grid-cols-[1fr_2fr]">
        <FormCard title={tr("Modules")}><form action={saveModules} className="space-y-1"><p className="text-sm text-muted">{tr("Untick what you don't use. It leaves the menu for everyone, and repeating tasks wait. Nothing is deleted.")}</p>
          <fieldset disabled={!may}><legend className="sr-only">{tr("Modules")}</legend>{plan.map((m) => <label key={m} className="flex min-h-touch items-center gap-1 text-sm"><input type="checkbox" name="module" value={m} defaultChecked={ctx.modules.includes(m)} disabled={ALWAYS_ON.includes(m)} /> {tr(MODULE_LABEL[m] ?? titleCase(m))}{ALWAYS_ON.includes(m) && <span className="text-xs text-muted">{tr("Always on")}</span>}</label>)}</fieldset>
          {may && <SubmitButton>{tr("Save modules")}</SubmitButton>}</form></FormCard>
        <Panel title={tr("Numbering")}><p className="mb-1 text-sm text-muted">{tr("How new records are numbered. The next number can only move forward, so none is ever given twice.")}</p>
          <ul className="divide-y divide-line">{(Object.keys(NUMBERED) as Numbered[]).map((k) => { const [label, prefix] = NUMBERED[k], f = d.formats.find((x) => x.kind === k), next = Number(d.next.find((x) => x.kind === k)?.next ?? 1), p = f?.prefix ?? prefix, n = f?.digits ?? 4, name = tr(label); return (
            <li key={k} className="grid gap-1 py-1.5 text-sm md:grid-cols-[10rem_1fr] md:items-center"><div><span className="font-medium">{name}</span><span className="num block !text-left text-xs text-muted">{tr("Next: {0}", `${p}-${String(next).padStart(n, "0")}`)}</span></div>
              {may && <form action={saveNumbering} className="flex flex-wrap items-end gap-1"><input type="hidden" name="kind" value={k} />
                <label className="text-xs text-muted">{tr("Prefix")}<span className="sr-only"> {name}</span><input name="prefix" defaultValue={p} maxLength={10} required className={`${box} block w-[6rem] text-ink`} /></label>
                <label className="text-xs text-muted">{tr("Digits")}<span className="sr-only"> {name}</span><input name="digits" type="number" min={1} max={8} defaultValue={n} required className={`${box} block w-[4.5rem] text-ink`} /></label>
                <label className="text-xs text-muted">{tr("Next number")}<span className="sr-only"> {name}</span><input name="next" type="number" min={next} placeholder={String(next)} className={`${box} block w-[7rem] text-ink`} /></label>
                <SubmitButton variant="secondary">{tr("Save")}<span className="sr-only"> {name}</span></SubmitButton></form>}</li>); })}</ul></Panel>
      </div>
    </>
  );
}
