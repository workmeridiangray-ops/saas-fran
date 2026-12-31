import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { signIn } from "../actions";
import { Field, FormCard } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";

export const generateMetadata = pageTitle("Sign in");

export default async function SignIn({ searchParams }: { searchParams: Promise<{ next?: string; err?: string; ok?: string; expired?: string; out?: string }> }) {
  await loadLocale();
  const { next = "/", err, ok, expired, out } = await searchParams;
  return (
    <FormCard title={tr("Sign in")}>
      <Flash err={err} ok={ok ?? (out ? tr("You're signed out.") : undefined)} />
      {expired && !err && <p role="status" className="rounded-md bg-info-bg p-1.5 text-sm text-info">{tr("Your session ended. Sign in to continue; nothing you had open was lost.")}</p>}
      <form action={signIn} className="space-y-2">
        <input type="hidden" name="next" value={next} />
        <Field label={tr("Email")} name="email" type="email" autoComplete="username" required />
        <Field label={tr("Password")} name="password" type="password" autoComplete="current-password" required />
        <SubmitButton className="w-full" pending={tr("Signing in…")}>{tr("Sign in")}</SubmitButton>
      </form>
      <Link className="flex min-h-touch items-center justify-center rounded-md border border-line-strong text-sm font-medium hover:bg-sunken" href={`/sso?next=${encodeURIComponent(next)}`}>{tr("Use single sign-on")}</Link>
      <div className="flex justify-between text-sm">
        <Link className="font-medium text-brand" href="/forgot">{tr("Forgot password?")}</Link>
        <Link className="font-medium text-brand" href={`/signup?next=${encodeURIComponent(next)}`}>{tr("Create account")}</Link>
      </div>
    </FormCard>
  );
}
