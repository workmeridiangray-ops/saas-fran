import { bySection, type FieldDef } from "./studio";

/** The page designer's rules. Pure: used by the editor in the browser, by the save on the server and by the screens themselves. */
export const COLS = 12, MIN_W = 2, MAX_BLOCKS = 60, MAX_DATA = 12;
export const PAGE_KINDS = ["heading", "text", "picture", "links", "number", "report", "list", "line"] as const;
export const RECORD_KINDS = ["heading", "text", "line"] as const;              // plus the record's own fields, which are always there
export type BlockKind = (typeof PAGE_KINDS)[number] | "field";
export interface PageLink { label: string; href: string }
/** `w` is how many of the 12 columns it takes, `gap` how many it leaves empty before it. On a phone every block is full width, in the same order. */
export interface Block {
  id: string; kind: BlockKind; w: number; gap: number; text?: string; field?: string; file?: string; alt?: string; label?: string; links?: PageLink[];
  dataset?: string; status?: string; report?: string; show?: "chart" | "table"; n?: number;
}
export const KIND_NAME: Record<BlockKind, string> = { heading: "Heading", text: "Text", picture: "Picture", links: "Links", number: "Number", report: "Report", list: "List", line: "Line", field: "Field" };
export class LayoutError extends Error {}

export interface Placed { row: number; start: number }
/** Where each block lands: left to right, starting a new row when the next one doesn't fit. */
export function place(blocks: Pick<Block, "w" | "gap">[]): Placed[] {
  let row = 1, used = 0;
  return blocks.map((b) => { if (used + b.gap + b.w > COLS) { row++; used = 0; } const start = used + b.gap + 1; used += b.gap + b.w; return { row, start }; });
}
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const change = (blocks: Block[], id: string, f: (b: Block) => Block) => blocks.map((b) => (b.id === id ? f(b) : b));
export const resize = (blocks: Block[], id: string, w: number) => change(blocks, id, (b) => { const to = clamp(Math.round(w), MIN_W, COLS); return { ...b, w: to, gap: Math.min(b.gap, COLS - to) }; });
export const indent = (blocks: Block[], id: string, gap: number) => change(blocks, id, (b) => ({ ...b, gap: clamp(Math.round(gap), 0, COLS - b.w) }));
/** Put a block at a place in the order and, if a column is given, as near to starting there as its row allows. */
export function moveTo(blocks: Block[], id: string, index: number, col?: number): Block[] {
  const b = blocks.find((x) => x.id === id); if (!b) return blocks;
  const rest = blocks.filter((x) => x.id !== id), at = clamp(index, 0, rest.length), out = [...rest.slice(0, at), col === undefined ? b : { ...b, gap: 0 }, ...rest.slice(at)];
  if (col === undefined) return out;
  const start = place(out)[at]!.start; return indent(out, id, Math.min(col - start, COLS - b.w - (start - 1)));
}

