import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { ButtonLink } from "@/components/ui";
import { features, industries } from "@/lib/site";

export const generateMetadata = pageTitle("Run every branch from one place");

export default async function Welcome() {
  await loadLocale();
  const areas = features().map((f) => [f.name, f.intro, `/features/${f.slug}`] as const);
  const fits = [tr("Franchises"), tr("Company-owned branches"), tr("A mix of both"), tr("Service networks")];
  return (
    <>
      <section className="max-w-prose py-4"><h1 className="text-2xl font-semibold">{tr("Run every branch from one place")}</h1>
        <p className="mt-1.5 text-base text-muted">{tr("Network Manager is for companies with many locations: restaurants, print shops, retail, education and service networks. Head office sees what needs attention, and each branch sees what to do next.")}</p>
        <div className="mt-3 flex flex-wrap gap-1"><ButtonLink href="/signup" variant="primary">{tr("Start free trial")}</ButtonLink><ButtonLink href="/pricing">{tr("See prices")}</ButtonLink></div>
        <p className="mt-1 text-sm text-muted">{tr("14 days free. No card needed to start.")}</p></section>
      <section aria-labelledby="does" className="border-t border-line py-4"><h2 id="does" className="text-xl font-semibold">{tr("What it does")}</h2>
        <dl className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{areas.map(([a, b, h]) => <div key={a}><dt className="text-base font-semibold"><Link href={h} className="text-brand underline">{a}</Link></dt><dd className="mt-0.5 text-sm text-muted">{b}</dd></div>)}</dl></section>
      <section aria-labelledby="who" className="border-t border-line py-4"><h2 id="who" className="text-xl font-semibold">{tr("Who it's for")}</h2>
        <ul className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{industries().map((x) => <li key={x.slug}><Link href={`/industries/${x.slug}`} className="text-base font-semibold text-brand underline">{x.name}</Link><p className="mt-0.5 text-sm text-muted">{x.intro}</p></li>)}</ul></section>
      <section aria-labelledby="fits" className="border-t border-line py-4"><h2 id="fits" className="text-xl font-semibold">{tr("Fits how you operate")}</h2>
        <p className="mt-1 max-w-prose text-sm text-muted">{tr("Use only the parts you need. A company with three branches doesn't have to set up regions, brands or partners.")}</p>
        <ul className="mt-1.5 flex flex-wrap gap-1">{fits.map((x) => <li key={x} className="rounded-md border border-line bg-surface px-1.5 py-0.5 text-sm">{x}</li>)}</ul></section>
      <section aria-labelledby="safe" className="border-t border-line py-4"><h2 id="safe" className="text-xl font-semibold">{tr("Your data stays yours")}</h2>
        <p className="mt-1 max-w-prose text-sm text-muted">{tr("Each company's records are kept apart in the database itself. Changes are logged, and you can download your data at any time.")}</p></section>
    </>
  );
}
