import { loadLocale, pageTitle, tr } from "@/lib/t";

export const generateMetadata = pageTitle("Help");

export default async function Help() {
  await loadLocale();
  const topics: [string, string, string[]][] = [
    ["start", tr("Set up your company"), [tr("Create an account, confirm your email and name your company."), tr("Add branches one at a time, or import a list from a spreadsheet: Branches, then Import."), tr("Invite people from People & access. Give each one a role, and limit them to their branches if you need to."), tr("Look at the approval rules. They decide who has to agree to a purchase.")]],
    ["daily", tr("Plan the daily work"), [tr("Use a checklist for opening and closing routines, and a task for a single job."), tr("For work that comes round again, go to Tasks, then Repeating tasks."), tr("Overdue work shows first on everyone's home page.")]],
    ["inspect", tr("Inspect a branch"), [tr("Choose a template, score each item and add a note or photo where something is wrong."), tr("Each problem becomes a finding with someone to fix it and a date. A different person checks the fix."), tr("No signal? Keep going. Your answers are saved on the device and sent when you're back online.")]],
    ["buy", tr("Buy something"), [tr("Add the supplier and its items once, or import them."), tr("Raise a requisition. When it's approved, turn it into an order and record what arrives.")]],
    ["access", tr("Can't get in?"), [tr("Forgot your password? Choose Forgot password on the sign-in page and we email you a link."), tr("Lost the phone with your two-factor app? Use one of the recovery codes you saved."), tr("If an invitation has expired, ask whoever invited you to send a new one.")]],
  ];
  return (
    <div className="max-w-prose"><h1 className="text-2xl font-semibold">{tr("Help")}</h1>
      <nav aria-label={tr("Topics")} className="mt-1.5"><ul className="text-sm">{topics.map(([id, title]) => <li key={id}><a href={`#${id}`} className="inline-flex min-h-touch items-center font-medium text-brand">{title}</a></li>)}</ul></nav>
      {topics.map(([id, title, steps]) => <section key={id} id={id} className="mt-3 border-t border-line pt-3"><h2 className="text-xl font-semibold">{title}</h2><ul className="mt-1 list-disc space-y-1 pl-3 text-sm">{steps.map((s) => <li key={s}>{s}</li>)}</ul></section>)}
    </div>
  );
}