/** A link may go to a screen in this app, a secure website, an email address or a phone number. */
export const isSafeHref = (h: string) => h.length <= 500 && !/[\s\\\u0000-\u001f]/.test(h) && (/^\/(?!\/)/.test(h) || /^https:\/\/[^/@]+(\/|$|\?|#)/i.test(h) || /^mailto:[^@]+@[^@]+$/i.test(h) || /^tel:\+?[\d()-]{3,}$/i.test(h));

export interface Known { kinds: readonly string[]; fields?: string[]; reports?: string[]; datasets?: string[]; lists?: string[]; files?: string[] }
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\u0000/g, "").slice(0, max) : "");
/** Read blocks sent by the editor. Keeps only what each kind uses, and refuses anything that points outside what this company has. */
export function parseBlocks(json: string, known: Known): Block[] {
  let raw: unknown; try { raw = JSON.parse(json); } catch { throw new LayoutError("The page couldn't be read. Reload it and try again."); }
  if (!Array.isArray(raw)) throw new LayoutError("The page couldn't be read. Reload it and try again.");
  if (raw.length > MAX_BLOCKS) throw new LayoutError(`A page can have ${MAX_BLOCKS} blocks at most.`);
  const seen = new Set<string>(), among = (v: unknown, list: string[] | undefined) => { const s = text(v, 200); if (s && !list?.includes(s)) throw new LayoutError("A block uses something that no longer exists. Choose again in that block."); return s; };
  const out = raw.map((x: Record<string, unknown>, i): Block => {
    const kind = x?.kind as BlockKind; if (!known.kinds.includes(kind)) throw new LayoutError("The page couldn't be read. Reload it and try again.");
    const w = clamp(Math.round(Number(x.w)) || COLS, MIN_W, COLS), gap = clamp(Math.round(Number(x.gap)) || 0, 0, COLS - w); let id = text(x.id, 20).replace(/[^a-z0-9]/gi, "") || `b${i}`; while (seen.has(id)) id += "x"; seen.add(id);
    const b: Block = { id, kind, w, gap };
    if (kind === "heading") b.text = text(x.text, 120).trim();
    if (kind === "text") b.text = text(x.text, 5000);
    if (kind === "field") b.field = among(x.field, known.fields);
    if (kind === "picture") { b.file = among(x.file, known.files); b.alt = text(x.alt, 200).trim(); }
    if (kind === "links") { b.label = text(x.label, 80).trim(); b.links = (Array.isArray(x.links) ? x.links : []).slice(0, 12).map((l) => ({ label: text(l?.label, 80).trim(), href: text(l?.href, 500).trim() })); if (b.links.some((l) => l.href && !isSafeHref(l.href))) throw new LayoutError("A link must start with https://, or with / for a screen in this app."); }
    if (kind === "number" || kind === "list") { b.label = text(x.label, 80).trim(); b.dataset = among(x.dataset, kind === "list" ? known.lists : known.datasets); b.status = text(x.status, 60) || undefined; }
    if (kind === "list") b.n = clamp(Math.round(Number(x.n)) || 5, 1, 20);
    if (kind === "report") { b.report = among(x.report, known.reports); b.show = x.show === "table" ? "table" : "chart"; }
    return b;
  });
  if (out.filter((b) => ["number", "list", "report"].includes(b.kind)).length > MAX_DATA) throw new LayoutError(`A page can show ${MAX_DATA} numbers, lists and reports at most.`);
  return out;
}
/** What still has to be filled in before other people see it. A draft may be half done. */
export function unfinished(blocks: Block[]): string | null {
  for (const b of blocks) {
    if (b.kind === "heading" && !b.text) return "Write something in every heading, or remove it.";
    if (b.kind === "text" && !b.text?.trim()) return "Write something in every text block, or remove it.";
    if (b.kind === "picture" && !b.file) return "Choose a picture for every picture block, or remove it.";
    if (b.kind === "picture" && !b.alt) return "Describe every picture, for people who can't see it.";
    if (b.kind === "links" && (!b.links?.length || b.links.some((l) => !l.label || !l.href))) return "Give every link a name and an address.";
    if (b.kind === "report" && !b.report) return "Choose a report for every report block, or remove it.";
    if ((b.kind === "number" || b.kind === "list") && !b.dataset) return "Choose what every number and list is about, or remove it.";
  }
  return null;
}

/** The layout a record type has until someone designs one: fields in order, two to a row, under their section headings. */
export function standardLayout(defs: FieldDef[]): Block[] {
  return bySection(defs).flatMap((g, i) => [...(g.section ? [{ id: `s${i}`, kind: "heading" as const, w: COLS, gap: 0, text: g.section }] : []), ...g.defs.map((d) => ({ id: `f${d.key.replace(/_/g, "")}`.slice(0, 20), kind: "field" as const, w: 6, gap: 0, field: d.key }))]).map(unique());
}
function unique() { const seen = new Set<string>(); return <T extends { id: string }>(b: T): T => { let id = b.id; while (seen.has(id)) id += "x"; seen.add(id); return { ...b, id }; }; }
/** A saved layout with today's fields: archived ones drop out, and new ones join at the end so a required field can't go missing. */
export function withAllFields(layout: Block[], defs: FieldDef[]): Block[] {
  const left = new Map(defs.map((d) => [d.key, d])), kept = layout.filter((b) => b.kind !== "field" || (!!b.field && left.delete(b.field)));
  return [...kept, ...standardLayout([...left.values()]).filter((b) => b.kind === "field")].map(unique());
}
