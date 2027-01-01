import { getLocale, loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { FormLines } from "@/components/forms/FormLines";
import { Starters } from "@/components/forms/Starters";
import { Field, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader, Panel, Status } from "@/components/ui";
import { weekday } from "@/lib/format";
import { writeChecklist, type ChecklistItem } from "@/lib/rules/checklist";
import { startersFor } from "@/lib/starters";
import { publishChecklist, retireChecklist } from "../../actions";
import { KIND } from "../../kinds";

export const generateMetadata = pageTitle("Checklist questions");

export default async function ChecklistForm({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string; ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "tasks", { module: "tasks", what: tr("checklists") }); if (denied) return denied;
  const { id } = await params, { from = "", ok, err } = await searchParams, fresh = id === "new"; if (!fresh && !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await asUser(ctx.user.id, async (db) => ({
    may: (await db.one<{ may: boolean }>("select app.has_perm($1, 'tasks', 'edit') and app.has_perm($1, 'tasks', 'create') may", [ctx.companyId]))!.may,
    branches: await db.q<{ id: string; name: string }>("select id, name from branches where company_id = $1 and status <> 'closed' order by name", [ctx.companyId]),
    t: fresh ? null : await db.one<{ id: string; name: string; kind: string; items: ChecklistItem[]; days: number[]; branch_ids: string[]; status: string }>("select id, name, kind, items, days, branch_ids, status from checklist_templates where id = $1 and company_id = $2", [id, ctx.companyId]) }));
  if (!fresh && !d.t) notFound(); if (fresh && !d.may) return guard({ ...ctx, has: () => false }, "tasks", { what: tr("writing checklists") });
  const t = d.t, ready = fresh ? await startersFor("checklist", ctx.company.industry, await getLocale()) : [], start = ready.find((s) => s.id === from), edit = d.may && t?.status !== "archived", days = t?.days ?? [1, 2, 3, 4, 5, 6, 7];
  const box = "flex min-h-touch items-center gap-1 text-sm";
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/checklists?tab=forms" className="text-brand underline">{tr("Our checklists")}</Link> / {t?.name ?? tr("New checklist")}</nav>
      <PageHeader title={t?.name ?? tr("New checklist")} description={edit ? tr("Changing it publishes a new version. What branches have already filled in stays exactly as it was.") : undefined} actions={t?.status === "archived" ? <Status tone="neutral">{tr("Replaced or retired")}</Status> : undefined} /><Flash ok={ok} err={err} />
      {fresh && <Starters rows={ready} path="/checklists/forms/new" chosen={from} />}
      <Panel>{edit ? <form key={from} action={publishChecklist} className="space-y-3">{t && <input type="hidden" name="id" value={t.id} />}
        <div className="grid gap-2 sm:grid-cols-2"><Field label={tr("Name")} name="name" required maxLength={120} defaultValue={t?.name ?? start?.name} /><Select label={tr("Kind")} name="kind" defaultValue={t?.kind ?? "opening"} options={Object.entries(KIND()).map(([value, label]) => ({ value, label }))} /></div>
        <FormLines kind="checklist" initial={t ? writeChecklist(t.items) : start?.items ?? ""} placeholder={tr("Doors unlocked, lights on\nCash float counted | optional")} />
        <fieldset><legend className="mb-0.5 text-sm font-medium">{tr("Days it is due")}</legend><div className="flex flex-wrap gap-x-3">{[1, 2, 3, 4, 5, 6, 7].map((n) => <label key={n} className={box}><input type="checkbox" name="days" value={n} defaultChecked={days.includes(n)} />{weekday(n)}</label>)}</div></fieldset>
        {d.branches.length > 1 && <fieldset><legend className="mb-0.5 text-sm font-medium">{tr("Branches")} <span className="font-normal text-muted">{tr("(none ticked means all)")}</span></legend><div className="grid sm:grid-cols-2 lg:grid-cols-3">{d.branches.map((b) => <label key={b.id} className={box}><input type="checkbox" name="branch_ids" value={b.id} defaultChecked={t?.branch_ids.includes(b.id)} />{b.name}</label>)}</div></fieldset>}
        <SubmitButton pending={tr("Publishing…")}>{t ? tr("Publish new version") : tr("Publish checklist")}</SubmitButton></form> : <FormLines kind="checklist" initial={writeChecklist(t!.items)} readOnly />}</Panel>
      {edit && t && <form action={retireChecklist} className="mt-3"><input type="hidden" name="id" value={t.id} /><SubmitButton variant="danger" pending="…">{tr("Retire this checklist")}</SubmitButton><p className="mt-0.5 text-xs text-muted">{tr("Branches stop being asked for it. Past answers stay.")}</p></form>}
    </>
  );
}
