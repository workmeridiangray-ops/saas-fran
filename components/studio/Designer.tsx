"use client";
import { useEffect, useMemo, useRef, useState, useTransition, type CSSProperties, type PointerEvent as RPointer } from "react";
import { useT } from "@/components/i18n/LocaleProvider";
import { Field, Select, TextArea } from "@/components/ui/fields";
import { Plain } from "@/components/studio/Grid";
import { COLS, indent, KIND_NAME, MIN_W, moveTo, place, resize, type Block, type BlockKind } from "@/lib/rules/layout";

export interface Choice { value: string; label: string; statuses?: { value: string; label: string }[] }
export interface SaveResult { ok?: string; err?: string; stamp?: string }
interface Props {
  initial: Block[]; kinds: readonly BlockKind[]; stamp: string; buttons: { intent: string; label: string }[];
  fields?: { value: string; label: string; note: string }[]; reports?: Choice[]; datasets?: Choice[]; lists?: Choice[]; pictures?: Choice[];
  save: (json: string, stamp: string, intent: string) => Promise<SaveResult>; upload?: (f: FormData) => Promise<{ id?: string; name?: string; err?: string }>;
}
type Drag = { id: string; mode: "move" | "size"; from: Block[]; rects: { id: string; top: number; bottom: number; left: number; right: number }[]; left: number; col: number; grab: number; startX: number; startY: number };
const SMALL = "inline-flex min-h-touch items-center justify-center rounded-md border border-line-strong bg-surface px-2 text-sm font-medium hover:bg-sunken disabled:opacity-50";

/**
 * Arrange blocks on a 12-column grid: drag one by its handle, or its right edge to change its width. Everything a drag does has a
 * button too, so it works with a keyboard and a screen reader. Saving happens in place: a refusal never loses what was arranged.
 */
