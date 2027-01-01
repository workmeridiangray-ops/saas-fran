import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { requireStaff } from "@/lib/platform";
import { SITE_PAGES, latestPages, type SiteKey } from "@/lib/site-pages";
import { Alert, PageHeader, Panel, Status } from "@/components/ui";
import { Field, FormCard, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { fmtDate } from "@/lib/format";
import { hidePage, publishPage, showPage } from "./actions";

export const generateMetadata = pageTitle("Public pages");

export default async function Pages({ searchParams }: { searchParams: Promise<{ edit?: string; ok?: string; err?: string }> }) {
  await loadLocale(); const staff = await requireStaff(), { edit = "", ok, err } = await searchParams, may = staff.role === "super_admin", rows = await latestPages(), key = Object.hasOwn(SITE_PAGES, edit) ? (edit as SiteKey) : null, cur = rows.find((r) => r.key === key);
  const missing = (["terms", "privacy"] as const).filter((k) => !rows.some((r) => r.key === k && !r.hidden));
  return (
    <>
      <PageHeader title={tr("Public pages")} description={tr("Your own words, for anyone to read. Each change is kept as a new version with its date.")} /><Flash ok={ok} err={err} />
      {missing.length > 0 && <div className="mb-3 max-w-prose"><Alert tone="warn" title={tr("Not published yet: {0}", missing.map((k) => tr(SITE_PAGES[k])).join(", "))}>{tr("Have these written or checked by a lawyer before you take customers. Nobody else can write them for you.")}</Alert></div>}
      <div className="grid items-start gap-3 xl:grid-cols-[1fr_2fr]">
        <Panel title={tr("Pages")}><ul className="divide-y divide-line">{(Object.keys(SITE_PAGES) as SiteKey[]).map((k) => { const r = rows.find((x) => x.key === k); return <li key={k} className="flex flex-wrap items-center justify-between gap-1 py-1.5 text-sm"><span><span className="font-medium">{tr(SITE_PAGES[k])}</span><span className="block text-xs text-muted">{r ? tr("Version {0}, published {1}", r.version, fmtDate(r.published_at)) : tr("Not written yet")}</span></span>
          <span className="flex items-center gap-1">{r && <Status tone={r.hidden ? "neutral" : "ok"}>{r.hidden ? tr("Hidden") : tr("Public")}</Status>}{r && !r.hidden && <Link className="inline-flex min-h-touch items-center font-medium text-brand" href={k === "about" ? "/about" : `/legal/${k}`}>{tr("Read")}<span className="sr-only"> {tr(SITE_PAGES[k])}</span></Link>}
            {may && <Link className="inline-flex min-h-touch items-center font-medium text-brand" href={`/platform/pages?edit=${k}`}>{r ? tr("Edit") : tr("Write")}<span className="sr-only"> {tr(SITE_PAGES[k])}</span></Link>}
            {may && r && <form action={r.hidden ? showPage : hidePage}><input type="hidden" name="key" value={k} /><SubmitButton variant="secondary" pending="…">{r.hidden ? tr("Show") : tr("Hide")}<span className="sr-only"> {tr(SITE_PAGES[k])}</span></SubmitButton></form>}</span></li>; })}</ul></Panel>
        {key && may && <FormCard title={tr(SITE_PAGES[key])}><form key={`${key}${cur?.version ?? 0}`} action={publishPage} className="space-y-2"><input type="hidden" name="key" value={key} />
          <Field label={tr("Title")} name="title" required maxLength={200} defaultValue={cur?.title ?? tr(SITE_PAGES[key])} /><TextArea label={tr("Text")} name="body" required rows={16} defaultValue={cur?.body} hint={tr("Start a line with # for a heading, or with - for a list. Leave an empty line between paragraphs.")} />
          <Field label={tr("Title in Spanish (optional)")} name="title_es" maxLength={200} defaultValue={cur?.title_es ?? ""} /><TextArea label={tr("Text in Spanish (optional)")} name="body_es" rows={8} defaultValue={cur?.body_es ?? ""} /><SubmitButton pending={tr("Publishing…")}>{cur ? tr("Publish as version {0}", cur.version + 1) : tr("Publish")}</SubmitButton></form></FormCard>}
      </div>
    </>
  );
}
