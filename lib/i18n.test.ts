import { titleCase } from "@/lib/format";
import { readdirSync, readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { ES } from "./i18n-es";
import { ES_CLIENT } from "./i18n-es-client";
import { ES_MESSAGES } from "./i18n-es-messages";
import { fill, lookup, matcher } from "./translate";

const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]));
const files = ["app", "components", "lib"].flatMap(walk).filter((f) => /\.tsx?$/.test(f) && !/\.test\.|i18n-es/.test(f));
/** Every string an expression can turn into; `${x}` becomes a numbered gap. */
function texts(n: ts.Node): string[] {
  if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) return [n.text];
  if (ts.isTemplateExpression(n)) return [n.head.text + n.templateSpans.map((s, i) => `{${i}}${s.literal.text}`).join("")];
  if (ts.isConditionalExpression(n)) return [...texts(n.whenTrue), ...texts(n.whenFalse)];
  if (ts.isBinaryExpression(n)) return [...texts(n.left), ...texts(n.right)];
  return ts.isParenthesizedExpression(n) ? texts(n.expression) : [];
}
const screen = new Set<string>(), browser = new Set<string>(), message = new Set<string>(), early: string[] = [];
for (const f of files) {
  const src = ts.createSourceFile(f, readFileSync(f, "utf8"), ts.ScriptTarget.Latest, true, f.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS), inBrowser = /^["']use client["']/.test(src.text);
  const says = /actions\.ts$|sso\/callback|^lib\/(rules|data|billing|auth|files|inspections)/.test(f);   // whole sentences here are shown to people, however they are passed on
  const visit = (n: ts.Node) => {
    if (says && (ts.isStringLiteral(n) || ts.isTemplateExpression(n) || ts.isNoSubstitutionTemplateLiteral(n)) && !/sendMail\(/.test(n.parent.parent?.parent?.getText().slice(0, 20) ?? "")) texts(n).filter((s) => /^[A-Z“{].*[a-z]{2}.* .*[.!]$|^[A-Z][a-z]+\.$/.test(s) && !/select |update |insert |throw/.test(s)).forEach((s) => message.add(s));
    if (ts.isCallExpression(n)) { const c = n.expression.getText(), a = n.arguments;
      if (c === "tr") { let p: ts.Node | undefined = n; while (p && !ts.isFunctionLike(p)) p = p.parent; if (!p) early.push(`${f}: ${n.getText().slice(0, 60)}`); }
      if ((c === "tr" || c === "pageTitle") && a[0]) texts(a[0]).forEach((s) => screen.add(s));
      if (c === "t" && inBrowser && a[0]) texts(a[0]).forEach((s) => browser.add(s));
      if (c === "fail" && a[0]) texts(a[0]).forEach((s) => message.add(s));
      if (c === "run" && a[2]) texts(a[2]).forEach((s) => message.add(s)); }
    n.forEachChild(visit); }; visit(src);
}
const sql = readdirSync("supabase/migrations").map((f) => readFileSync(`supabase/migrations/${f}`, "utf8")).join("\n");
for (const m of sql.matchAll(/raise exception\s+'((?:[^']|'')*)'/gi)) { let i = 0; message.add(m[1]!.replace(/''/g, "'").replace(/%%/g, "\0").replace(/%/g, () => `{${i++}}`).replace(/\0/g, "%")); }
const core = (s: string) => s.replace(/^[\s·/,:]+|\s+$/g, ""), wordy = (s: string) => /[A-Za-z]{2}/.test(s.replace(/\{\d+\}/g, ""));
const missing = (from: Set<string>, ...dicts: Record<string, string>[]) => [...from].map(core).filter((s) => s && wordy(s) && !/^(s|s are|is|s need|needs)$|^unexpected policy |has changed: update this step$/.test(s) && !dicts.some((d) => d[s]));

describe("Spanish covers the app", () => {
  it("has every phrase on a server-rendered screen, page title and email", () => { expect(screen.size).toBeGreaterThan(1500); expect(missing(screen, ES)).toEqual([]); });
  it("has every phrase in components that run in the browser", () => { expect(browser.size).toBeGreaterThan(50); expect(missing(browser, ES_CLIENT)).toEqual([]); });
  it("has every action result and every refusal, from the code and the database", () => { expect(message.size).toBeGreaterThan(600); expect(missing(message, ES_MESSAGES, ES)).toEqual([]); });
  it("has Spanish for every status, kind and reason the database can hold", () => {
    const sql = readdirSync("supabase/migrations").map((f) => readFileSync("supabase/migrations/" + f, "utf8")).join("\n"), words = new Set<string>(["purchase"]);
    for (const m of sql.matchAll(/\b(status|stage|kind|priority|severity|frequency|reason|outcome|problem|operating_model|industry)\s+in\s*\(([^()]*)\)/g)) for (const w of m[2]!.matchAll(/'([a-z_]+)'/g)) words.add(w[1]!);
    const unseen = new Set(["checkbox", "link", "select", "invitation", "verify_email"]);      // settings and tokens, never shown by these names
    expect([...words].filter((w) => !unseen.has(w)).map(titleCase).filter((w) => !(w in ES)).sort()).toEqual([]);
  });
  it("is never asked for before the reader's language is known (no tr() at the top of a file)", () => { expect(early).toEqual([]); });
  it("uses only gaps the English has, and is never blank", () => {
    const gaps = (s: string): string[] => s.match(/\{\d+\}/g) ?? [];
    for (const d of [ES, ES_CLIENT, ES_MESSAGES]) for (const [k, v] of Object.entries(d)) { expect(v.trim(), k).not.toBe(""); expect(gaps(v).filter((g) => !gaps(k).includes(g)), k).toEqual([]); }
  });
});
describe("translating", () => {
  const say = matcher(ES, ES_MESSAGES);
  it("fills gaps as JSX would, and leaves braces in people's data alone", () => { expect(fill("{0} of {1}", [0, null])).toBe("0 of "); expect(fill("{0}!", ["{1}"])).toBe("{1}!"); });
  it("keeps the space and separators around a phrase", () => { expect(lookup(ES, " · by {0}", ["Ana"])).toBe(" · por Ana"); });
  it("falls back to English and hides the meaning marker", () => { expect(lookup({}, "Open¦do")).toBe("Open"); expect(lookup(ES, "Open¦do")).toBe("Abrir"); expect(lookup(ES, "Open")).toBe("Abierto"); });
  it("translates finished sentences with names in them", () => {
    expect(say("Invitation sent to ann@example.com.")).toBe("Invitación enviada a ann@example.com."); expect(say("not enough stock: 3 on hand, 5 requested")).toBe("no hay stock suficiente: 3 disponibles, 5 solicitados");
    expect(say("plan limit reached: your plan includes 3 branches. Upgrade the plan to add more.")).toBe("límite del plan alcanzado: tu plan incluye 3 sucursales. Amplía el plan para añadir más."); expect(say("Cost can't be negative.")).toBe("Coste no puede ser negativo.");
  });
  it("leaves what people wrote as it is", () => { expect(say("Fix the freezer by Friday")).toBe("Fix the freezer by Friday"); expect(say("New task: Fix the freezer")).toBe("Nueva tarea: Fix the freezer"); });
});
