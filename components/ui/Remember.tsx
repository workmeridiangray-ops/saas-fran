"use client";
import { useEffect, useLayoutEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Two promises, for every form in the app:
 *  1. If a submission fails, what you typed is still there when the page comes back with the error.
 *  2. Leaving a page with edits you haven't submitted asks first.
 * Passwords and files are never remembered. Search and filter forms (role="search") are ignored.
 */
const KEY = "nm:form:";
const isWorkForm = (f: HTMLFormElement) => f.getAttribute("role") !== "search" && (f.method === "post" || !!f.querySelector("[formaction]") || (f.getAttribute("action") ?? "").startsWith("javascript"));
const fields = (f: HTMLFormElement) => [...f.elements].filter((e): e is HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement => (e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement || e instanceof HTMLSelectElement) && !!e.name && !e.name.startsWith("$") && e.type !== "password" && e.type !== "file" && e.type !== "hidden" && e.type !== "submit");
// Keyed by page and field names, not position: an error banner can shift which index a form has.
// A form repeated on every row of a list has the same fields, so the record it is for is part of the key.
const sig = (f: HTMLFormElement) => `${KEY}${location.pathname}:${fields(f).map((e) => e.name).join(",")}:${[...f.querySelectorAll<HTMLInputElement>('input[type="hidden"]')].filter((e) => /(^|_)id$/.test(e.name)).map((e) => e.value).join(",")}`;

type Saved = Record<string, string | string[]>;
const list = (v: string | string[] | undefined) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

/** The field someone moved into since the last submit. */
let entered: EventTarget | null = null;

export function Remember() {
  const path = usePathname(); const search = useSearchParams().toString();
  // Runs on every navigation, not just the first load: a failed save comes back as a client-side transition.
  // Before the page is painted, so nobody meets a form that is still blank and submits it that way.
  useLayoutEffect(() => {
    if (!new URLSearchParams(search).has("err")) {
      // A clean page: drop anything left over for the forms on it.
      try { [...document.forms].filter(isWorkForm).forEach((f) => sessionStorage.removeItem(sig(f))); } catch { /* ignore */ }
      return;
    }
    // The failed page's form may not be in the DOM yet when the URL changes, and React resets a form once its
    // action settles. So keep looking for a short while and apply the saved values whenever a form shows up.
    const done = new Set<string>(); let ticks = 0;
    const apply = () => {
      try {
        for (const f of [...document.forms].filter(isWorkForm)) {
          const key = sig(f); const raw = sessionStorage.getItem(key); if (!raw) continue;
          const saved = JSON.parse(raw) as Saved;
          for (const e of fields(f)) { const v = saved[e.name]; if (v === undefined) continue;
            // Only fields still at their starting value are filled: anything the person already changed is theirs.
          if (e instanceof HTMLInputElement && (e.type === "checkbox" || e.type === "radio")) { if (e.checked === e.defaultChecked) e.checked = list(v).includes(e.value); }
          else if (e instanceof HTMLSelectElement) { const def = [...e.options].find((o) => o.defaultSelected)?.value ?? e.options[0]?.value ?? ""; if (!Array.isArray(v) && e.value === def && e.value !== v) e.value = v; }
          else if (!Array.isArray(v) && e.value === (e as HTMLInputElement).defaultValue && e.value !== v) { e.value = v;
            // They clicked into it while it was still blank: select what came back, so typing replaces it instead of adding to it.
            if (e === entered && e === document.activeElement) e.select(); } }
          done.add(key); f.dispatchEvent(new Event("nm:restored"));     // lets dependent fields show or hide to match
        }
      } catch { /* storage unavailable: forms simply start empty */ }
    };
    const timer = setInterval(() => { apply(); if (++ticks > 30) { clearInterval(timer); done.forEach((k) => { try { sessionStorage.removeItem(k); } catch { /* ignore */ } }); } }, 100);
    const arrivals = new MutationObserver((ms) => { if (ms.some((m) => [...m.addedNodes].some((n) => n instanceof Element && (n.matches("form, form *") || n.querySelector("form"))))) apply(); });
    const settled = () => queueMicrotask(apply); document.addEventListener("reset", settled, true);
    arrivals.observe(document.body, { childList: true, subtree: true }); apply();
    const stop = setTimeout(() => { arrivals.disconnect(); document.removeEventListener("reset", settled, true); }, 3200);
    return () => { clearInterval(timer); clearTimeout(stop); arrivals.disconnect(); document.removeEventListener("reset", settled, true); };
  }, [path, search]);

  useEffect(() => {
    let dirty = false; let submitting = false;
    const forms = () => [...document.forms].filter(isWorkForm);
    const onInput = (ev: Event) => { const f = (ev.target as HTMLElement).closest("form"); if (f && isWorkForm(f)) dirty = true; };
    // Typing while a failed form is being filled back in updates what is filled in, so React's reset can't bring the old value back.
    const onEdit = (ev: Event) => {
      const e = ev.target as HTMLInputElement, f = e.form; if (!f || !isWorkForm(f) || !fields(f).includes(e)) return;
      try { const raw = sessionStorage.getItem(sig(f)); if (!raw) return; const saved = JSON.parse(raw) as Saved;
        saved[e.name] = e.type === "checkbox" ? [...list(saved[e.name]).filter((v) => v !== e.value), ...(e.checked ? [e.value] : [])] : e.value;
        sessionStorage.setItem(sig(f), JSON.stringify(saved)); } catch { /* ignore */ }
    };
    const onSubmit = (ev: Event) => {
      submitting = true; entered = null; const f = ev.target as HTMLFormElement; if (!isWorkForm(f)) return;
      try { const data: Saved = {};
        for (const e of fields(f)) {
          if (e.type === "checkbox") data[e.name] = [...list(data[e.name]), ...((e as HTMLInputElement).checked ? [e.value] : [])];
          else if (e.type === "radio") { if ((e as HTMLInputElement).checked) data[e.name] = e.value; }
          else data[e.name] = e.autocomplete === "one-time-code" ? "" : e.value;      // a code works once: never offer it again
        }
        // Only the form being submitted is remembered; older entries would be stale.
        for (let k = sessionStorage.length - 1; k >= 0; k--) { const n = sessionStorage.key(k); if (n?.startsWith(KEY)) sessionStorage.removeItem(n); }
        sessionStorage.setItem(sig(f), JSON.stringify(data)); } catch { /* ignore */ }
    };
    const onFocus = (ev: Event) => { entered = ev.target; }; document.addEventListener("focusin", onFocus);
    const onLeave = (ev: BeforeUnloadEvent) => { if (dirty && !submitting) { ev.preventDefault(); ev.returnValue = ""; } };
    document.addEventListener("input", onInput); document.addEventListener("input", onEdit, true); document.addEventListener("change", onEdit, true); document.addEventListener("submit", onSubmit, true); window.addEventListener("beforeunload", onLeave);
    const reset = () => { submitting = false; }; window.addEventListener("pageshow", reset);
    return () => { document.removeEventListener("focusin", onFocus); document.removeEventListener("input", onInput); document.removeEventListener("input", onEdit, true); document.removeEventListener("change", onEdit, true); document.removeEventListener("submit", onSubmit, true); window.removeEventListener("beforeunload", onLeave); window.removeEventListener("pageshow", reset); };
  }, []);
  return null;
}
