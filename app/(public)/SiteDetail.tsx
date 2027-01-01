import { tr } from "@/lib/t";
import Link from "next/link";
import { ButtonLink } from "@/components/ui";
import { features, type SitePage } from "@/lib/site";

export function SiteDetail({ page }: { page: SitePage }) {
  const also = features().filter((f) => page.also.includes(f.slug));
  return (
    <article>
      <header className="max-w-prose py-3"><p className="text-sm font-medium text-muted">{page.name}</p><h1 className="mt-0.5 text-2xl font-semibold">{page.title}</h1><p className="mt-1 text-base text-muted">{page.intro}</p>
        <div className="mt-2 flex flex-wrap gap-1"><ButtonLink href="/signup" variant="primary">{tr("Start free trial")}</ButtonLink><ButtonLink href="/demo">{tr("Book a demonstration")}</ButtonLink></div></header>
      <dl className="grid gap-x-4 gap-y-3 border-t border-line py-3 sm:grid-cols-2">{page.points.map(([a, b]) => <div key={a}><dt className="text-base font-semibold">{a}</dt><dd className="mt-0.5 text-sm text-muted">{b}</dd></div>)}</dl>
      {also.length > 0 && <nav aria-label={tr("Goes well with")} className="border-t border-line py-3"><h2 className="text-base font-semibold">{tr("Goes well with")}</h2><ul className="mt-0.5 flex flex-wrap gap-x-3">{also.map((f) => <li key={f.slug}><Link className="inline-flex min-h-touch items-center text-sm font-medium text-brand underline" href={`/features/${f.slug}`}>{f.name}</Link></li>)}</ul></nav>}
    </article>
  );
}
