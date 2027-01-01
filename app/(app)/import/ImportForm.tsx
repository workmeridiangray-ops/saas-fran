"use client";
import { startTransition, useActionState, useState } from "react";
import { useT } from "@/components/i18n/LocaleProvider";
import { importRows, type ImportState } from "./actions";

/** Submitted in script, so the chosen file stays chosen between checking and importing. Any change asks for a new check. */
export function ImportForm({ kind, back, example }: { kind: string; back: string; example: string }) {
  const t = useT(), [state, run, pending] = useActionState<ImportState, FormData>(importRows, {}), [stale, setStale] = useState(false), c = stale ? undefined : state.checked, ready = !!c && c.problems.length === 0 && c.ready > 0;
  if (state.done) return <div role="status" className="space-y-1.5"><p className="text-sm font-semibold text-ok">{t("{0} added.", state.done.added)}{state.done.skipped > 0 && ` ${t("{0} were already here and were left as they are.", state.done.skipped)}`}</p><a href={back} className="inline-flex min-h-touch items-center text-sm font-medium text-brand">{t("See them")}</a></div>;
  return (
    <form className="space-y-2" onChange={() => setStale(true)} onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); fd.set("go", ready ? "import" : "check"); setStale(false); startTransition(() => run(fd)); }}>
      <input type="hidden" name="kind" value={kind} />
      <div><label htmlFor="import-file" className="mb-0.5 block text-sm font-medium">{t("CSV file")}</label><input id="import-file" type="file" name="file" accept=".csv,.txt,.tsv,text/csv" className="min-h-touch w-full text-sm" /></div>
      <div><label htmlFor="import-text" className="mb-0.5 block text-sm font-medium">{t("Or paste rows from your spreadsheet")}</label><textarea id="import-text" name="text" rows={6} placeholder={example} className="w-full rounded-md border border-line-strong bg-surface p-1.5 font-mono text-sm placeholder:text-muted" /></div>
      <div aria-live="polite" className="space-y-1.5">
        {state.error && !stale && <p role="alert" className="text-sm text-danger">{state.error}</p>}
        {c && c.problems.length > 0 && <div role="alert" className="rounded-md border border-line p-1.5"><p className="text-sm font-semibold text-danger">{t("Nothing was imported. Fix these and check again.")}</p><ul className="mt-0.5 space-y-0.5 text-sm">{c.problems.map((p, i) => <li key={i}>{t("Line {0}", p.line)}: {p.text}</li>)}</ul>{c.more > 0 && <p className="mt-0.5 text-sm text-muted">{t("And {0} more.", c.more)}</p>}</div>}
        {c && c.problems.length === 0 && <div className="rounded-md border border-line p-1.5 text-sm"><p className="font-semibold">{c.ready > 0 ? t("{0} ready to import.", c.ready) : t("Everything in this file is already here.")}</p>{c.sample.length > 0 && <p className="mt-0.5 text-muted">{c.sample.join("; ")}{c.ready > c.sample.length && "…"}</p>}{c.skipped > 0 && c.ready > 0 && <p className="mt-0.5">{t("{0} are already here and will be left as they are.", c.skipped)}</p>}{c.unknown.length > 0 && <p className="mt-0.5">{t("Columns that will be ignored: {0}", c.unknown.join(", "))}</p>}</div>}
      </div>
      <button type="submit" disabled={pending} className="inline-flex min-h-touch items-center justify-center rounded-md bg-brand px-3 text-sm font-medium text-white disabled:cursor-wait disabled:opacity-60">{pending ? t("Working…") : ready ? t("Import {0}", c!.ready) : t("Check")}</button>
    </form>
  );
}
