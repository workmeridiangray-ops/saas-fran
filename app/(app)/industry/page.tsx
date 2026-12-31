import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { TOOLS } from "@/lib/rules/industry";
import { gate } from "./data";
import { PageHeader } from "@/components/ui";

export const generateMetadata = pageTitle("Industry tools");
export default async function Industry() {
  await loadLocale();
  const { ctx, denied } = await gate("industry tools"); if (denied) return denied;
  const mine = Object.values(TOOLS).filter((t) => (t.for as readonly string[]).includes(ctx.company.industry)), rest = Object.values(TOOLS).filter((t) => !mine.includes(t));
  const list = (l: typeof mine) => <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{l.map((t) => <li key={t.href}><Link href={t.href} className="block h-full rounded-lg border border-line bg-surface p-3 shadow-raised hover:border-brand"><span className="font-semibold text-brand">{tr(t.label)}</span><span className="mt-0.5 block text-sm text-muted">{tr(t.about)}</span></Link></li>)}</ul>;
  return <><PageHeader title={tr("Industry tools")} description={tr("Daily work that's particular to your kind of business. Tasks, approvals, files and permissions work the same way as everywhere else.")} />{mine.length > 0 && <>{list(mine)}<h2 className="mb-1 mt-4 text-sm font-semibold text-muted">{tr("Other tools")}</h2></>}{list(rest)}</>;
}
