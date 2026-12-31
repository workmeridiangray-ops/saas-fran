import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { requestReset } from "../actions";
import { Field, FormCard } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";

export const generateMetadata = pageTitle("Reset password");

export default async function Forgot({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  await loadLocale();
  const { err, ok } = await searchParams;
  return (
    <FormCard title={tr("Reset your password")}>
      <Flash err={err} ok={ok} />
      <form action={requestReset} className="space-y-2">
        <Field label={tr("Email")} name="email" type="email" autoComplete="username" required />
        <SubmitButton className="w-full" pending={tr("Sending…")}>{tr("Send reset link")}</SubmitButton>
      </form>
      <Link className="text-sm font-medium text-brand" href="/signin">{tr("Back to sign in")}</Link>
    </FormCard>
  );
}
