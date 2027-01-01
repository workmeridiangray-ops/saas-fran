import { loadLocale, tr } from "@/lib/t";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { PageBlocks } from "@/components/studio/PageBlocks";
import { ButtonLink, PageHeader } from "@/components/ui";
import type { Block } from "@/lib/rules/layout";

/** One of the company's own pages. The database decides who may read it. */
export default async function CompanyPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ draft?: string }> }) {
  await loadLocale(); const ctx = await requireCtx(), { slug } = await params, draft = (await searchParams).draft === "1" && ctx.has("configure", "studio"); if (ctx.externalKind) notFound();
  const p = await asUser(ctx.user.id, (db) => db.one<{ id: string; title: string; blocks: Block[] | null }>(`select id, title, ${draft ? "draft" : "live"} blocks from company_pages where company_id = $1 and slug = $2`, [ctx.companyId, slug])); if (!p?.blocks) notFound();
  return (
    <>
      <PageHeader title={p.title} actions={ctx.has("configure", "studio") ? <ButtonLink href={`/studio/pages/${p.id}`}>{tr("Design this page")}</ButtonLink> : undefined} />
      {draft && <p role="status" className="mb-2 rounded-md bg-info-bg p-1.5 text-sm text-info">{tr("This is your saved draft. Only people who can change the configuration see it.")} <Link href={`/studio/pages/${p.id}`} className="font-medium underline">{tr("Back to the designer")}</Link></p>}
      {p.blocks.length === 0 ? <p className="text-sm text-muted">{tr("This page is empty.")}</p> : <PageBlocks blocks={p.blocks} ctx={ctx} />}
    </>
  );
}
