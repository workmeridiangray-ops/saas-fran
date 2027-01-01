import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { signUp } from "../actions";
import { Field, FormCard } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { publishedPages } from "@/lib/site-pages";

export const generateMetadata = pageTitle("Create account");

export default async function SignUp({ searchParams }: { searchParams: Promise<{ next?: string; err?: string }> }) {
  await loadLocale();
  const { next = "/", err } = await searchParams, legal = (await publishedPages()).filter((p) => p.key === "terms" || p.key === "privacy");
  return (
    <FormCard title={tr("Create your account")}>
      <Flash err={err} />
      <form action={signUp} className="space-y-2">
        <input type="hidden" name="next" value={next} />
        <Field label={tr("Your name")} name="name" autoComplete="name" required />
        <Field label={tr("Work email")} name="email" type="email" autoComplete="email" required />
        <Field label={tr("Password")} name="password" type="password" autoComplete="new-password" required minLength={10} hint={tr("At least 10 characters. A passphrase works well.")} />
        {legal.length > 0 && <p className="text-xs text-muted">{tr("By creating an account you agree to:")} {legal.map((p, i) => <span key={p.key}>{i > 0 && " · "}<Link className="text-brand underline" href={p.href}>{p.title}</Link></span>)}</p>}
        <SubmitButton className="w-full" pending={tr("Creating account…")}>{tr("Create account")}</SubmitButton>
      </form>
      <p className="text-sm text-muted">{tr("Already have an account?")} <Link className="font-medium text-brand" href={`/signin?next=${encodeURIComponent(next)}`}>{tr("Sign in")}</Link></p>
    </FormCard>
  );
}
