import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { Panel } from "@/components/ui";

export const generateMetadata = pageTitle("Works with");

/** What it connects to, and how. Only what exists: no logos of products nobody has tested. */
export default async function WorksWith() {
  await loadLocale();
  const ways: [string, string, string][] = [
    [tr("Tills and point of sale"), tr("Any system that can save its daily totals as a CSV file. You check the rows before they are saved."), tr("File, when you choose")],
    [tr("Accounting"), tr("Sales, royalties, credit notes and supplier invoices as balanced journal lines with your own account codes."), tr("File, when you choose")],
    [tr("Spreadsheets"), tr("Bring in branches, people, suppliers, items, stock counts and past sales. Download any report, or have it emailed on a schedule."), tr("File or email")],
    [tr("Single sign-on"), tr("Any identity provider that supports OpenID Connect. People sign in with the account they already have at work."), tr("Live")],
    [tr("Your own software"), tr("An API to read branches, tasks, tickets and purchase requests, and to take in data from time clocks and printers, with keys you can limit and withdraw."), tr("Live")],
    [tr("Automation tools"), tr("Signed webhooks when something happens, such as a new ticket or an issued statement. Failed deliveries are tried again."), tr("Live")],
    [tr("Email and printing"), tr("Invitations, reminders and reports by email. Orders, statements and invoices print or save as PDF from the browser."), tr("Built in")],
  ];
  return (
    <div><h1 className="text-2xl font-semibold">{tr("Works with what you already use")}</h1><p className="mt-1 max-w-prose text-base text-muted">{tr("There are no ready-made connectors for particular tills or accounting packages. They connect through files, the API or webhooks, listed here with how fresh each one is.")}</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">{ways.map(([name, what, how]) => <Panel key={name} title={name}><p className="text-sm">{what}</p><p className="mt-0.5 text-xs text-muted">{how}</p></Panel>)}</div>
      <p className="mt-3 text-sm">{tr("Need something else?")} <Link href="/demo" className="font-medium text-brand underline">{tr("Ask us")}</Link></p></div>
  );
}
