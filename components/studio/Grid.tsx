import type { CSSProperties } from "react";
import { parseProse } from "@/lib/rules/prose";
import { place, type Block } from "@/lib/rules/layout";

/** One column in reading order on a phone; the designed 12-column grid from tablet size up. */
export const GRID = "grid grid-cols-12 gap-2", CELL = "col-span-12 min-w-0 md:[grid-column:var(--c)] md:[grid-row:var(--r)]";
export function cells(blocks: Block[]): CSSProperties[] { return place(blocks).map((p, i) => ({ "--c": `${p.start} / span ${blocks[i]!.w}`, "--r": p.row }) as CSSProperties); }

/** Plain text with "# headings" and "- lists", shown as such. Never HTML. */
export function Prose({ text, className = "space-y-1.5 text-sm" }: { text: string; className?: string }) {
  return <div className={className}>{parseProse(text).map((b, i) => b.kind === "h" ? <h3 key={i} className="pt-1 text-base font-semibold">{b.text}</h3> : b.kind === "ul" ? <ul key={i} className="list-disc space-y-0.5 pl-3">{b.items.map((x, n) => <li key={n}>{x}</li>)}</ul> : <p key={i} className="whitespace-pre-line">{b.text}</p>)}</div>;
}
/** The blocks that look the same everywhere: a heading, text or a line. */
export function Plain({ b }: { b: Block }) {
  return b.kind === "heading" ? <h2 className="text-lg font-semibold">{b.text}</h2> : b.kind === "text" ? <Prose text={b.text ?? ""} /> : b.kind === "line" ? <hr className="my-1 border-line-strong" /> : null;
}
