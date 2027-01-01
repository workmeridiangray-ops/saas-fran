import { tr } from "@/lib/t";
import { Field, FormCard, Select, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { KINDS, MAX_QUESTIONS, type Question } from "@/lib/rules/survey";
import { saveSurvey, startSurvey } from "./actions";

export interface SurveyRow { id: string; name: string; question: string; intro: string; questions: Question[]; low_at: number; ask_contact: boolean; status: string }
export function BranchBoxes({ branches, all }: { branches: { value: string; label: string }[]; all?: boolean }) {
  return <fieldset><legend className="mb-0.5 text-sm font-medium">{tr("Branches")}</legend><div className="max-h-[14rem] overflow-y-auto rounded-md border border-line p-1">{branches.map((b) => <label key={b.value} className="flex min-h-touch items-center gap-1 text-sm"><input type="checkbox" name="branch_id" value={b.value} defaultChecked={all} className="h-2 w-2 accent-brand" />{b.label}</label>)}</div></fieldset>;
}
export function SurveyForm({ survey: s, branches }: { survey?: SurveyRow; branches: { value: string; label: string }[] }) {
  return (
    <FormCard><form action={saveSurvey} className="space-y-2">{s && <input type="hidden" name="id" value={s.id} />}
      <Field label={tr("Name")} name="name" required minLength={3} maxLength={120} defaultValue={s?.name ?? ""} hint={tr("Only your team sees it.")} />
      <Field label={tr("Main question")} name="question" required minLength={3} maxLength={200} defaultValue={s?.question ?? tr("How was your visit?")} hint={tr("Everyone answers this one, from 1 (bad) to 5 (good).")} />
      <TextArea label={tr("A line of welcome")} name="intro" rows={2} maxLength={1000} defaultValue={s?.intro ?? ""} />
      <fieldset className="space-y-1"><legend className="text-sm font-medium">{tr("More questions")}</legend><p className="text-xs text-muted">{tr("Up to {0}. Leave a line empty to skip it. Customers don't have to answer these.", MAX_QUESTIONS)}</p>
        {Array.from({ length: MAX_QUESTIONS }, (_, i) => { const q = s?.questions.find((x) => x.id === `q${i + 1}`); return <div key={i} className="grid gap-1 sm:grid-cols-[1fr_12rem]">
          <Field label={tr("Question {0}", i + 1)} name={`q${i + 1}`} maxLength={200} defaultValue={q?.text ?? ""} /><Select label={tr("Answer to question {0}", i + 1)} name={`k${i + 1}`} defaultValue={q?.kind ?? "score"} options={Object.entries(KINDS).map(([value, l]) => ({ value, label: tr(l) }))} /></div>; })}</fieldset>
      <Select label={tr("Tell the branch manager when the score is")} name="low_at" defaultValue={String(s?.low_at ?? 2)} options={[1, 2, 3, 4].map((n) => ({ value: String(n), label: n === 1 ? tr("1") : tr("{0} or less", n) }))} />
      <label className="flex min-h-touch items-center gap-1 text-sm"><input type="checkbox" name="ask_contact" defaultChecked={s?.ask_contact ?? true} className="h-2 w-2 accent-brand" />{tr("Let customers leave an email or phone number")}</label>
      <BranchBoxes branches={branches} all />
      <div className="flex flex-wrap gap-1"><SubmitButton formAction={startSurvey}>{tr("Save and open")}</SubmitButton><SubmitButton variant="secondary">{tr("Save as draft")}</SubmitButton></div>
      <p className="text-xs text-muted">{tr("The questions can't change once the survey is open, so that answers can be compared.")}</p>
    </form></FormCard>);
}
