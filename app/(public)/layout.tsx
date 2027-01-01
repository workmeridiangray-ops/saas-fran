import { loadLocale, tr } from "@/lib/t";
import Link from "next/link";
import { getLocale } from "@/lib/t";
import { features, industries } from "@/lib/site";
import { publishedPages } from "@/lib/site-pages";
import { LanguageSwitch } from "@/components/i18n/LanguageSwitch";

export const dynamic = "force-dynamic";

/** Pages anyone can read. They show nothing about any customer. */
export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  await loadLocale();
  const es = (await getLocale()) === "es", own = (await publishedPages()).map((p) => [p.href, (es && p.title_es) || p.title]);
  const link = "inline-flex min-h-touch items-center px-1 text-sm font-medium hover:text-brand";
  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="border-b border-line bg-surface"><div className="mx-auto flex w-full max-w-[72rem] flex-wrap items-center gap-x-2 px-3 py-1">
        <Link href="/welcome" className="mr-auto inline-flex min-h-touch items-center text-base font-semibold text-brand">{tr("Network Manager")}</Link>
        <nav aria-label={tr("Main")} className="flex flex-wrap items-center gap-x-1"><Link href="/pricing" className={link}>{tr("Pricing")}</Link><Link href="/help" className={link}>{tr("Help")}</Link><Link href="/demo" className={link}>{tr("Book a demonstration")}</Link><Link href="/signin" className={link}>{tr("Sign in")}</Link></nav>
        <Link href="/signup" className="inline-flex min-h-touch items-center rounded-md bg-brand px-2 text-sm font-medium text-white">{tr("Start free trial")}</Link></div></header>
      <main className="mx-auto w-full max-w-[72rem] flex-1 px-3 py-4">{children}</main>
      <footer className="border-t border-line bg-surface"><div className="mx-auto grid w-full max-w-[72rem] gap-3 px-3 py-3 sm:grid-cols-3">
        {[[tr("What it does"), ...features().map((f) => [`/features/${f.slug}`, f.name])], [tr("Who it's for"), ...industries().map((f) => [`/industries/${f.slug}`, f.name])], [tr("More"), ["/pricing", tr("Pricing")], ["/demo", tr("Book a demonstration")], ["/help", tr("Help")], ["/updates", tr("Product updates")], ["/works-with", tr("Works with")], ["/status", tr("Service status")], ...own]].map(([title, ...links]) => <nav key={title as string} aria-label={title as string}><p className="text-sm font-semibold">{title}</p><ul>{(links as string[][]).map(([h, l]) => <li key={h}><Link href={h!} className="inline-flex min-h-touch items-center text-sm hover:text-brand">{l}</Link></li>)}</ul></nav>)}</div><div className="mx-auto flex w-full max-w-[72rem] flex-wrap items-center justify-between gap-1 px-3 py-1"><p className="text-xs text-muted">{tr("Network Manager")}</p><LanguageSwitch next="/welcome" /></div></footer>
    </div>
  );
}
