"use server";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { fail, run, str } from "@/lib/flash";
import { NUMBERED } from "@/lib/modules";

const P = "/studio/settings";
export async function saveModules(f: FormData) {
  const ctx = await requireCtx(); const on = f.getAll("module").map(String);
  return run(P, P, "Modules saved. Nothing in them was deleted.", async () => {
    const plan = [...ctx.modules, ...ctx.modulesOff];
    await asUser(ctx.user.id, (db) => db.q("select public.set_modules($1, $2)", [ctx.companyId, plan.filter((m) => m !== "people" && !on.includes(m))]));
  });
}
export async function saveNumbering(f: FormData) {
  const ctx = await requireCtx(); const kind = str(f, "kind");
  return run(P, P, "Numbering saved. Numbers already given stay as they are.", async () => {
    if (!Object.hasOwn(NUMBERED, kind)) fail("Choose what to number.");
    const prefix = str(f, "prefix").toUpperCase(), digits = Number(str(f, "digits")), next = str(f, "next");
    if (!/^[A-Z0-9][A-Z0-9/-]{0,9}$/.test(prefix)) fail("Use 1 to 10 letters, numbers, dashes or slashes for the prefix.");
    if (!Number.isInteger(digits) || digits < 1 || digits > 8) fail("Choose between 1 and 8 digits.");
    if (next && !/^\d{1,8}$/.test(next)) fail("The next number must be a whole number.");
    await asUser(ctx.user.id, (db) => db.q("select public.set_numbering($1, $2, $3, $4, $5)", [ctx.companyId, kind, prefix, digits, next ? Number(next) : null]));
  });
}
