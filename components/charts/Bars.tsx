/**
 * One measure across groups, drawn on the server. Categories are horizontal bars, longest first; months are columns in time order.
 * One colour, because there is one series; every bar carries its own number, and the same figures are in the table beside it.
 */
export function Bars({ title, rows, time, format }: { title: string; rows: { label: string; value: number }[]; time: boolean; format: (n: number) => string }) {
  const max = Math.max(...rows.map((r) => r.value), 0), min = Math.min(...rows.map((r) => r.value), 0), span = max - min || 1, pct = (v: number) => (Math.abs(v) / span) * 100;
  if (time && rows.length > 1 && min === 0) return (
    <figure><figcaption className="mb-2 text-sm font-medium">{title}</figcaption>
      <div role="img" aria-label={`${title}. ${rows.map((r) => `${r.label}: ${format(r.value)}`).join("; ")}`} className="flex h-[14rem] items-stretch gap-1 overflow-x-auto">
        {rows.map((r) => <div key={r.label} title={`${r.label}: ${format(r.value)}`} className="group flex min-w-[3.5rem] flex-1 flex-col items-center"><div className="flex w-full flex-1 flex-col items-center justify-end border-b border-line"><span className="text-xs tabular-nums">{format(r.value)}</span><span className="mt-0.5 w-[1.5rem] rounded-t-[4px] bg-brand group-hover:opacity-80" style={{ height: `${pct(r.value) * 0.85}%` }} /></div><span className="mt-0.5 text-xs text-muted">{r.label}</span></div>)}
      </div></figure>);
  const zero = (Math.abs(min) / span) * 100;
  return (
    <figure><figcaption className="mb-2 text-sm font-medium">{title}</figcaption>
      <div role="img" aria-label={`${title}. ${rows.map((r) => `${r.label}: ${format(r.value)}`).join("; ")}`} className="space-y-1">
        {rows.map((r) => <div key={r.label} title={`${r.label}: ${format(r.value)}`} className="group grid grid-cols-[minmax(6rem,30%)_1fr_5.5rem] items-center gap-1 text-sm"><span className="truncate text-right">{r.label}</span>
          <span className="relative h-[1.25rem]"><span className={`absolute inset-y-0 bg-brand group-hover:opacity-80 ${r.value < 0 ? "rounded-l-[4px]" : "rounded-r-[4px]"}`} style={{ left: `${r.value < 0 ? zero - pct(r.value) : zero}%`, width: `${pct(r.value)}%` }} /><span className="absolute inset-y-0 border-l border-line-strong" style={{ left: `${zero}%` }} /></span>
          <span className="text-right tabular-nums">{format(r.value)}</span></div>)}
      </div></figure>);
}
