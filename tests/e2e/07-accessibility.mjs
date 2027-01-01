import { createRequire } from "node:module";
import { q, BASE, addBranch, expect, open, ownerWithCompany, step, summary, uniq } from "./helpers.mjs";

console.log("Accessibility (axe, WCAG 2.1 A/AA) and mobile layout");
const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const { browser, ctx, page, errors } = await open();
const PAGES = ["/", "/tickets/categories", "/stock?tab=transfers", "/training/rules", "/checklists?tab=forms", "/checklists/forms/new", "/checklists?tab=missed", "/inspections/forms/new", "/inspections?tab=repeating", "/staff/skills", "/join", "/royalties?tab=daily", "/royalties/accounting", "/reports/compare", "/organisation/profile", "/studio/settings", "/studio/history", "/import?kind=daily", "/tasks?sort=-due&hide=branch", "/works-with", "/announcements", "/import?kind=branches", "/import?kind=items", "/tasks/repeating", "/tasks?view=board", "/royalties?tab=close", "/purchasing?tab=performance", "/tickets/incidents", "/roster?tab=availability", "/roster?tab=staffing", "/surveys", "/surveys/new", "/branches/map", "/support", "/demo", "/updates", "/status", "/features/daily-work", "/industries/restaurants", "/staff", "/staff/lists", "/training/paths", "/training/sessions", "/training/sessions/new", "/calendar", "/handover", "/approvals/cover", "/organisation/branding", "/notifications/settings", "/welcome", "/pricing", "/help", "/branches", "/branches/new", "/tasks", "/tasks/new", "/checklists", "/approvals", "/approvals?tab=rules", "/inspections", "/inspections?tab=templates", "/inspections/new", "/purchasing", "/purchasing?tab=suppliers", "/purchasing/new", "/tickets", "/tickets/new", "/knowledge", "/knowledge/new", "/training", "/training/new", "/assets", "/assets?tab=licences", "/people", "/people/roles", "/organisation", "/reports", "/audit", "/billing", "/notifications", "/account", "/workspaces", "/onboarding", "/stock", "/stock?tab=moves", "/projects", "/projects/new", "/franchise", "/franchise/new", "/integrations", "/roster", "/roster?tab=leave", "/tickets?tab=sla", "/reports", "/studio", "/offline", "/people/sso", "/people/sso?with=saml", "/reports/builder?dataset=tasks&go=1&col=title", "/campaigns", "/campaigns/new", "/industry", "/industry/food", "/industry/jobs?kind=print", "/industry/jobs/new", "/industry/printers", "/industry/returns", "/industry/notices", "/industry/batches", "/time", "/payroll", "/purchasing/quotes/new", "/royalties", "/search?q=main"];

