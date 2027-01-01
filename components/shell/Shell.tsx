import { tr } from "@/lib/t";
import Link from "next/link";
import {
  Bell, BookOpen, Box, CheckSquare, ChartColumn, ClipboardCheck, Coins, CreditCard, GraduationCap, ListChecks, ListTodo, LayoutDashboard,
  LifeBuoy, Menu, Network, Search, ShieldCheck, ShoppingCart, Store, Users, Wrench, ChevronsUpDown, LogOut, UserCog, Rocket, Handshake, Plug, CalendarDays, SlidersHorizontal, Megaphone, MessageSquareText, Factory, Clock, type LucideIcon,
} from "lucide-react";
import { NAV } from "@/lib/nav";
import type { Ctx } from "@/lib/ctx";
import { signOut } from "@/app/(auth)/actions";
import { Density } from "@/components/ui/Density";
import { FavouriteLinks, FavouriteStar } from "@/components/shell/Favourites";
import { RecentLinks } from "@/components/shell/Recent";
import { isAcceptableBrand, softBrand } from "@/lib/design/contrast";
import { deleteSample } from "@/app/onboarding/actions";
import { leaveWorkspace } from "@/app/platform/support/actions";
import { fmtDateTime } from "@/lib/format";
import { LanguageSwitch } from "@/components/i18n/LanguageSwitch";

const ICONS: Record<string, LucideIcon> = {
  layout: LayoutDashboard, check: CheckSquare, list: ListTodo, ticks: ListChecks, clipboard: ClipboardCheck, book: BookOpen, life: LifeBuoy,
  store: Store, tree: Network, wrench: Wrench, users: Users, cap: GraduationCap, cart: ShoppingCart, coins: Coins, chart: ChartColumn, card: CreditCard, shield: ShieldCheck, box: Box, rocket: Rocket, handshake: Handshake, plug: Plug, calendar: CalendarDays, sliders: SlidersHorizontal, megaphone: Megaphone, message: MessageSquareText, factory: Factory, clock: Clock,
};

