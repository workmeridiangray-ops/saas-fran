import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { pageChoices } from "@/lib/designer";
import { Designer } from "@/components/studio/Designer";
import { Field, FormCard } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { ButtonLink, PageHeader, Status } from "@/components/ui";
import { PAGE_KINDS, type Block } from "@/lib/rules/layout";
import { deletePage, savePageBlocks, savePageSettings, takeDown, uploadPicture } from "../actions";

export const generateMetadata = pageTitle("Page designer");
export default async function DesignPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "studio", { action: "configure", what: tr("the configuration studio") }); if (denied) return denied;
  const { id } = await params, { ok, err } = await searchParams; if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await asUser(ctx.user.id, async (db) => { const p = await db.one<{ id: string; slug: string; title: string; role_ids: string[]; in_menu: boolean; position: number; draft: Block[]; on: boolean; v: string }>("select id, slug, title, role_ids, in_menu, position, draft, live is not null \"on\", md5(draft::text) v from company_pages where id = $1 and company_id = $2", [id, ctx.companyId]);
    return p && { p, choices: await pageChoices(db, ctx, id), roles: await db.q<{ id: string; name: string }>("select id, name from roles where company_id = $1 and name not like 'Portal:%' order by name", [ctx.companyId]) }; });
  if (!d) notFound(); const { p } = d, some = p.role_ids.length > 0;
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/studio" className="text-brand underline">{tr("Configuration studio")}</Link> / <Link href="/studio/pages" className="text-brand underline">{tr("Your pages")}</Link></nav>
      <PageHeader title={p.title} description={`/pages/${p.slug}`} actions={<><Status tone={p.on ? "ok" : "info"}>{p.on ? tr("Published") : tr("Draft")}</Status><ButtonLink href={`/pages/${p.slug}?draft=1`}>{tr("See the saved draft")}</ButtonLink>{p.on && <ButtonLink href={`/pages/${p.slug}`}>{tr("See the page")}</ButtonLink>}</>} /><Flash ok={ok} err={err} />
      <Designer initial={p.draft} kinds={PAGE_KINDS} stamp={p.v} {...d.choices} save={savePageBlocks.bind(null, p.id)} upload={uploadPicture.bind(null, p.id)} buttons={[{ intent: "draft", label: tr("Save draft") }, { intent: "publish", label: tr("Publish") }]} />
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <FormCard title={tr("Page settings")}><form action={savePageSettings} className="space-y-2"><input type="hidden" name="id" value={p.id} /><Field label={tr("Title")} name="title" defaultValue={p.title} required maxLength={80} />
          <fieldset className="space-y-0.5"><legend className="text-sm font-medium">{tr("Who sees it")}</legend>
            <label className="flex min-h-touch items-center gap-1.5 text-sm"><input type="radio" name="who" value="all" defaultChecked={!some} className="h-2 w-2" />{tr("Everyone who works here")}</label><label className="flex min-h-touch items-center gap-1.5 text-sm"><input type="radio" name="who" value="some" defaultChecked={some} className="h-2 w-2" />{tr("Only people with these roles:")}</label>
            <div className="grid pl-3 sm:grid-cols-2">{d.roles.map((r) => <label key={r.id} className="flex min-h-touch items-center gap-1.5 text-sm"><input type="checkbox" name="role" value={r.id} defaultChecked={p.role_ids.includes(r.id)} className="h-2 w-2" />{tr(r.name)}</label>)}</div></fieldset>
          <label className="flex min-h-touch items-center gap-1.5 text-sm"><input type="checkbox" name="in_menu" defaultChecked={p.in_menu} className="h-2 w-2" />{tr("Show it in the menu")}</label><Field label={tr("Place in the menu")} name="position" type="number" min={0} max={999} defaultValue={p.position} hint={tr("Lower numbers come first.")} /><SubmitButton>{tr("Save settings")}</SubmitButton></form></FormCard>
        <FormCard title={tr("Take down or delete")}>{p.on && <form action={takeDown}><input type="hidden" name="id" value={p.id} /><SubmitButton variant="secondary">{tr("Take the page down")}</SubmitButton></form>}
          <details><summary className="flex min-h-touch cursor-pointer items-center text-sm font-medium text-danger">{tr("Delete this page")}</summary><form action={deletePage} className="space-y-1"><input type="hidden" name="id" value={p.id} /><p className="text-sm">{tr("The page and its pictures go at once and can't be brought back.")}</p><SubmitButton variant="danger">{tr("Delete it now")}</SubmitButton></form></details></FormCard>
      </div>
    </>
  );
}
