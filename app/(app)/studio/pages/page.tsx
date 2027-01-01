import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { Field, FormCard } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader, Panel, Status } from "@/components/ui";
import { fmtDateTime } from "@/lib/format";
import { addPage } from "./actions";

export const generateMetadata = pageTitle("Your pages");
export default async function Pages({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "studio", { action: "configure", what: tr("the configuration studio") }); if (denied) return denied; const { ok, err } = await searchParams;
  const pages = await asUser(ctx.user.id, (db) => db.q<{ id: string; slug: string; title: string; published_at: string | null; ahead: boolean; in_menu: boolean; roles: string[] | null }>("select p.id, p.slug, p.title, p.published_at, p.live is not null and p.draft <> p.live ahead, p.in_menu, (select array_agg(r.name order by r.name) from roles r where r.id = any (p.role_ids)) roles from company_pages p where p.company_id = $1 order by p.position, p.title", [ctx.companyId]));
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/studio" className="text-brand underline">{tr("Configuration studio")}</Link> / {tr("Your pages")}</nav>
      <PageHeader title={tr("Your pages")} description={tr("Build pages for your own people: a welcome page, a noticeboard, a dashboard for one role. Arrange text, pictures, links, figures, lists and reports as you like.")} /><Flash ok={ok} err={err} />
      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title={tr("Pages")}>{pages.length === 0 ? <p className="text-sm text-muted">{tr("None yet. Add your first page to start designing.")}</p> : <ul className="divide-y divide-line">{pages.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-2 py-1.5 text-sm"><span className="min-w-0"><Link href={`/studio/pages/${p.id}`} className="inline-flex min-h-touch items-center font-medium text-brand underline">{p.title}</Link>
            <span className="block text-xs text-muted">{p.roles ? p.roles.map((r) => tr(r)).join(", ") : tr("Everyone who works here")}{!p.in_menu && <> · {tr("not in the menu")}</>}{p.published_at && <> · {tr("published {0}", fmtDateTime(p.published_at, ctx.company.timezone))}</>}</span></span>
            <Status tone={p.ahead ? "warn" : p.published_at ? "ok" : "info"}>{p.ahead ? tr("Changes not published") : p.published_at ? tr("Published") : tr("Draft")}</Status></li>))}</ul>}</Panel>
        <FormCard title={tr("Add a page")}><form action={addPage} className="space-y-2"><Field label={tr("Title")} name="title" required maxLength={80} placeholder={tr("Welcome")} /><SubmitButton pending={tr("Adding…")}>{tr("Add page")}</SubmitButton></form></FormCard>
      </div>
    </>
  );
}
