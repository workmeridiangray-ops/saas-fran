import { loadLocale, pageTitle, tr } from "@/lib/t";
import { bookDemo } from "./actions";
import { Field, FormCard, Select, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";

export const generateMetadata = pageTitle("Book a demonstration");

export default async function Demo({ searchParams }: { searchParams: Promise<{ sent?: string; err?: string }> }) {
  await loadLocale(); const { sent, err } = await searchParams;
  return (
    <div className="max-w-form"><h1 className="text-2xl font-semibold">{tr("Book a demonstration")}</h1>
      {sent ? <div role="status" className="mt-2 rounded-lg border border-line bg-surface p-3"><p className="font-semibold">{tr("Thank you. Your request has been received.")}</p><p className="text-sm text-muted">{tr("We'll email you to agree a time.")}</p></div> : <>
        <p className="mb-2 mt-1 text-base text-muted">{tr("Tell us how your network works and we'll show you the parts that fit.")}</p><Flash err={err} />
        <FormCard><form action={bookDemo} className="space-y-2">
          <div aria-hidden className="absolute -left-[9999px]"><label>{tr("Leave this empty")}<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
          <Field label={tr("Your name")} name="name" required autoComplete="name" /><Field label={tr("Work email")} name="email" type="email" required autoComplete="email" /><Field label={tr("Company")} name="company" required autoComplete="organization" />
          <Select label={tr("How many branches?")} name="branches" options={["1–5", "6–20", "21–100", "100+"].map((x) => ({ value: x, label: x }))} /><TextArea label={tr("What would you like to see?")} name="message" rows={4} />
          <SubmitButton pending={tr("Sending…")}>{tr("Send request")}</SubmitButton><p className="text-xs text-muted">{tr("We use your details only to arrange this demonstration.")}</p></form></FormCard></>}
    </div>
  );
}
