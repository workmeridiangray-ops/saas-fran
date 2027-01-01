import { tr } from "@/lib/t";
import Link from "next/link";
import { ButtonLink } from "@/components/ui";
import { Drawer } from "@/components/ui/Drawer";

export const PeekLink = ({ href, name }: { href: string; name: string }) => <Link href={href} scroll={false} className="ml-1 inline-flex min-h-touch items-center px-0.5 text-xs text-muted underline hover:text-ink">{tr("Preview")}<span className="sr-only"> {name}</span></Link>;
/** A quick look beside the list. Its address can be shared, and the list stays where it was. */
export function Peek({ title, close, open, facts, children }: { title: string; close: string; open: string; facts: [string, React.ReactNode][]; children: React.ReactNode }) {
  return <Drawer label={title} close={close}>
    <h2 tabIndex={-1} className="pr-6 text-lg font-semibold outline-none">{title}</h2>
    <dl className="my-2 space-y-1 text-sm">{facts.map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-muted">{k}</dt><dd className="text-right">{v}</dd></div>)}</dl>
    {children}<div className="mt-3"><ButtonLink href={open} variant="primary">{tr("Open full page")}</ButtonLink></div></Drawer>;
}
