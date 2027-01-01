import { tr } from "@/lib/t";
import { fmtDateTime } from "@/lib/format";

export interface ThreadMessage { id: string; from_staff: boolean; body: string; created_at: string; author: string }
/** The same conversation for both sides, so neither sees something the other doesn't. */
export function SupportThread({ messages, zone }: { messages: ThreadMessage[]; zone?: string }) {
  return <ol className="space-y-2">{messages.map((m) => <li key={m.id} className={`rounded-lg border border-line p-2 ${m.from_staff ? "bg-brand-soft" : "bg-surface"}`}><p className="text-xs text-muted"><span className="font-semibold text-ink">{m.author}</span>{m.from_staff && ` · ${tr("Support")}`} · {fmtDateTime(m.created_at, zone)}</p><p className="mt-0.5 whitespace-pre-line break-words text-sm">{m.body}</p></li>)}</ol>;
}
