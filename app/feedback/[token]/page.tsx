import { loadLocale, pageTitle, tr } from "@/lib/t";
import { asService } from "@/lib/db";
import { Field, FormCard, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { LanguageSwitch } from "@/components/i18n/LanguageSwitch";
import type { Question } from "@/lib/rules/survey";
import { sendFeedback } from "./actions";

export const generateMetadata = pageTitle("Your feedback");
function Scale({ name, legend, required }: { name: string; legend: string; required?: boolean }) {
  return <fieldset><legend className="mb-1 text-sm font-medium">{legend}{required && <span className="text-danger"> *</span>}</legend><div className="grid grid-cols-5 gap-1">{[1, 2, 3, 4, 5].map((n) => <label key={n} className="flex min-h-touch cursor-pointer items-center justify-center gap-0.5 rounded-md border border-line-strong bg-surface text-base font-medium has-[:checked]:border-brand has-[:checked]:bg-brand-soft"><input type="radio" name={name} value={n} required={required} className="h-2 w-2 accent-brand" />{n}</label>)}</div><div aria-hidden className="mt-0.5 flex justify-between text-xs text-muted"><span>{tr("1 is bad")}</span><span>{tr("5 is good")}</span></div></fieldset>;
}
export default async function Feedback({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ sent?: string; err?: string }> }) {
  await loadLocale();
  const { token } = await params, { sent, err } = await searchParams, s = await asService((db) => db.one<{ company: string; branch: string; question: string; intro: string; questions: Question[]; ask_contact: boolean }>("select * from app.feedback_page($1)", [token]));
  if (!s) return <main className="mx-auto max-w-form p-3 pt-8"><h1 className="text-xl font-semibold">{sent ? tr("Thank you") : tr("This survey isn't open")}</h1><p className="mt-1 text-sm text-muted">{tr("You can speak to the team at the branch instead.")}</p></main>;
  return (
    <main className="mx-auto max-w-form space-y-2 p-3 pt-4"><div><p className="text-sm text-muted">{s.company} · {s.branch}</p><h1 className="text-2xl font-semibold">{sent ? tr("Thank you") : tr("Your feedback")}</h1></div>
      {sent ? <p role="status" className="rounded-lg border border-line bg-surface p-3">{tr("The team at {0} will read what you wrote.", s.branch)}</p> : <>
        {s.intro && <p className="whitespace-pre-wrap text-sm">{s.intro}</p>}<Flash err={err} />
        <FormCard><form action={sendFeedback} className="space-y-3"><input type="hidden" name="token" value={token} /><div aria-hidden className="absolute -left-[9999px]"><label>{tr("Leave this empty")}<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
          <Scale name="score" legend={s.question} required />
          {s.questions.map((q) => q.kind === "score" ? <Scale key={q.id} name={q.id} legend={q.text} /> : q.kind === "yes_no" ? <fieldset key={q.id}><legend className="mb-1 text-sm font-medium">{q.text}</legend><div className="flex gap-3">{(["yes", "no"] as const).map((v) => <label key={v} className="flex min-h-touch items-center gap-1 text-sm"><input type="radio" name={q.id} value={v} className="h-2 w-2 accent-brand" />{v === "yes" ? tr("Yes") : tr("No")}</label>)}</div></fieldset> : <TextArea key={q.id} label={q.text} name={q.id} rows={2} maxLength={1000} />)}
          <TextArea label={tr("Anything you'd like to add?")} name="comment" rows={3} maxLength={2000} />
          {s.ask_contact && <Field label={tr("Email or phone, if you'd like an answer")} name="contact" maxLength={200} hint={tr("Used only to reply to you about this visit.")} />}
          <SubmitButton className="w-full" pending={tr("Sending…")}>{tr("Send")}</SubmitButton></form></FormCard></>}
      <LanguageSwitch next={`/feedback/${encodeURIComponent(token)}`} />
    </main>);
}
