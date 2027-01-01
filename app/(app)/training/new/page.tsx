import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { createCourse } from "../actions";
import { Field, FormCard, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader } from "@/components/ui";

export const generateMetadata = pageTitle("New course");

export default async function NewCourse({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "training", { action: "create", module: "training", what: tr("creating courses") }); if (denied) return denied;
  const { err } = await searchParams;
  return (
    <>
      <PageHeader title={tr("New course")} /><Flash err={err} />
      <FormCard className="max-w-prose"><form action={createCourse} className="space-y-2">
        <Field label={tr("Title")} name="title" required /><Field label={tr("Short description")} name="description" /><TextArea label={tr("Lesson")} name="lesson" rows={8} />
        <TextArea label={tr("Quiz")} name="quiz" rows={9} hint={tr("One question per block, blank line between blocks. Mark the correct option with *.")} placeholder={tr("What is the safe fridge temperature?\n* Below 5°C\nBelow 15°C\nRoom temperature\n\nHow often are logs checked?\nWeekly\n* Every shift")} />
        <TextArea label={tr("Practical check (optional)")} name="practical" rows={3} hint={tr("What the person must show a trainer. They pass once the quiz is done and a trainer signs this off.")} />
        <div className="grid grid-cols-3 gap-2"><Field label={tr("Pass mark %")} name="pass_mark" type="number" defaultValue="80" min={1} max={100} /><Field label={tr("Max attempts")} name="max_attempts" type="number" defaultValue="3" min={1} /><Field label={tr("Valid for (days)")} name="validity_days" type="number" min={1} hint={tr("Blank = never expires")} /></div>
        <div className="flex gap-1"><SubmitButton pending={tr("Creating…")}>{tr("Create course")}</SubmitButton><Link href="/training" className="inline-flex min-h-touch items-center px-2 text-sm font-medium text-brand">{tr("Cancel")}</Link></div></form></FormCard>
    </>
  );
}