function NavList({ ctx }: { ctx: Ctx }) {
  const groups = NAV.map((g) => ({
    ...g, items: g.items.filter((i) => (ctx.has(i.action ?? "view", i.resource) || (!!i.or && ctx.has("view", i.or))) && (!i.module || ctx.modules.includes(i.module))),
  })).filter((g) => g.items.length > 0);
  if (ctx.recordTypes.length > 0 && ctx.has("view", "records")) groups.splice(Math.min(groups.length, 5), 0, { label: tr("Records"), items: ctx.recordTypes.map((r) => ({ label: r.plural, href: `/records/${r.slug}`, resource: "records" as const, icon: "ticks" })) });
  const named = new Set([...ctx.recordTypes.map((r) => `/records/${r.slug}`), ...ctx.pages.map((p) => `/pages/${p.slug}`)]);   // the company's own words, never translated
  if (ctx.pages.length > 0) groups.splice(1, 0, { label: tr("Your pages"), items: ctx.pages.map((p) => ({ label: p.title, href: `/pages/${p.slug}`, resource: "records" as const, icon: "book" })) });
  // Outside people see their portal and only the few screens their role allows.
  if (ctx.externalKind) {
    const allowed = ctx.externalKind === "contractor" ? ["/tasks"] : ctx.externalKind === "auditor" ? ["/inspections", "/tasks"] : [];
    const extra = groups.flatMap((g) => g.items).filter((i) => allowed.includes(i.href));
    return (
      <nav aria-label={tr("Main")} className="space-y-3"><ul>{[{ label: tr("My portal"), href: "/portal", icon: "layout" }, ...extra].map((i) => { const Icon = ICONS[i.icon] ?? LayoutDashboard;
        return <li key={i.href}><Link href={i.href} className="flex min-h-touch items-center gap-1.5 rounded-md px-1.5 text-sm text-ink hover:bg-sunken"><Icon aria-hidden size={16} className="text-muted" />{tr(i.label)}</Link></li>; })}</ul></nav>
    );
  }
  return (
    <nav aria-label={tr("Main")} className="space-y-3">
      {groups.map((g) => (
        <div key={g.label}>
          <p className="px-1 pb-0.5 text-xs font-semibold uppercase tracking-wide text-muted">{tr(g.label)}</p>
          <ul>
            {g.items.map((i) => {
              const Icon = ICONS[i.icon] ?? LayoutDashboard;
              return (
                <li key={i.href}>
                  <Link href={i.href} className="flex min-h-touch items-center gap-1.5 rounded-md px-1.5 text-sm text-ink hover:bg-sunken">
                    <Icon aria-hidden size={16} className="text-muted" />{(i.term && ctx.terms[i.term]?.plural) || (named.has(i.href) ? i.label : tr(i.label))}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

const STATUS_BANNER: Record<string, { tone: string; text: string }> = {
  trial: { tone: "bg-info-bg text-info", text: "You're on a free trial." },
  past_due: { tone: "bg-warn-bg text-warn", text: "A payment is overdue. Pay the open invoice to avoid your workspace becoming read-only." },
  suspended: { tone: "bg-danger-bg text-danger", text: "This workspace is read-only until the open invoice is paid. Your data is safe and can be exported." },
  closing: { tone: "bg-warn-bg text-warn", text: "This company is being closed. Export what you need." },
};

export async function Shell({ ctx, children }: { ctx: Ctx; children: React.ReactNode }) {
 
  const colour = ctx.branding.colour && isAcceptableBrand(ctx.branding.colour) ? ctx.branding.colour : null;
  // eslint-disable-next-line @next/next/no-img-element
  const logo = ctx.branding.logo ? <img src={`/api/logo/${ctx.companyId}?v=${ctx.branding.logo}`} alt="" className="h-4 w-auto max-w-[8rem] shrink-0 object-contain" /> : null;
  const banner = ctx.company.isSample ? undefined : STATUS_BANNER[ctx.company.status];
  const scope = ctx.membership.scope;
  const scoped = [scope.branchIds, scope.regionIds, scope.brandIds].some((a) => a && a.length > 0);
  return (
    <div className="flex min-h-screen" style={colour ? ({ "--brand": colour, "--brand-soft": softBrand(colour) } as React.CSSProperties) : undefined}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-surface focus:p-2">{tr("Skip to content")}</a>
      <aside aria-label={tr("Primary")} className="hidden w-[15rem] shrink-0 border-r border-line bg-surface lg:block">
        <div className="sticky top-0 flex h-screen flex-col overflow-y-auto p-2">
          {logo && <div className="mb-1.5 px-0.5">{logo}</div>}
          <Link href="/workspaces" className="mb-3 flex min-h-touch items-center justify-between gap-1 rounded-md border border-line bg-canvas px-2 hover:bg-sunken" title={tr("Switch workspace")}>
            <span className="min-w-0"><span className="block text-xs text-muted">{tr("Workspace")}</span><span className="block truncate text-sm font-semibold">{ctx.company.name}</span></span>
            <span className="sr-only">{tr(", switch workspace")}</span><ChevronsUpDown aria-hidden size={16} className="shrink-0 text-muted" />
          </Link>
          {!ctx.externalKind && <FavouriteLinks items={ctx.favourites} />}{!ctx.externalKind && !ctx.supportUntil && <RecentLinks who={`${ctx.companyId}:${ctx.user.id}`} remember />}
          <NavList ctx={ctx} />
          <div className="mt-auto space-y-0.5 border-t border-line pt-2">
            {ctx.isPlatformStaff && <Link href="/platform" className="flex min-h-touch items-center gap-1.5 rounded-md px-1.5 text-sm font-medium text-brand hover:bg-sunken"><UserCog aria-hidden size={16} />{tr("Platform admin")}</Link>}
            {!ctx.externalKind && !ctx.supportUntil && <Link href="/support" className="flex min-h-touch items-center gap-1.5 rounded-md px-1.5 text-sm hover:bg-sunken"><LifeBuoy aria-hidden size={16} className="text-muted" />{tr("Get help")}</Link>}
            <Link href="/account" className="block truncate px-1.5 py-0.5 text-xs text-muted hover:underline">{ctx.user.displayName || ctx.user.email}</Link>
            <div className="px-0.5"><LanguageSwitch next="/" /></div>
            <form action={signOut}><button className="flex min-h-touch w-full items-center gap-1.5 rounded-md px-1.5 text-sm hover:bg-sunken"><LogOut aria-hidden size={16} className="text-muted" />{tr("Sign out")}</button></form>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="sticky top-0 z-10 flex min-h-[3.5rem] items-center gap-2 border-b border-line bg-surface px-2 lg:px-3">
          <details className="relative lg:hidden">
            <summary aria-label={tr("Open menu")} className="flex min-h-touch min-w-touch cursor-pointer list-none items-center justify-center rounded-md hover:bg-sunken"><Menu aria-hidden size={20} /></summary>
            <div className="absolute left-0 top-full z-20 max-h-[80vh] w-[16rem] overflow-y-auto rounded-lg border border-line bg-surface p-2 shadow-overlay">
              <p className="mb-1 truncate px-1 text-sm font-semibold">{ctx.company.name}</p>
              {!ctx.externalKind && <FavouriteLinks items={ctx.favourites} />}{!ctx.externalKind && !ctx.supportUntil && <RecentLinks who={`${ctx.companyId}:${ctx.user.id}`} />}
              <NavList ctx={ctx} />
              <div className="mt-2 border-t border-line pt-1">
                <Link href="/workspaces" className="flex min-h-touch items-center rounded-md px-1.5 text-sm hover:bg-sunken">{tr("Switch workspace")}</Link>
                {!ctx.externalKind && !ctx.supportUntil && <Link href="/support" className="flex min-h-touch items-center rounded-md px-1.5 text-sm hover:bg-sunken">{tr("Get help")}</Link>}
                <Link href="/account" className="flex min-h-touch items-center rounded-md px-1.5 text-sm hover:bg-sunken">{tr("Your account")}</Link>
                <form action={signOut}><button className="flex min-h-touch w-full items-center rounded-md px-1.5 text-sm hover:bg-sunken">{tr("Sign out")}</button></form>
              </div>
            </div>
          </details>
          <p className="min-w-0 truncate text-sm font-semibold lg:hidden">{ctx.company.name}</p>
          <form role="search" action="/search" className="relative hidden max-w-form flex-1 sm:block">
            <label htmlFor="global-search" className="sr-only">{tr("Search branches, tasks, tickets and documents")}</label>
            <Search aria-hidden size={16} className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 text-muted" />
            <input id="global-search" name="q" placeholder={tr("Search branches, tasks, tickets, documents")} className="min-h-touch w-full rounded-md border border-line bg-canvas pl-4 pr-1.5 text-sm placeholder:text-muted" />
          </form>
          <div className="ml-auto flex items-center gap-1.5">
            {!ctx.externalKind && !ctx.supportUntil && <FavouriteStar items={ctx.favourites} />}
            <Density />
            <span title={tr("What you can see is limited to this scope")} className="hidden rounded-full border border-line bg-canvas px-1.5 py-0.5 text-xs text-muted md:inline">
              {tr("Scope: {0}", scoped ? tr("limited to your assignment") : tr("whole company"))}
            </span>
            <Link href="/notifications" aria-label={tr("Notifications, {0} unread", ctx.unread)} className="relative inline-flex min-h-touch min-w-touch items-center justify-center rounded-md hover:bg-sunken">
              <Bell aria-hidden size={18} />
              {ctx.unread > 0 && <span className="absolute right-1 top-1 rounded-full bg-brand px-1 text-[10px] font-semibold leading-4 text-white">{ctx.unread > 9 ? "9+" : ctx.unread}</span>}
            </Link>
          </div>
        </div>
        {ctx.supportUntil && <div role="status" className="flex flex-wrap items-center gap-2 bg-warn-bg px-3 py-0.5 text-sm text-warn"><span>{tr("You are looking at a customer's workspace, read only, until {0}.", fmtDateTime(ctx.supportUntil))}</span><form action={leaveWorkspace}><button className="min-h-touch font-semibold underline">{tr("Leave")}</button></form></div>}
        {ctx.company.isSample && !ctx.supportUntil && <div role="status" className="flex flex-wrap items-center gap-x-2 bg-info-bg px-3 py-0.5 text-sm text-info"><span>{tr("Sample workspace with made-up data, only yours and never invoiced.")}</span>
          <Link href="/onboarding" className="inline-flex min-h-touch items-center font-semibold underline">{tr("Create your own workspace")}</Link>
          <details><summary className="flex min-h-touch cursor-pointer items-center font-semibold underline">{tr("Delete the sample")}</summary><form action={deleteSample} className="pb-1"><input type="hidden" name="id" value={ctx.companyId} /><span>{tr("Everything in it goes at once and can't be brought back.")} </span><button className="min-h-touch font-semibold underline">{tr("Delete it now")}</button></form></details></div>}
        {banner && !ctx.supportUntil && <div role="status" className={`px-3 py-1 text-sm ${banner.tone}`}>{tr(banner.text)} <Link href="/billing" className="font-semibold underline">{tr("Plan & billing")}</Link></div>}
        <main id="main" className="mx-auto w-full max-w-[90rem] flex-1 p-2 pb-8 lg:p-3 lg:pb-8">{children}</main>
      </div>
    </div>
  );
}