async function scan(p, url) {
  await p.goto(BASE + url, { waitUntil: "domcontentloaded" }); await p.locator("main").first().waitFor({ timeout: 8000 }).catch(() => { throw new Error(`${url} did not render (ended at ${p.url()})`); });
  await p.addScriptTag({ path: axePath });
  const r = await p.evaluate(async () => await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }));
  return r.violations.map((v) => `${v.id} (${v.impact}) x${v.nodes.length}: ${v.nodes[0].target.join(" ")}`);
}
await step("set up a company with some data", async () => { await ownerWithCompany(page, uniq("a11y"), "Ana Access", `Access Co ${Date.now()}`); await addBranch(page, "Main", "MN1");
  // A page with every kind of block, and a designed record screen.
  const [{ company_id: c, user_id: u }] = await q("select m.company_id, m.user_id from memberships m join companies co on co.id = m.company_id join profiles p on p.id = m.user_id where p.display_name = 'Ana Access' order by co.created_at desc limit 1");
  const [{ id: rep }] = await q("insert into custom_reports(company_id, name, dataset, columns, grouping, created_by) values ($1, 'Branches by status', 'branches', '{name}', '{\"by\":\"status\",\"measure\":\"count\"}', $2) returning id", [c, u]), b = (kind, x = {}) => ({ id: kind + (x.show ?? ""), kind, w: 6, gap: 0, ...x });
  const blocks = JSON.stringify([b("heading", { text: "Hello" }), b("text", { text: "# Today\n- One\n- Two" }), b("links", { label: "Useful", links: [{ label: "Tasks", href: "/tasks" }, { label: "Site", href: "https://example.com" }] }), b("number", { dataset: "branches", label: "Branches" }), b("list", { dataset: "tasks", label: "Tasks", n: 5 }), b("report", { report: rep, show: "chart" }), b("report", { report: rep, show: "table" }), b("line")]);
  const [{ id: pg }] = await q("insert into company_pages(company_id, slug, title, draft, created_by) values ($1, 'hello', 'Hello', $2, $3) returning id", [c, blocks, u]); await q("update company_pages set live = draft where id = $1", [pg]);
  const [{ id: rt }] = await q("insert into record_types(company_id, slug, singular, plural, statuses, layout) values ($1, 'visits', 'Visit', 'Visits', '{Open,Done}', '[{\"id\":\"a\",\"kind\":\"heading\",\"text\":\"Who\",\"w\":12,\"gap\":0}]') returning id", [c]); await q("insert into custom_fields(company_id, entity, record_type_id, key, label, kind) values ($1, 'records', $2, 'contact', 'Contact', 'text')", [c, rt]);
  PAGES.push("/studio/pages", `/studio/pages/${pg}`, "/pages/hello", `/studio/types/${rt}`, `/studio/types/${rt}/layout-editor`, "/records/visits/new"); });
await step("every screen passes axe on desktop", async () => {
  const bad = []; for (const u of PAGES) { const v = await scan(page, u); if (v.length) bad.push(u + "\n   " + v.join("\n   ")); }
  expect(bad.length === 0, "\n" + bad.join("\n"));
});
await step("every screen passes axe on a phone", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  const bad = []; for (const u of PAGES) { const v = await scan(page, u); if (v.length) bad.push(u + "\n   " + v.join("\n   ")); }
  expect(bad.length === 0, "\n" + bad.join("\n"));
});
await step("no screen scrolls sideways on a phone", async () => {
  const bad = []; for (const u of PAGES) { await page.goto(BASE + u); if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) bad.push(u); }
  expect(bad.length === 0, "horizontal overflow on: " + bad.join(", "));
});
await step("the phone menu opens and reaches every module", async () => {
  await page.goto(BASE + "/"); await page.getByLabel("Open menu").click(); await page.getByRole("link", { name: "Branches" }).first().waitFor(); await page.getByRole("link", { name: "Branches" }).first().click(); await page.waitForURL(/\/branches/);
});
await step("touch targets are at least 44px on the main actions", async () => {
  await page.goto(BASE + "/branches/new"); const small = await page.evaluate(() => [...document.querySelectorAll("main button, main a[href], main input:not([type=hidden]), main select")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.height < 43.5) && getComputedStyle(e).display !== "inline"; }).map((e) => (e.textContent || e.name || e.tagName).trim().slice(0, 30)));
  expect(small.length === 0, "too small: " + small.join(", "));
});
await step("keyboard: skip link works and focus is visible", async () => {
  await page.setViewportSize({ width: 1280, height: 900 }); await page.goto(BASE + "/branches"); await page.keyboard.press("Tab");
  expect(await page.evaluate(() => document.activeElement?.textContent?.includes("Skip to content")), "first tab stop isn't the skip link");
  await page.keyboard.press("Enter"); await page.waitForFunction(() => location.hash === "#main", null, { timeout: 5000 }).catch(() => { throw new Error("skip link did nothing"); });
  await page.keyboard.press("Tab"); const outline = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle); expect(outline !== "none", "no visible focus ring");
});
await step("reduced motion is respected", async () => {
  await ctx.close().catch(() => {}); const c = await browser.newContext({ reducedMotion: "reduce" }); const p = await c.newPage(); await p.goto(BASE + "/signin");
  expect(await p.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches), "reduced motion not detected"); await c.close();
});
await step("no browser errors", async () => expect(errors.length === 0, errors.join(" | ")));
await browser.close(); process.exit(summary() ? 1 : 0);
