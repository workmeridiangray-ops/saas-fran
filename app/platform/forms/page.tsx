import { loadLocale, pageTitle, tr } from "@/lib/t";
import { asService } from "@/lib/db";
import { requireStaff } from "@/lib/platform";
import { ButtonLink, PageHeader, Status, TableWrap, Td, Th } from "@/components/ui";
import { Field, FormCard, Select, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { FormLines } from "@/components/forms/FormLines";
import { INDUSTRIES, type Starter } from "@/lib/starters";
import Link from "next/link";
import { hideStarter, saveStarter, showStarter } from "./actions";

export const generateMetadata = pageTitle("Ready-made forms");

export default async function StarterForms({ searchParams }: { searchParams: Promise<{ edit?: string; kind?: string; ok?: string; err?: string }> }) {
  await loadLocale(); const staff = await requireStaff(), { edit = "", kind = "checklist", ok, err } = await searchParams, may = ["super_admin", "support"].includes(staff.role);
  const rows = await asService((db) => db.q<Starter>("select * from starter_forms order by kind, industry, name")), cur = rows.find((r) => r.id === edit), type = cur?.kind ?? (kind === "inspection" ? "inspection" : "checklist"), KINDS = { checklist: tr("Checklist"), inspection: tr("Inspection") };
  return (
    <>
      <PageHeader title={tr("Ready-made forms")} description={tr("Examples that companies can start from. Each company's copy is its own, so changing one here never changes theirs.")} actions={may ? <><ButtonLink href="/platform/forms?edit=new&kind=checklist">{tr("New checklist")}</ButtonLink><ButtonLink href="/platform/forms?edit=new&kind=inspection">{tr("New inspection")}</ButtonLink></> : undefined} /><Flash ok={ok} err={err} />
      {may && (cur || edit === "new") && <FormCard title={cur?.name ?? (type === "checklist" ? tr("New checklist") : tr("New inspection"))} className="mb-3 !max-w-none"><form key={edit + type} action={saveStarter} className="space-y-2">{cur && <input type="hidden" name="id" value={cur.id} />}<input type="hidden" name="kind" value={type} />
        <div className="grid gap-2 sm:grid-cols-2"><Field label={tr("Name")} name="name" required maxLength={120} defaultValue={cur?.name} /><Select label={tr("Industry")} name="industry" defaultValue={cur?.industry ?? ""} options={Object.entries(INDUSTRIES).map(([value, label]) => ({ value, label: tr(label) }))} /></div>
        <FormLines kind={type} initial={cur?.items ?? ""} /><div className="grid gap-2 sm:grid-cols-2"><Field label={tr("Name in Spanish (optional)")} name="name_es" maxLength={120} defaultValue={cur?.name_es ?? ""} /><TextArea label={tr("Questions in Spanish (optional)")} name="items_es" rows={6} defaultValue={cur?.items_es ?? ""} /></div>
        <div className="flex gap-1"><SubmitButton>{tr("Save template")}</SubmitButton><Link href="/platform/forms" className="inline-flex min-h-touch items-center px-2 text-sm font-medium text-brand">{tr("Cancel")}</Link></div></form></FormCard>}
      <TableWrap label={tr("Ready-made forms")}><thead><tr><Th>{tr("Name")}</Th><Th>{tr("Kind")}</Th><Th>{tr("Industry")}</Th><Th num>{tr("Questions")}</Th><Th>{tr("Spanish")}</Th><Th>{tr("Status")}</Th><Th><span className="sr-only">{tr("Actions")}</span></Th></tr></thead><tbody>{rows.map((r) => <tr key={r.id}><Td className="font-medium">{r.name}</Td><Td>{KINDS[r.kind]}</Td><Td>{tr(INDUSTRIES[r.industry] ?? r.industry)}</Td><Td num>{r.items.split("\n").filter((l) => l.trim()).length}</Td><Td>{r.items_es ? tr("Yes") : tr("No")}</Td><Td><Status tone={r.hidden ? "neutral" : "ok"}>{r.hidden ? tr("Hidden") : tr("Offered")}</Status></Td>
        <Td>{may && <span className="flex flex-wrap gap-1"><Link className="inline-flex min-h-touch items-center px-1 text-sm font-medium text-brand" href={`/platform/forms?edit=${r.id}`}>{tr("Edit")}<span className="sr-only"> {r.name}</span></Link><form action={r.hidden ? showStarter : hideStarter}><input type="hidden" name="id" value={r.id} /><SubmitButton variant="secondary" pending="…">{r.hidden ? tr("Show") : tr("Hide")}<span className="sr-only"> {r.name}</span></SubmitButton></form></span>}</Td></tr>)}</tbody></TableWrap>
    </>
  );
}
