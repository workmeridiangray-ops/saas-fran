import { tr } from "@/lib/t";
import Link from "next/link";
import { PAGE } from "@/lib/rules/table";

/** Previous and next, under a list too long for one page. The page lives in the address, with the filters. */
export function Pages({ path, keep, n, shown, more }: { path: string; keep?: URLSearchParams | Record<string, string | undefined>; n: number; shown: number; more: boolean }) {
  if (n === 1 && !more) return null;
  const href = (to: number) => { const u = new URLSearchParams(keep instanceof URLSearchParams ? keep : Object.entries(keep ?? {}).filter((e): e is [string, string] => !!e[1])); if (to > 1) u.set("page", String(to)); else u.delete("page"); return `${path}${u.size ? `?${u}` : ""}`; };
  const link = "inline-flex min-h-touch items-center rounded-md border border-line-strong bg-surface px-3 text-sm font-medium hover:bg-sunken", from = (n - 1) * PAGE;
  return <nav aria-label={tr("Pages")} className="mt-2 flex flex-wrap items-center gap-2"><p className="text-sm text-muted">{shown ? tr("{0} to {1}", from + 1, from + shown) : tr("Nothing on this page")}</p>{n > 1 && <Link className={link} rel="prev" href={href(n - 1)}>{tr("Previous")}</Link>}{more && <Link className={link} rel="next" href={href(n + 1)}>{tr("Next¦page")}</Link>}</nav>;
}
