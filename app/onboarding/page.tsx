import { loadLocale, pageTitle, tr } from "@/lib/t";
import { requireUser } from "@/lib/auth/session";
import { createCompany } from "./actions";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";

export const generateMetadata = pageTitle("Create your workspace");

export default async function Onboarding({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  await loadLocale();
  await requireUser(); const { err } = await searchParams;
  return (
    <main className="mx-auto max-w-form space-y-2 p-3 pt-6">
      <h1 className="text-2xl font-semibold">{tr("Create your workspace")}</h1>
      <p className="text-sm text-muted">{tr("One workspace per company. You get a 14-day trial of the Growth plan, with starter roles, approval rules and checklists already set up. You can change everything later.")}</p>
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
    </main>
  );
}
