import { loadLocale, pageTitle, tr } from "@/lib/t";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { ButtonLink, PageHeader } from "@/components/ui";
import { FormCard } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { color } from "@/lib/design/tokens";
import { saveBranding } from "./actions";

export const generateMetadata = pageTitle("Logo and colour");

export default async function Branding({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "organisation", { action: "configure", what: tr("company settings") }); if (denied) return denied;
  const { ok, err } = await searchParams, { colour, logo } = ctx.branding;
  return (
    <>
      <PageHeader title={tr("Logo and colour")} description={tr("Shown to everyone in your company. The colour is used for buttons, links and selected items.")} actions={<ButtonLink href="/organisation">{tr("Organisation")}</ButtonLink>} />
      <Flash ok={ok} err={err} />
      <FormCard><form action={saveBranding} encType="multipart/form-data" className="space-y-2">
        <div><label htmlFor="logo" className="mb-0.5 block text-sm font-medium">{tr("Logo")}</label>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {logo && <div className="mb-1 space-y-0.5"><img src={`/api/logo/${ctx.companyId}?v=${logo}`} alt={tr("Your current logo")} className="h-6 w-auto max-w-full rounded-md border border-line bg-surface object-contain p-0.5" /><label className="flex min-h-touch items-center gap-1 text-sm"><input type="checkbox" name="remove" /> {tr("Remove the logo")}</label></div>}
          <input id="logo" type="file" name="logo" accept=".png,.jpg,.jpeg,.webp" className="min-h-touch w-full text-sm" /><p className="text-xs text-muted">{tr("PNG, JPG or WebP, up to 512 KB. A wide logo on a plain background works best.")}</p></div>
        <div className="group"><label className="flex min-h-touch items-center gap-1 text-sm font-medium"><input type="checkbox" name="own" defaultChecked={!!colour} /> {tr("Use our own colour")}</label>
          <div className="hidden group-has-[[name=own]:checked]:block"><label htmlFor="colour" className="mb-0.5 block text-sm">{tr("Colour")}</label><input id="colour" type="color" name="colour" defaultValue={(colour ?? color.brand).toLowerCase()} className="h-[2.75rem] w-[6rem] cursor-pointer rounded-md border border-line-strong bg-surface p-0.5" /><p className="text-xs text-muted">{tr("Pick a fairly dark colour, so white text on it can be read.")}</p></div></div>
        <SubmitButton>{tr("Save")}</SubmitButton></form></FormCard>
    </>
  );
}
