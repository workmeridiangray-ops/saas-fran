"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n/LocaleProvider";
import { scoreInspection, type Answer } from "@/lib/rules/inspection";
import { all, drop, merge, put, type Saved } from "@/lib/offline/store";

const btn = "inline-flex min-h-touch items-center justify-center rounded-md px-3 text-sm font-medium", primary = `${btn} bg-brand text-white disabled:opacity-60`, plain = `${btn} border border-line-strong bg-surface hover:bg-sunken disabled:opacity-60`;
const LABEL: Record<Saved["state"], string> = { open: "To do", queued: "Finished, waiting to sync", synced: "Synced", conflict: "Already completed by someone else" };
type Net = "online" | "offline" | "signedout";

export function OfflineInspections() {
  const t = useT();
  const [list, setList] = useState<Saved[] | null>(null), [user, setUser] = useState<string | null>(null), [cur, setCur] = useState<string | null>(null), [net, setNet] = useState<Net>("online"), [msg, setMsg] = useState(""), [ready, setReady] = useState(false), [busy, setBusy] = useState(false);
  const running = useRef(false);
  const reload = useCallback(async () => setList(await all()), []);

  /** Send finished work, then fetch what's scheduled. Safe to run any number of times. */
  const sync = useCallback(async () => {
    if (running.current) return; running.current = true; setBusy(true);
    try {
      const me = await fetch("/api/offline/inspections", { cache: "no-store" });
      if (me.status === 401) { setNet("signedout"); return; }
      const data = await me.json(); if (!me.ok) { setMsg(data.error ?? t("Couldn't sync.")); setNet("online"); return; }
      setNet("online"); setUser(data.user); try { localStorage.setItem("nm:offline-user", data.user); } catch { /* ignore */ }
      let sent = 0;
      for (const s of (await all()).filter((x) => x.user === data.user && (x.state === "queued" || (x.state === "synced" && x.photos.some((p) => !p.sent))))) {
        if (s.state === "queued") {
          const r = await fetch("/api/offline/inspections", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: s.id, company: s.company, clientKey: s.clientKey, performedAt: s.performedAt, answers: s.answers, comments: s.comments }) });
          const j = await r.json().catch(() => ({}));
          if (r.status === 409) { s.state = "conflict"; s.other = { by: j.by, at: j.at }; s.error = undefined; }
          else if (r.ok) { s.state = "synced"; s.score = j.score; s.findings = j.findings; s.error = undefined; sent++; }
          else { if (r.status === 422) s.state = "open"; s.error = j.error ?? t("Couldn't sync. Try again."); }
          await put(s);
        }
        if (s.state === "synced") for (const p of s.photos.filter((x) => !x.sent)) {
          const finding = s.findings?.[p.itemId]; if (!finding) { p.sent = true; continue; }
          const f = new FormData(); f.set("finding", finding); f.set("key", p.key); f.set("file", new File([p.blob], p.name, { type: p.blob.type }));
          const r = await fetch("/api/offline/photo", { method: "POST", body: f }); if (r.ok) p.sent = true; else s.error = (await r.json().catch(() => ({}))).error ?? t("A photo couldn't be sent.");
          await put(s);
        }
      }
      const m = merge(await all(), data.inspections, { user: data.user, company: data.company.id, companyName: data.company.name }, () => crypto.randomUUID());
      for (const x of m.save) await put(x); for (const x of m.remove) await drop(x);
      setMsg(sent ? t("{0} synced.", sent) : t("Up to date."));
    } catch { setNet("offline"); } finally { running.current = false; setBusy(false); await reload(); }
  }, [reload, t]);

  useEffect(() => {
    try { setUser(localStorage.getItem("nm:offline-user")); } catch { /* ignore */ }
    void reload().then(sync);
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").then(async (r) => { await navigator.serviceWorker.ready; r.active?.postMessage("refresh"); setReady(true); }).catch(() => undefined);
    navigator.storage?.persist?.().catch(() => undefined);                       // ask the browser not to clear unsynced work when space is short
    const on = () => void sync(), off = () => setNet("offline"); window.addEventListener("online", on); window.addEventListener("offline", off); const timer = setInterval(on, 60_000);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); clearInterval(timer); };
  }, [reload, sync]);

  const mine = (list ?? []).filter((x) => x.user === user), others = (list ?? []).filter((x) => x.user !== user && x.state === "queued").length, one = mine.find((x) => x.id === cur);
  const change = async (s: Saved, patch: Partial<Saved>) => { const n = { ...s, ...patch }; setList((l) => (l ?? []).map((x) => (x.id === s.id && x.user === s.user ? n : x))); await put(n); };

  if (one) return <Fill s={one} change={change} back={() => { setCur(null); void sync(); }} />;
  return (
    <>
      <header><h1 className="text-2xl font-semibold">{t("Offline inspections")}</h1><p className="text-sm text-muted">{t("Your upcoming inspections, saved on this device. Fill them in anywhere; they sync when you're back online.")}</p></header>
      <div role="status" className={`rounded-md p-2 text-sm ${net === "online" ? "bg-ok-bg text-ok" : "bg-warn-bg text-warn"}`}>
        {net === "offline" ? t("You're offline. Keep working: everything is saved on this device.") : net === "signedout" ? <>{t("You're signed out. Your work is safe on this device.")} <a className="font-semibold underline" href="/signin?next=/offline">{t("Sign in to sync")}</a></> : busy ? t("Syncing…") : msg || t("Online.")}{ready && net === "online" && !busy ? ` ${t("This page is ready to open without a connection.")}` : ""}</div>
      <div className="flex flex-wrap gap-1"><button className={plain} disabled={busy} onClick={() => void sync()}>{t("Sync now")}</button><a className={plain} href="/inspections">{t("Back to inspections")}</a></div>
      {others > 0 && <p className="text-sm text-warn">{t("Finished inspections from another person on this device still to sync: {0}. Ask them to sign in here.", others)}</p>}
      {list && mine.length === 0 && <p className="rounded-lg border border-dashed border-line-strong bg-surface p-4 text-center text-sm">{t("Nothing saved yet. Inspections assigned to you appear here after a sync.")}</p>}
      <ul className="space-y-1.5">{mine.sort((a, b) => a.scheduled_for.localeCompare(b.scheduled_for)).map((s) => (
        <li key={s.id} className="rounded-lg border border-line bg-surface p-2"><div className="flex flex-wrap items-center justify-between gap-2"><span><span className="font-medium">{s.branch}</span><span className="block text-xs text-muted">{s.template} · {s.scheduled_for} · {s.companyName}</span></span><span className="text-xs font-medium">{t(LABEL[s.state])}{s.state === "synced" && s.score !== undefined ? ` · ${s.score}%` : ""}</span></div>
          {s.error && <p role="alert" className="mt-1 text-sm text-danger">{s.error}</p>}
          {s.state === "conflict" && <p className="mt-1 text-sm">{t("{0} completed it. Their result stands. Your answers are still here: download a copy if you need them, then remove this one.", `${s.other?.by}${s.other?.at ? ` (${new Date(s.other.at).toLocaleString()})` : ""}`)}</p>}
          <div className="mt-1 flex flex-wrap gap-1">{s.state === "open" && <button className={primary} onClick={() => setCur(s.id)}>{Object.keys(s.answers).length ? t("Continue") : t("Start")}<span className="sr-only"> {s.branch}</span></button>}
            {s.state === "conflict" && <button className={plain} onClick={() => save(s, t)}>{t("Download my copy")}</button>}
            {(s.state === "conflict" || (s.state === "synced" && s.photos.every((p) => p.sent))) && <button className={plain} onClick={async () => { await drop(s); await reload(); }}>{t("Remove from this device")}</button>}</div></li>))}</ul>
    </>
  );
}
function save(s: Saved, t: ReturnType<typeof useT>) {
  const text = [`${s.template} · ${s.branch}`, t("Finished {0}", s.performedAt ?? ""), "", ...s.items.map((i) => `${i.text}: ${s.answers[i.id] ?? t("not answered")}${s.comments[i.id] ? ` (${s.comments[i.id]})` : ""}`)].join("\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" })); a.download = `inspection-${s.branch}-${s.scheduled_for}.txt`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function Fill({ s, change, back }: { s: Saved; change: (s: Saved, p: Partial<Saved>) => Promise<void>; back: () => void }) {
  const t = useT(), [err, setErr] = useState(""); const r = scoreInspection(s.items, s.answers);
  const finish = async () => {
    const quiet = r.failed.filter((i) => (s.comments[i.id] ?? "").trim().length < 3);
    if (r.unanswered.length) return setErr(t("Answer every item. {0} still open.", r.unanswered.length));
    if (quiet.length) return setErr(t("Say what you found for each failed item: {0}.", quiet.map((i) => i.text).join("; ")));
    await change(s, { state: "queued", performedAt: new Date().toISOString(), error: undefined }); back();
  };
  const addPhotos = async (itemId: string, files: FileList | null) => {
    const good = [...(files ?? [])].filter((f) => f.type.startsWith("image/") && f.size <= 5 * 1024 * 1024); if (files && good.length < files.length) setErr(t("Photos can be up to 5 MB each.")); else setErr("");
    await change(s, { photos: [...s.photos, ...good.map((f) => ({ key: crypto.randomUUID(), itemId, name: f.name, blob: f as Blob }))] });
  };
  return (
    <>
      <button className={plain} onClick={back}>{t("Back to list")}</button>
      <header><h1 className="text-xl font-semibold">{s.template} · {s.branch}</h1><p className="text-sm text-muted">{t("{0} of {1} answered. Saved on this device as you go.", s.items.length - r.unanswered.length, s.items.length)}</p></header>
      <ul className="space-y-1.5">{s.items.map((it) => (
        <li key={it.id} className="rounded-lg border border-line bg-surface p-2"><fieldset><legend className="text-sm font-medium">{it.text} <span className="text-xs font-normal text-muted">{t("weight {0}", it.weight)}{it.critical ? ` · ${t("critical")}` : ""}</span></legend>
          <div className="mt-1 flex flex-wrap gap-1">{([["pass", "Pass"], ["fail", "Fail"], ["na", "N/A"]] as [Answer, string][]).map(([v, l]) => <label key={v} className="inline-flex min-h-touch cursor-pointer items-center rounded-md border border-line-strong px-2 text-sm focus-within:ring-2 has-[:checked]:border-brand has-[:checked]:bg-brand-soft"><input type="radio" name={it.id} checked={s.answers[it.id] === v} onChange={() => void change(s, { answers: { ...s.answers, [it.id]: v } })} className="sr-only" />{t(l)}</label>)}</div>
          <input value={s.comments[it.id] ?? ""} onChange={(e) => void change(s, { comments: { ...s.comments, [it.id]: e.target.value } })} placeholder={t("What you found (required if failed)")} aria-label={t("Comment for {0}", it.text)} className="mt-1 min-h-touch w-full rounded-md border border-line-strong bg-surface px-1.5 text-sm" />
          {s.answers[it.id] === "fail" && <div className="mt-1 text-sm"><label className={`${plain} cursor-pointer`}>{t("Add photo")}<input type="file" accept="image/*" capture="environment" multiple className="sr-only" aria-label={t("Photo for {0}", it.text)} onChange={(e) => { void addPhotos(it.id, e.target.files); e.target.value = ""; }} /></label> <span className="text-muted">{s.photos.some((p) => p.itemId === it.id) ? t("{0} photos", s.photos.filter((p) => p.itemId === it.id).length) : t("No photos")}</span></div>}</fieldset></li>))}</ul>
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      <button className={primary} onClick={() => void finish()}>{t("Finish inspection")}</button>
    </>
  );
}
