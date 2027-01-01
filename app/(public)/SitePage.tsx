import { getLocale, loadLocale, tr } from "@/lib/t";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pageVersions, type SiteKey } from "@/lib/site-pages";
import { parseProse } from "@/lib/rules/prose";
import { fmtDate } from "@/lib/format";

export async function SitePage({ k, wanted }: { k: SiteKey; wanted?: string }) {
  await loadLocale(); const es = (await getLocale()) === "es", all = await pageVersions(k), now = all[0]; if (!now || now.hidden) notFound();
  const shown = all.filter((v) => !v.hidden), v = shown.find((x) => String(x.version) === wanted) ?? now, here = k === "about" ? "/about" : `/legal/${k}`, translated = es && v.body_es;
  return (
    <article className="max-w-prose"><h1 className="text-2xl font-semibold">{(es && v.title_es) || v.title}</h1><p className="mt-0.5 text-sm text-muted">{tr("Version {0}, published {1}", v.version, fmtDate(v.published_at))}</p>
      {v !== now && <p role="status" className="mt-1 rounded-md bg-warn-bg p-1.5 text-sm text-warn">{tr("This is an earlier version.")} <Link href={here} className="font-medium underline">{tr("Read the current one")}</Link></p>}
      {es && !v.body_es && <p className="mt-1 text-sm text-muted">{tr("This page is only available in English.")}</p>}
      <div lang={translated ? "es" : "en"} className="mt-2 space-y-1.5 text-base">{parseProse(translated ? v.body_es! : v.body).map((b, i) => b.kind === "h" ? <h2 key={i} className="pt-1 text-lg font-semibold">{b.text}</h2> : b.kind === "ul" ? <ul key={i} className="list-disc space-y-0.5 pl-3">{b.items.map((x, n) => <li key={n}>{x}</li>)}</ul> : <p key={i} className="whitespace-pre-line">{b.text}</p>)}</div>
      {k !== "about" && shown.length > 1 && <details className="mt-3 text-sm"><summary className="min-h-touch cursor-pointer content-center font-medium text-brand">{tr("Earlier versions")}</summary><ul>{shown.filter((x) => x !== now).map((x) => <li key={x.version}><Link className="inline-flex min-h-touch items-center text-brand underline" href={`${here}?version=${x.version}`}>{tr("Version {0}, published {1}", x.version, fmtDate(x.published_at))}</Link></li>)}</ul></details>}
    </article>
  );
}
