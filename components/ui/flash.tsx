import { tr, trMessage } from "@/lib/t";
import { Alert } from "@/components/ui";

/** Shows the outcome of the last action: what happened and what was saved (or not). */
export function Flash({ ok, err }: { ok?: string; err?: string }) {
  if (!ok && !err) return null;
  return (
    <div className="mb-2 max-w-prose">
      {err ? <Alert tone="danger" title={tr("That didn't go through")}>{trMessage(err)} {tr("Nothing was saved.")}</Alert> : <Alert tone="ok" title={trMessage(ok!)} />}
    </div>
  );
}
export type Flashable = { ok?: string; err?: string };

export function NoAccess({ what }: { what: string }) {
  return (
    <div role="alert" className="mx-auto mt-6 max-w-form rounded-lg border border-line bg-surface p-4 text-center">
      <h1 className="text-lg font-semibold">{tr("You don't have access to {0}", what)}</h1>
      <p className="mt-0.5 text-sm text-muted">{tr("Your role doesn't include it. Ask a company administrator if you need it.")}</p>
    </div>
  );
}
export function PlanGate({ module }: { module: string }) {
  return (
    <div role="status" className="mx-auto mt-6 max-w-form rounded-lg border border-dashed border-line-strong bg-surface p-4 text-center">
      <h1 className="text-lg font-semibold">{tr("{0} isn't on your plan", module)}</h1>
      <p className="mt-0.5 text-sm text-muted">{tr("Your existing data is safe. Upgrade your plan to use this module.")}</p>
      <a href="/billing" className="mt-2 inline-flex min-h-touch items-center rounded-md bg-brand px-3 text-sm font-medium text-white">{tr("See plans")}</a>
    </div>
  );
}
/** In the plan, but the company switched it off. */
export function ModuleOff({ module, canTurnOn }: { module: string; canTurnOn: boolean }) {
  return (
    <div role="status" className="mx-auto mt-6 max-w-form rounded-lg border border-dashed border-line-strong bg-surface p-4 text-center">
      <h1 className="text-lg font-semibold">{tr("Your company has switched off {0}", module)}</h1>
      <p className="mt-0.5 text-sm text-muted">{tr("Nothing was deleted. It all comes back when the module is switched on again.")}</p>
      {canTurnOn && <a href="/studio/settings" className="mt-2 inline-flex min-h-touch items-center rounded-md bg-brand px-3 text-sm font-medium text-white">{tr("Choose modules")}</a>}
    </div>
  );
}

export function ReadOnly() {
  return (
    <div role="status" className="mx-auto mt-6 max-w-form rounded-lg border border-line bg-surface p-4 text-center">
      <h1 className="text-lg font-semibold">{tr("This workspace is read-only")}</h1>
      <p className="mt-0.5 text-sm text-muted">{tr("There's an unpaid invoice. Nothing was lost: everything is still here to view and export. Pay the invoice and editing resumes straight away.")}</p>
      <a href="/billing" className="mt-2 inline-flex min-h-touch items-center rounded-md bg-brand px-3 text-sm font-medium text-white">{tr("Go to plan & billing")}</a>
    </div>
  );
}
