import Link from "next/link";
import { startSso } from "./actions";
import { Field, FormCard } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";

export const metadata = { title: "Single sign-on" };
export default async function Sso({ searchParams }: { searchParams: Promise<{ next?: string; err?: string }> }) {
  const { next = "/", err } = await searchParams;
  return (
    <FormCard title="Single sign-on">
      <Flash err={err} />
      <p className="text-sm text-muted">Enter your work email and we'll send you to your company's sign-in page.</p>
      <form action={startSso} className="space-y-2"><input type="hidden" name="next" value={next} /><Field label="Work email" name="email" type="email" autoComplete="username" required /><SubmitButton className="w-full" pending="Opening…">Continue</SubmitButton></form>
      <Link className="text-sm font-medium text-brand" href={`/signin?next=${encodeURIComponent(next)}`}>Sign in with a password</Link>
    </FormCard>
  );
}
