import { loadLocale, tr } from "@/lib/t";
import Link from "next/link";
import { requireStaff } from "@/lib/platform";

export const dynamic = "force-dynamic";
export default async function PlatformLayout({ children }: { children: React.ReactNode }) {
  await loadLocale();
  const staff = await requireStaff();
  return (
    <div className="min-h-screen">
      <header className="border-b border-line bg-surface"><div className="mx-auto flex max-w-[90rem] flex-wrap items-center gap-3 px-3 py-1">
        <strong className="text-sm text-brand">{tr("Platform admin")}</strong>
        <nav aria-label={tr("Platform")} className="flex flex-wrap gap-1">{[["/platform", tr("Overview")], ["/platform/companies", tr("Companies")], ["/platform/invoices", tr("Invoices")], ["/platform/plans", tr("Plans")], ["/platform/offers", tr("Add-ons & codes")], ["/platform/support", tr("Support")], ["/platform/demos", tr("Demo requests")], ["/platform/news", tr("Updates & status")], ["/platform/forms", tr("Ready-made forms")], ["/platform/pages", tr("Public pages")], ["/platform/health", tr("Health")]].map(([h, l]) => <Link key={h} href={h!} className="inline-flex min-h-touch items-center rounded-md px-1.5 text-sm hover:bg-sunken">{l}</Link>)}</nav>
        <span className="ml-auto text-xs text-muted">{staff.user.email} · {staff.role.replace("_", " ")} · <Link className="text-brand" href="/">{tr("Back to your workspace")}</Link></span></div></header>
      <main className="mx-auto max-w-[90rem] p-3">{children}</main>
    </div>
  );
}
