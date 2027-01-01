"use client";
import { useId, useRef, useState } from "react";
import { useT } from "@/components/i18n/LocaleProvider";

const box = "min-h-touch w-full rounded-md border border-line-strong bg-surface px-1.5 text-sm";
/** Where the branch is on the map. Typed in, or read from this device when you're standing there; no address is sent anywhere. */
export function Position({ latitude, longitude }: { latitude?: string | null; longitude?: string | null }) {
  const t = useT(), id = useId(), lat = useRef<HTMLInputElement>(null), lng = useRef<HTMLInputElement>(null), [note, setNote] = useState("");
  const here = () => { if (!navigator.geolocation) return setNote(t("This device can't tell where it is.")); setNote(t("Finding your position…"));
    navigator.geolocation.getCurrentPosition((p) => { lat.current!.value = p.coords.latitude.toFixed(5); lng.current!.value = p.coords.longitude.toFixed(5); setNote(t("Filled in. Save to keep it.")); }, () => setNote(t("Your position wasn't shared, so nothing was filled in.")), { enableHighAccuracy: true, timeout: 15_000 }); };
  return (
    <fieldset><legend className="text-sm font-medium">{t("Position on the map")}</legend>
      <div className="mt-0.5 grid gap-1 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <div><label htmlFor={`${id}a`} className="mb-0.5 block text-xs text-muted">{t("Latitude")}</label><input id={`${id}a`} ref={lat} name="latitude" inputMode="text" defaultValue={latitude ? String(Number(latitude)) : ""} placeholder="40.70" className={box} /></div>
        <div><label htmlFor={`${id}b`} className="mb-0.5 block text-xs text-muted">{t("Longitude")}</label><input id={`${id}b`} ref={lng} name="longitude" inputMode="text" defaultValue={longitude ? String(Number(longitude)) : ""} placeholder="-74.01" className={box} /></div>
        <button type="button" onClick={here} className="min-h-touch rounded-md border border-line-strong bg-surface px-2 text-sm font-medium hover:bg-sunken">{t("Use where I am now")}</button>
      </div><p aria-live="polite" className="mt-0.5 text-xs text-muted">{note || t("Optional. Most map sites show both numbers when you right-click a place.")}</p>
    </fieldset>);
}
