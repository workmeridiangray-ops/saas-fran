"use client";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n/LocaleProvider";
import { missingRequired, parseChecklist } from "@/lib/rules/checklist";
import { CRITICAL_CAP, parseItems, scoreInspection, type Answer } from "@/lib/rules/inspection";

const choice = "inline-flex min-h-touch cursor-pointer items-center rounded-md border border-line-strong px-2 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand-soft has-[:focus-visible]:outline has-[:focus-visible]:outline-2";

/** The lines of a checklist or inspection form, and beside them the form itself to try out. Nothing tried here is kept. */
export function FormLines({ kind, initial, placeholder, readOnly = false }: { kind: "checklist" | "inspection"; initial: string; placeholder?: string; readOnly?: boolean }) {
  const t = useT(), box = useRef<HTMLTextAreaElement>(null), [text, setText] = useState(initial), [ans, setAns] = useState<Record<string, string>>({}), check = kind === "checklist";
  useEffect(() => { const form = box.current?.form; if (!form) return; const again = () => setText(box.current!.value); form.addEventListener("nm:restored", again); return () => form.removeEventListener("nm:restored", again); }, []);
  // Each line is read on its own, so one unfinished line doesn't hide the rest.
  const bad: number[] = [], items = text.split("\n").filter((l) => l.trim()).flatMap((l, i) => { try { return (check ? parseChecklist(l) : parseItems(l)).map((x) => ({ weight: 0, critical: false, required: true, ...x, id: `i${i + 1}` })); } catch { bad.push(i + 1); return []; } });
  const asked = items.length > 0 && items.every((i) => ans[i.id]), score = check ? null : scoreInspection(items, ans as Record<string, Answer>), missing = check ? missingRequired(items, ans).length : score!.unanswered.length;
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {!readOnly && <div><label htmlFor="form-lines" className="mb-0.5 block text-sm font-medium">{t("Questions")}<span className="text-danger"> *</span></label>
        <textarea ref={box} id="form-lines" name="items" required rows={12} defaultValue={initial} placeholder={placeholder} onInput={(e) => setText(e.currentTarget.value)} aria-describedby="form-lines-h" className="w-full rounded-md border border-line-strong bg-surface p-1.5 text-sm" />
        <p id="form-lines-h" className="mt-0.5 text-xs text-muted">{check ? t("One per line. Add “| optional” to a question that may be left blank.") : t("One per line: question | weight 1-5 | critical (optional). A critical failure caps the score at 70%.")}</p></div>}
      <section aria-label={t("Try it out")} className="rounded-lg border border-dashed border-line-strong bg-canvas p-2">
        <h3 className="text-sm font-semibold">{t("Try it out")}</h3><p className="mb-1.5 text-xs text-muted">{t("This is what people will see. Nothing you tick here is kept.")}</p>
        {bad.length > 0 && <p className="mb-1 text-sm text-warn">{t("Not understood yet: line {0}", bad.join(", "))}</p>}
        {items.length === 0 ? <p className="text-sm text-muted">{t("Write the first question to see it here.")}</p> : <ul className="space-y-1.5">{items.map((i) => (
          <li key={i.id} className="rounded-lg border border-line bg-surface p-2"><fieldset><legend className="text-sm font-medium">{i.text}{check ? i.required && <span className="text-danger"> *</span> : <span className="text-xs font-normal text-muted"> {t("weight {0}", i.weight)}{i.critical && t(" · critical")}</span>}</legend>
            <div className="mt-1 flex flex-wrap gap-1">{(check ? [["done", t("Done")], ["na", t("Not applicable")], ["issue", t("Issue")]] : [["pass", t("Pass")], ["fail", t("Fail")], ["na", "N/A"]]).map(([v, l]) => <label key={v} className={choice}><input type="radio" name={`try:${i.id}`} form="try-out" value={v} checked={ans[i.id] === v} onChange={() => setAns({ ...ans, [i.id]: v! })} className="sr-only" />{l}</label>)}</div></fieldset></li>))}</ul>}
        {items.length > 0 && <p role="status" className="mt-2 text-sm font-medium">{missing > 0 ? t("{0} still to answer before it can be sent.", missing) : check ? t("This could be sent for review now.") : asked ? <>{t("Score: {0}%", score!.score)}{score!.criticalFailed && <span className="block font-normal text-danger">{t("Capped at {0}% because a critical question failed.", CRITICAL_CAP)}</span>}</> : null}</p>}
      </section>
    </div>
  );
}
