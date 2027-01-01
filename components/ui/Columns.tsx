import Link from "next/link";
import { tr } from "@/lib/t";

/** Which columns a table shows. Each is a link, so the choice lives in the address and is kept in a saved view. */
export function Columns({ path, keep, all, off, label = tr("Columns") }: { path: string; keep: URLSearchParams; all: [key: string, label: string][]; off: string[]; /** What is shown or hidden, when it isn't columns */ label?: string }) {
  const href = (k: string) => { const u = new URLSearchParams(keep), next = off.includes(k) ? off.filter((x) => x !== k) : [...off, k]; if (next.length) u.set("hide", next.join(",")); else u.delete("hide"); return `${path}${u.size ? `?${u}` : ""}`; };
  return (
    <details className="relative inline-block">
      <summary className="inline-flex min-h-touch cursor-pointer list-none items-center rounded-md border border-line bg-surface px-2 text-sm hover:bg-sunken">{off.length ? tr("{0} ({1} hidden)", label, off.length) : label}</summary>
      <ul className="absolute left-0 top-full z-10 mt-0.5 min-w-[12rem] rounded-md border border-line bg-surface p-0.5 shadow-overlay">{all.map(([k, l]) => <li key={k}><Link href={href(k)} scroll={false} className="flex min-h-touch items-center gap-1 rounded-md px-1 text-sm hover:bg-sunken"><span aria-hidden className="inline-block w-2 text-brand">{off.includes(k) ? "" : "✓"}</span>{l}<span className="sr-only">: {off.includes(k) ? tr("hidden, show it") : tr("shown, hide it")}</span></Link></li>)}</ul>
    </details>
  );
}
