import { Stamp } from "@/lib/stale";
import { tr } from "@/lib/t";
import Link from "next/link";
import { saveCampaign } from "./actions";
import { Field, FormCard, Select, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { stepsText, type Step } from "@/lib/rules/campaigns";

export interface CampaignValues { stamp: string; id: string; name: string; brief: string; starts_on: string; ends_on: string; budget_minor: string | null; steps: Step[]; brand_id: string | null; branches: string[] }
export function CampaignForm({ c, brands, branches, currency }: { c?: CampaignValues; brands: { id: string; name: string }[]; branches: { id: string; name: string }[]; currency: string }) {
  return (
    <FormCard><form action={saveCampaign} className="space-y-2">{c && <input type="hidden" name="id" value={c.id} />}{c && <Stamp v={c.stamp} />}
      <Field label={tr("Campaign name")} name="name" required maxLength={120} defaultValue={c?.name} />
      <div className="grid gap-2 sm:grid-cols-2"><Field label={tr("Starts")} name="starts_on" type="date" required defaultValue={c?.starts_on} /><Field label={tr("Ends")} name="ends_on" type="date" required defaultValue={c?.ends_on} />
        <Select label={tr("Brand")} name="brand_id" placeholder={tr("All brands")} options={brands.map((b) => ({ value: b.id, label: b.name }))} defaultValue={c?.brand_id ?? ""} /><Field label={tr("Budget ({0})", currency)} name="budget" inputMode="decimal" defaultValue={c?.budget_minor ? (Number(c.budget_minor) / 100).toFixed(2) : ""} /></div>
      <TextArea label={tr("Brief")} name="brief" rows={6} defaultValue={c?.brief} hint={tr("The message, the offer, what's fixed and what a branch may adapt.")} />
      <TextArea label={tr("What each branch does")} name="steps" rows={5} defaultValue={c && stepsText(c.steps)} hint={tr("One step per line. End a line with “| proof” if a photo or file is needed.")} placeholder={tr("Put up the window poster | proof\nBrief the team")} />
      <fieldset><legend className="text-sm font-medium">{tr("Branches taking part")}</legend><div className="grid gap-x-3 sm:grid-cols-2">{branches.map((b) => <label key={b.id} className="flex min-h-touch items-center gap-1.5 text-sm"><input type="checkbox" name="branch_id" value={b.id} defaultChecked={c ? c.branches.includes(b.id) : false} className="h-2 w-2" />{b.name}</label>)}</div></fieldset>
      <div className="flex gap-1"><SubmitButton pending={tr("Saving…")}>{tr("Save campaign")}</SubmitButton><Link href={c ? `/campaigns/${c.id}` : "/campaigns"} className="inline-flex min-h-touch items-center px-2 text-sm font-medium text-brand">{tr("Cancel")}</Link></div></form></FormCard>
  );
}
