import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { Alert } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { createCompany, openSample } from "./actions";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";

export const generateMetadata = pageTitle("Create your workspace");

export default async function Onboarding({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  await loadLocale();
  const u = await requireUser(); const { err } = await searchParams, waiting = (await asUser(u.id, (db) => db.q<{ id: string; company: string }>("select id, company from public.my_join_requests() where status = 'pending'")));
  return (
    <main className="mx-auto max-w-form space-y-2 p-3 pt-6">
      <h1 className="text-2xl font-semibold">{tr("Create your workspace")}</h1>
      <p className="text-sm text-muted">{tr("One workspace per company. You get a 14-day trial of the Growth plan, with starter roles, approval rules and checklists already set up. You can change everything later.")}</p>
      {waiting.length > 0 && <Alert tone="info" title={tr("Waiting for {0} to let you in", waiting.map((w) => w.company).join(", "))}>{tr("You'll get an email when they answer. You don't need to create a workspace to join theirs.")}</Alert>}
      <p className="text-sm">{tr("Does your employer already use this?")} <Link href="/join" className="inline-flex min-h-touch items-center font-medium text-brand underline">{tr("Join a company")}</Link></p>
      <Flash err={err} />
      <FormCard>
        <form action={createCompany} className="space-y-2">
          <Field label={tr("Company name")} name="name" required autoComplete="organization" />
          <Select label={tr("How does your network operate?")} name="model" required defaultValue="company_owned" options={[
            { value: "company_owned", label: tr("Company-owned branches") }, { value: "franchise", label: tr("Franchises") },
            { value: "mixed", label: tr("Mixed: owned and franchised") }, { value: "internal", label: tr("Private internal operations") }, { value: "service_network", label: tr("Service network") }]} />
          <Select label={tr("Industry")} name="industry" defaultValue="restaurants" options={[
            { value: "restaurants", label: tr("Restaurants and food") }, { value: "printing", label: tr("Printing") }, { value: "retail", label: tr("Retail") },
            { value: "education", label: tr("Education") }, { value: "services", label: tr("Services") }, { value: "general", label: tr("Other") }]} />
          <div className="grid grid-cols-2 gap-2">
            <Field label={tr("Country (2 letters)")} name="country" defaultValue="US" maxLength={2} required />
            <Field label={tr("Currency")} name="currency" defaultValue="USD" maxLength={3} required hint={tr("Used for money across the workspace.")} />
          </div>
          <Field label={tr("Time zone")} name="timezone" defaultValue="America/New_York" required hint={tr("Branch deadlines can use their own time zone.")} />
          <SubmitButton className="w-full" pending={tr("Creating…")}>{tr("Create workspace")}</SubmitButton>
        </form>
      </FormCard>
      <form action={openSample} className="rounded-lg border border-line bg-surface p-3 text-sm"><h2 className="text-base font-semibold">{tr("Just looking?")}</h2><p className="mb-1.5 mt-0.5 text-muted">{tr("Open a sample workspace with five branches, tasks, inspections, stock and sales already in it. It's free, only yours, and you can delete it at any time.")}</p><SubmitButton variant="secondary" pending={tr("Creating…")}>{tr("Open a sample workspace")}</SubmitButton></form>
    </main>
  );
}