export function Designer({ initial, kinds, stamp, buttons, fields = [], reports = [], datasets = [], lists = [], pictures = [], save, upload }: Props) {
  const t = useT(), [blocks, setBlocks] = useState(initial), [past, setPast] = useState<Block[][]>([]), [pick, setPick] = useState<string | null>(null), [phone, setPhone] = useState(false), [drag, setDrag] = useState<Drag | null>(null);
  const [said, setSaid] = useState(""), [result, setResult] = useState<SaveResult>({}), [files, setFiles] = useState(pictures), [dirty, setDirty] = useState(false), [busy, start] = useTransition(), grid = useRef<HTMLOListElement>(null), side = useRef<HTMLDivElement>(null), version = useRef(stamp), typing = useRef(""), n = useRef(0);
  useEffect(() => { if (window.innerWidth < 768) setPhone(true); }, []);
  useEffect(() => { if (!dirty) return; const stop = (e: BeforeUnloadEvent) => e.preventDefault(); window.addEventListener("beforeunload", stop); return () => window.removeEventListener("beforeunload", stop); }, [dirty]);

  const where = useMemo(() => place(blocks), [blocks]), at = blocks.findIndex((b) => b.id === pick), sel = blocks[at];
  /** Typing in one box is one step to undo, however many letters. */
  const commit = (next: Block[], from = blocks, as = "") => { if (next === from) return; if (!as || typing.current !== as) setPast((p) => [...p.slice(-49), from]); typing.current = as; setBlocks(next); setDirty(true); setResult({}); };
  const undo = () => { const last = past.at(-1); if (!last) return; typing.current = ""; setPast(past.slice(0, -1)); setBlocks(last); setDirty(true); setSaid(t("Undone.")); };
  const nameOf = (b: Block) => { const has = b.kind === "field" ? fields.find((f) => f.value === b.field)?.label : b.kind === "report" ? reports.find((r) => r.value === b.report)?.label : b.label || b.text || b.alt; return `${t(KIND_NAME[b.kind])}${has ? `: ${has.slice(0, 40)}` : ""}`; };
  const edit = (p: Partial<Block>, as: string) => sel && commit(blocks.map((b) => (b.id === sel.id ? { ...b, ...p } : b)), blocks, as && `${sel.id}.${as}`);
  const shape = (next: Block[]) => { commit(next); const i = next.findIndex((b) => b.id === pick), p = place(next)[i], b = next[i]; if (p && b) setSaid(t("{0} is now number {1} of {2}, columns {3} to {4}.", nameOf(b), i + 1, next.length, p.start, p.start + b.w - 1)); };
  const open = (id: string) => { setPick(id); setTimeout(() => side.current?.querySelector<HTMLElement>("input, select, textarea, button")?.focus(), 0); };
  const add = (kind: BlockKind) => {
    const id = `n${Date.now().toString(36)}${n.current++}`, b: Block = { id, kind, w: ({ number: 3, picture: 6, links: 6, list: 6 } as Record<string, number>)[kind] ?? COLS, gap: 0, ...(kind === "links" && { links: [{ label: "", href: "" }] }), ...(kind === "report" && { show: "chart" as const }), ...(kind === "list" && { n: 5 }) };
    commit([...blocks.slice(0, at < 0 ? blocks.length : at + 1), b, ...blocks.slice(at < 0 ? blocks.length : at + 1)]); open(id); setSaid(t("{0} added.", t(KIND_NAME[kind])));
  };
  const remove = () => { if (!sel) return; commit(blocks.filter((b) => b.id !== sel.id)); setPick(null); setSaid(t("{0} removed.", nameOf(sel))); grid.current?.focus(); };

  const down = (e: RPointer<HTMLElement>, id: string, mode: Drag["mode"]) => {
    if (e.button !== 0 || !grid.current) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); setPick(id);
    const g = grid.current.getBoundingClientRect(), rects = [...grid.current.children].map((c, i) => { const r = c.getBoundingClientRect(); return { id: blocks[i]!.id, top: r.top + scrollY, bottom: r.bottom + scrollY, left: r.left, right: r.right }; }), me = rects.find((r) => r.id === id)!;
    setDrag({ id, mode, from: blocks, rects, left: g.left, col: g.width / COLS, grab: e.clientX - me.left, startX: e.clientX, startY: e.clientY });
  };
  /** Where a drag has got to, from the pointer alone: a quick release must not lose a movement that hasn't been drawn yet. */
  const reached = (e: RPointer<HTMLElement>, drag: Drag): Block[] => {
    const b = drag.from.find((x) => x.id === drag.id)!; if (drag.mode === "size") return resize(drag.from, drag.id, b.w + Math.round((e.clientX - drag.startX) / drag.col));
    // Measured against where everything was when the drag began, so the page doesn't shuffle under the pointer.
    const y = e.clientY + scrollY, others = drag.rects.filter((r) => r.id !== drag.id), hit = others.findIndex((r) => y < r.top || (y <= r.bottom && (phone ? y < (r.top + r.bottom) / 2 : e.clientX < (r.left + r.right) / 2)));
    return moveTo(drag.from, drag.id, hit < 0 ? others.length : hit, phone ? undefined : Math.round((e.clientX - drag.grab - drag.left) / drag.col) + 1);
  };
  const over = (e: RPointer<HTMLElement>) => { if (!drag) return; if (e.clientY < 70) window.scrollBy(0, -12); else if (e.clientY > innerHeight - 30) window.scrollBy(0, 12); setBlocks(reached(e, drag)); };
  const up = (e: RPointer<HTMLElement>) => { if (!drag) return; const moved = e.clientX !== drag.startX || e.clientY !== drag.startY, next = moved ? reached(e, drag) : drag.from; if (!moved) setBlocks(drag.from); if (JSON.stringify(next) !== JSON.stringify(drag.from)) commit(next, drag.from); setDrag(null); };
  const cancel = () => { if (drag) { setBlocks(drag.from); setDrag(null); } };

  const send = (intent: string) => start(async () => {
    const r = await save(JSON.stringify(blocks), version.current, intent).catch((): SaveResult => ({ err: t("That didn't reach us. Check your connection and try again; nothing you arranged is lost.") }));
    if (r.stamp) version.current = r.stamp; if (!r.err) setDirty(false); setResult(r);
  });
  const sendPicture = (file: File | undefined) => { if (!file || !upload || !sel) return; const f = new FormData(); f.set("file", file); const id = sel.id;
    start(async () => { const r = await upload(f).catch(() => ({ err: t("That didn't reach us. Check your connection and try again; nothing you arranged is lost.") }) as { id?: string; name?: string; err?: string }); if (r.id) { setFiles((x) => [...x, { value: r.id!, label: r.name ?? "" }]); setBlocks((x) => x.map((b) => (b.id === id ? { ...b, file: r.id } : b))); setDirty(true); setResult({}); } else setResult({ err: r.err }); }); };

  const look = (b: Block) => {
    if (b.kind === "field") { const f = fields.find((x) => x.value === b.field); return <><p className="text-sm font-medium">{f?.label}</p><div className="mt-0.5 flex min-h-touch items-center rounded-md border border-line-strong bg-canvas px-1.5 text-xs text-muted">{f?.note}</div></>; }
    if (b.kind === "heading" && b.text || b.kind === "text" && b.text?.trim() || b.kind === "line") return <Plain b={b} />;
    // eslint-disable-next-line @next/next/no-img-element
    if (b.kind === "picture" && b.file) return <img src={`/api/files/${b.file}`} alt={b.alt ?? ""} className="max-h-[14rem] w-full rounded-md object-contain" />;
    if (b.kind === "links") return <><p className="text-sm font-semibold">{b.label}</p><p className="text-sm text-brand">{b.links?.map((l) => l.label || "…").join(" · ")}</p></>;
    return <p className="rounded-md bg-sunken p-1.5 text-sm text-muted">{nameOf(b)}</p>;
  };
  const data = sel && (sel.kind === "number" ? datasets : lists), chosen = data && data.find((d) => d.value === sel.dataset);
  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0">
        <div className="mb-1.5 flex flex-wrap items-center gap-1" role="group" aria-label={t("Add a block")}>{kinds.map((k) => <button key={k} type="button" className={SMALL} onClick={() => add(k)}>+ {t(KIND_NAME[k])}</button>)}</div>
        <div className="mb-1.5 flex flex-wrap items-center gap-1">
          <button type="button" className={SMALL} onClick={undo} disabled={past.length === 0}>{t("Undo")}</button>
          <div role="group" aria-label={t("Preview as")} className="flex gap-1">{([[false, t("Computer")], [true, t("Phone")]] as const).map(([v, l]) => <button key={l} type="button" aria-pressed={phone === v} onClick={() => setPhone(v)} className={`${SMALL} ${phone === v ? "!border-brand !bg-brand-soft text-brand" : ""}`}>{l}</button>)}</div>
          <span className="ml-auto flex gap-1">{buttons.map((b, i) => <button key={b.intent} type="button" disabled={busy} onClick={() => send(b.intent)} className={i === buttons.length - 1 ? "inline-flex min-h-touch items-center rounded-md bg-brand px-3 text-sm font-medium text-white hover:brightness-90 disabled:opacity-60" : SMALL}>{busy ? t("Saving…") : b.label}</button>)}</span>
        </div>
        {/* always the same height, so the blocks don't move under the pointer when a message comes or goes */}
        <div aria-live="polite" className="mb-1.5 flex min-h-touch flex-col justify-center">{result.ok && <p className="rounded-md bg-ok-bg p-1.5 text-sm text-ok">{result.ok}</p>}{result.err && <p role="alert" className="rounded-md bg-danger-bg p-1.5 text-sm text-danger">{result.err}</p>}{dirty && !result.err && <p className="text-xs text-muted">{t("Not saved yet.")}</p>}<p className="sr-only">{said}</p></div>
        <div className={`rounded-lg border border-line bg-canvas p-2 ${phone ? "mx-auto max-w-[24rem]" : ""}`}>
          {blocks.length === 0 && <p className="p-3 text-center text-sm text-muted">{t("Nothing here yet. Add a block above.")}</p>}
          <ol ref={grid} tabIndex={-1} aria-label={t("Blocks, in order")} className="grid grid-cols-12 items-start gap-2 outline-none">{blocks.map((b, i) => (
            <li key={b.id} style={(phone ? { gridColumn: "1 / -1" } : { gridColumn: `${where[i]!.start} / span ${b.w}`, gridRow: where[i]!.row }) as CSSProperties} className={`relative min-w-0 rounded-md border bg-surface pb-1.5 pl-[2.25rem] pr-2 pt-1.5 ${pick === b.id ? "border-brand ring-1 ring-brand" : "border-line"} ${drag?.id === b.id ? "z-10 opacity-80 shadow-overlay" : ""}`}>
              {look(b)}
              <button type="button" aria-pressed={pick === b.id} aria-label={t("Edit {0}, number {1}", nameOf(b), i + 1)} onClick={() => open(b.id)} className="absolute inset-0 rounded-md" />
              <span aria-hidden data-handle={b.id} title={t("Drag to move")} onPointerDown={(e) => down(e, b.id, "move")} onPointerMove={over} onPointerUp={up} onPointerCancel={cancel} className="absolute inset-y-0 left-0 flex w-[1.5rem] cursor-grab touch-none items-center justify-center rounded-l-md bg-sunken text-muted hover:bg-brand-soft">⠿</span>
              {!phone && <span aria-hidden data-edge={b.id} title={t("Drag to change the width")} onPointerDown={(e) => down(e, b.id, "size")} onPointerMove={over} onPointerUp={up} onPointerCancel={cancel} className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize touch-none rounded-r-md hover:bg-brand-soft" />}
            </li>))}</ol>
        </div>
        <p className="mt-1 text-xs text-muted">{t("Drag a block by its left edge to move it, or by its right edge to change its width. Or choose a block and use the buttons. On a phone, blocks always follow each other in this order.")}</p>
      </div>
      <div ref={side} className="self-start rounded-lg border border-line bg-surface p-2 shadow-raised xl:sticky xl:top-[4rem]" role="region" aria-label={t("Chosen block")}>
        {!sel ? <p className="text-sm text-muted">{t("Choose a block to change it.")}</p> : (
          <div key={sel.id} className="space-y-2">
            <h2 className="text-base font-semibold">{t(KIND_NAME[sel.kind])}</h2>
            {sel.kind === "heading" && <Field label={t("Heading")} name="d_text" maxLength={120} value={sel.text ?? ""} onChange={(e) => edit({ text: e.target.value }, "text")} />}
            {sel.kind === "text" && <TextArea label={t("Text")} name="d_text" rows={8} maxLength={5000} value={sel.text ?? ""} onChange={(e) => edit({ text: e.target.value }, "text")} hint={t("Start a line with # for a heading, or with - for a list.")} />}
            {sel.kind === "field" && <p className="text-sm">{fields.find((f) => f.value === sel.field)?.label}<span className="block text-xs text-muted">{t("Every field stays on the screen. To take one away, archive it in the configuration studio.")}</span></p>}
            {sel.kind === "picture" && <>
              <Select label={t("Picture")} name="d_file" placeholder={t("Choose…")} options={files} value={sel.file ?? ""} onChange={(e) => edit({ file: e.target.value }, "")} />
              <label className="block text-sm font-medium">{t("Or add a new one")}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={busy} onChange={(e) => sendPicture(e.target.files?.[0])} className="mt-0.5 block min-h-touch w-full text-sm font-normal" /></label>
              <Field label={t("What it shows")} name="d_alt" maxLength={200} value={sel.alt ?? ""} onChange={(e) => edit({ alt: e.target.value }, "alt")} hint={t("Read aloud to people who can't see the picture.")} /></>}
            {sel.kind === "links" && <>
              <Field label={t("Title above (optional)")} name="d_label" maxLength={80} value={sel.label ?? ""} onChange={(e) => edit({ label: e.target.value }, "label")} />
              {(sel.links ?? []).map((l, i) => { const set = (p: Partial<typeof l>, as: string) => edit({ links: sel.links!.map((x, j) => (j === i ? { ...x, ...p } : x)) }, `${as}${i}`); return (
                <fieldset key={i} className="space-y-1 rounded-md border border-line p-1.5"><legend className="px-0.5 text-xs text-muted">{t("Link {0}", i + 1)}</legend><Field label={t("Name")} name={`d_link${i}`} maxLength={80} value={l.label} onChange={(e) => set({ label: e.target.value }, "ll")} /><Field label={t("Address")} name={`d_href${i}`} maxLength={500} value={l.href} onChange={(e) => set({ href: e.target.value }, "lh")} placeholder="/tasks" />
                  <button type="button" className="min-h-touch text-sm font-medium text-brand" onClick={() => edit({ links: sel.links!.filter((_, j) => j !== i) }, "")}>{t("Remove link {0}", i + 1)}</button></fieldset>); })}
              {(sel.links?.length ?? 0) < 12 && <button type="button" className={SMALL} onClick={() => edit({ links: [...(sel.links ?? []), { label: "", href: "" }] }, "")}>{t("Add a link")}</button>}
              <p className="text-xs text-muted">{t("Use / and the rest of the address for a screen in this app, such as /tasks, or https:// for a website.")}</p></>}
            {(sel.kind === "number" || sel.kind === "list") && <>
              <Select label={sel.kind === "number" ? t("Count") : t("List the latest")} name="d_data" placeholder={t("Choose…")} options={data!} value={sel.dataset ?? ""} onChange={(e) => edit({ dataset: e.target.value, status: undefined }, "")} />
              {!!chosen?.statuses?.length && <Select label={t("Only with status")} name="d_status" placeholder={t("Any")} options={chosen.statuses} value={sel.status ?? ""} onChange={(e) => edit({ status: e.target.value || undefined }, "")} />}
              {sel.kind === "list" && <Field label={t("How many")} name="d_n" type="number" min={1} max={20} value={sel.n ?? 5} onChange={(e) => edit({ n: Number(e.target.value) }, "n")} />}
              <Field label={t("Title")} name="d_label" maxLength={80} value={sel.label ?? ""} onChange={(e) => edit({ label: e.target.value }, "label")} hint={t("Each person sees only what they're allowed to see.")} /></>}
            {sel.kind === "report" && <>
              <Select label={t("Saved report")} name="d_report" placeholder={t("Choose…")} options={reports} value={sel.report ?? ""} onChange={(e) => edit({ report: e.target.value }, "")} hint={reports.length === 0 ? t("Save a report in the report builder first.") : t("People who can't open reports see a short note instead.")} />
              <Select label={t("Show as")} name="d_show" options={[{ value: "chart", label: t("Chart, when it has groups") }, { value: "table", label: t("Table") }]} value={sel.show ?? "chart"} onChange={(e) => edit({ show: e.target.value as "chart" | "table" }, "")} /></>}
            <div role="group" aria-label={t("Arrange")} className="grid grid-cols-2 gap-1 border-t border-line pt-2">
              <button type="button" className={SMALL} disabled={at === 0} onClick={() => shape(moveTo(blocks, sel.id, at - 1))}>{t("Move earlier")}</button><button type="button" className={SMALL} disabled={at === blocks.length - 1} onClick={() => shape(moveTo(blocks, sel.id, at + 1))}>{t("Move later")}</button>
              <button type="button" className={SMALL} disabled={sel.w <= MIN_W} onClick={() => shape(resize(blocks, sel.id, sel.w - 1))}>{t("Narrower")}</button><button type="button" className={SMALL} disabled={sel.w >= COLS} onClick={() => shape(resize(blocks, sel.id, sel.w + 1))}>{t("Wider")}</button>
              <button type="button" className={SMALL} disabled={sel.gap === 0} onClick={() => shape(indent(blocks, sel.id, sel.gap - 1))}>{t("Less space before")}</button><button type="button" className={SMALL} disabled={sel.gap + sel.w >= COLS} onClick={() => shape(indent(blocks, sel.id, sel.gap + 1))}>{t("More space before")}</button>
            </div>
            <p className="text-xs text-muted">{t("{0} of 12 columns wide", sel.w)}</p>
            {sel.kind !== "field" && <button type="button" onClick={remove} className="inline-flex min-h-touch w-full items-center justify-center rounded-md border border-danger bg-surface px-2 text-sm font-medium text-danger hover:bg-danger-bg">{t("Remove this block")}</button>}
          </div>)}
      </div>
    </div>
  );
}
