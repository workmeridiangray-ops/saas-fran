import type { Db } from "@/lib/db";
import type { Ctx } from "@/lib/ctx";
import type { Known } from "@/lib/rules/layout";
import { PAGE_KINDS } from "@/lib/rules/layout";
import { DATASETS } from "@/lib/rules/report-builder";
import { titleCase } from "@/lib/format";
import { tr } from "@/lib/t";

/** Where the rows behind a number or a list live in the app, for the ones that have a screen of their own. */
export const screenOf = (dataset: string) => dataset.startsWith("record:") ? `/records/${dataset.slice(7)}` : ["tasks", "tickets", "branches"].includes(dataset) ? `/${dataset}` : null;
export const resourceOf = (dataset: string) => (dataset.startsWith("record:") ? "records" : DATASETS[dataset]?.resource) ?? null;

/** What a page's blocks can be about: this company's reports, record types and pictures, named for the editor. */
export async function pageChoices(db: Db, ctx: Ctx, pageId: string) {
  const types = await db.q<{ slug: string; plural: string; statuses: string[] }>("select slug, plural, statuses from record_types where company_id = $1 and not archived order by plural", [ctx.companyId]);
  const own = types.map((t) => ({ value: `record:${t.slug}`, label: t.plural, statuses: t.statuses.map((s) => ({ value: s, label: s })) }));
  const built = Object.entries(DATASETS).map(([k, d]) => ({ value: k, label: tr(d.label), statuses: d.statuses.map((s) => ({ value: s, label: tr(titleCase(s)) })) }));
  return { datasets: [...built, ...own], lists: [...built.filter((b) => b.value === "tasks" || b.value === "tickets"), ...own],
    reports: await db.q<{ value: string; label: string }>("select id::text value, name label from custom_reports where company_id = $1 order by name", [ctx.companyId]),
    pictures: await db.q<{ value: string; label: string }>("select id::text value, filename label from attachments where subject_table = 'company_pages' and subject_id = $1 order by created_at desc", [pageId]) };
}
export const knownFor = (c: Awaited<ReturnType<typeof pageChoices>>): Known => { const v = (x: { value: string }[]) => x.map((y) => y.value); return { kinds: PAGE_KINDS, reports: v(c.reports), datasets: v(c.datasets), lists: v(c.lists), files: v(c.pictures) }; };
