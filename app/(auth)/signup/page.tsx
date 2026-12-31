import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { signUp } from "../actions";
import { Field, FormCard } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";

export const generateMetadata = pageTitle("Create account");

export default async function SignUp({ searchParams }: { searchParams: Promise<{ next?: string; err?: string }> }) {
  await loadLocale();
  const { next = "/", err } = await searchParams;
  return (
    <FormCard title={tr("Create your account")}>
      <Flash err={err} />
      <form action={signUp} className="space-y-2">
        <input type="hidden" name="next" value={next} />
        <Field label={tr("Your name")} name="name" autoComplete="name" required />
        <Field label={tr("Work email")} name="email" type="email" autoComplete="email" required />
        <Field label={tr("Password")} name="password" type="password" autoComplete="new-password" required minLength={10} hint={tr("At least 10 characters. A passphrase works well.")} />
        <SubmitButton className="w-full" pending={tr("Creating account…")}>{tr("Create account")}</SubmitButton>
      </form>
      <p className="text-sm text-muted">{tr("Already have an account?")} <Link className="font-medium text-brand" href={`/signin?next=${encodeURIComponent(next)}`}>{tr("Sign in")}</Link></p>
    </FormCard>
  );
}
