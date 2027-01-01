import { tr } from "@/lib/t";
import Link from "next/link";
import { PrintButton } from "@/components/ui/PrintButton";

/** One printable document: a toolbar that isn't printed, then an A4-width page. The browser's print window saves it as a PDF. */
export function Sheet({ back, logo, from, title, number, facts, to, children }: { back: string; logo?: string | null; from: React.ReactNode; title: string; number: string; facts: [string, React.ReactNode][]; to: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-[50rem] p-2 print:max-w-none print:p-0">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-1 print:hidden"><Link href={back} className="inline-flex min-h-touch items-center text-sm font-medium text-brand">{tr("Back")}</Link><PrintButton /></div>
      <main className="rounded-lg border border-line bg-surface p-4 print:border-0 print:p-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="text-sm">{/* eslint-disable-next-line @next/next/no-img-element */}{logo && <img src={logo} alt="" className="mb-1 h-6 w-auto max-w-[14rem] object-contain" />}{from}</div>
          <div className="text-right"><h1 className="text-xl font-semibold">{title}</h1><p className="font-medium">{number}</p></div></div>
        <div className="mt-3 flex flex-wrap justify-between gap-3 text-sm"><div><p className="text-xs text-muted">{tr("To")}</p>{to}</div><dl className="space-y-0.5">{facts.map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-muted">{k}</dt><dd className="tabular-nums">{v}</dd></div>)}</dl></div>
        <div className="mt-3">{children}</div>
      </main>
    </div>
  );
}
export const Line = ({ label, value, strong }: { label: React.ReactNode; value: string; strong?: boolean }) => <div className={`flex justify-between gap-3 py-1 text-sm ${strong ? "border-t-2 border-ink text-base font-semibold" : "border-t border-line"}`}><dt>{label}</dt><dd className="num">{value}</dd></div>;
