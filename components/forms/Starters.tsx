import { tr } from "@/lib/t";
import Link from "next/link";
import { Panel } from "@/components/ui";

/** Ready-made forms to start from. Picking one fills in the page below; the company's copy is its own to change. */
export function Starters({ rows, path, chosen }: { rows: { id: string; name: string }[]; path: string; chosen: string }) {
  if (rows.length === 0) return null;
  return <Panel title={tr("Start from a ready-made one")} className="mb-3"><p className="mb-1 text-sm text-muted">{tr("Choose one to fill in the page below, then change anything. These are examples, not legal advice: check them against your local rules.")}</p>
    <div className="flex flex-wrap gap-1">{rows.map((r) => <Link key={r.id} href={`${path}?from=${r.id}`} aria-current={r.id === chosen ? "true" : undefined} className={`inline-flex min-h-touch items-center rounded-md border px-2 text-sm ${r.id === chosen ? "border-brand bg-brand-soft font-medium" : "border-line bg-surface hover:bg-sunken"}`}>{r.name}</Link>)}</div></Panel>;
}
