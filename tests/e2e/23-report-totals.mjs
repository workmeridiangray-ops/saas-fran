import { BASE, addBranch, expect, fetchIn, open, ownerWithCompany, q, step, summary, uniq } from "./helpers.mjs";

console.log("Report totals: grouping, charts, related columns, every dataset runs, own record types");
const { browser, page: p, errors } = await open(); const CO = `Totals Co ${Date.now()}`; let cid, uid;
const go = (o) => p.goto(BASE + "/reports/builder?" + new URLSearchParams([["go", "1"], ...Object.entries(o).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : [[k, v]]))]));

await step("a company with branches in regions, tasks and purchase requests", async () => {
  await ownerWithCompany(p, uniq("totals"), "Tia Owner", CO); await addBranch(p, "Pier", "PR1"); await addBranch(p, "Hill", "HL1"); [{ cid, uid }] = await q("select c.id cid, m.user_id uid from companies c join memberships m on m.company_id = c.id where c.name = $1", [CO]);
  await q("insert into regions(company_id, name) values ($1, 'North')", [cid]); await q("update branches set region_id = (select id from regions where company_id = $1) where company_id = $1 and code = 'PR1'", [cid]); await q("insert into suppliers(company_id, name) values ($1, 'Acme')", [cid]);
  for (const [b, n] of [["PR1", 3], ["HL1", 1]]) for (let i = 0; i < n; i++) await q("insert into tasks(company_id, branch_id, title, created_by) select $1, id, $2, $3 from branches where company_id = $1 and code = $4", [cid, `T${b}${i}`, uid, b]);
  for (const [i, m, amt] of [[1, "2026-03-05", 12345], [2, "2026-03-20", 100000], [3, "2026-05-01", 5000]]) await q("insert into requisitions(company_id, branch_id, supplier_id, number, requester_id, status, total_minor, created_at) select $1, b.id, s.id, $2, $3, 'submitted', $4, $5 from branches b, suppliers s where b.company_id = $1 and s.company_id = $1 and b.code = 'PR1'", [cid, `RQ-${i}`, uid, amt, m]);
}, p);
await step("counting tasks by branch draws a chart and a table with the same numbers", async () => {
  await go({ dataset: "tasks", by: "branch", measure: "count" }); const chart = p.getByRole("img", { name: /Count by branch/ }); expect(/Pier: 3; Hill: 1/.test(await chart.getAttribute("aria-label")), await chart.getAttribute("aria-label"));
  const rows = await p.getByRole("table").locator("tbody tr").allInnerTexts(); expect(rows.map((r) => r.replace(/\s+/g, " ").trim()).join("|") === "Pier 3|Hill 1", rows.join("|"));
}, p);
await step("money adds up by month, in time order, in the company's currency", async () => {
  await go({ dataset: "requisitions", by: "created", measure: "sum", of: "total" }); await p.getByRole("img", { name: /2026-03: \$1,123\.45; 2026-05: \$50\.00/ }).waitFor(); await p.getByRole("cell", { name: "$1,123.45" }).waitFor();
}, p);
await step("rows can show related details, such as the branch's region", async () => { await go({ dataset: "tasks", col: ["title", "region"], sort: "title" }); await p.getByRole("cell", { name: "North" }).first().waitFor(); }, p);
await step("averaging needs a number to average", async () => { await go({ dataset: "tasks", by: "branch", measure: "avg" }); await p.getByText("Choose a number to add up or average.").waitFor(); }, p);
await step("every dataset runs with every column and every grouping", async () => {
  await q("insert into record_types(company_id, slug, singular, plural, statuses) values ($1, 'visits', 'Visit', 'Visits', array['Planned','Done'])", [cid]); await q("insert into custom_fields(company_id, entity, record_type_id, key, label, kind) select $1, 'records', id, 'bays', 'Bays', 'number' from record_types where company_id = $1", [cid]);
  await q("update subscriptions set plan_id = 'scale' where company_id = $1", [cid]); await p.goto(BASE + "/reports/builder"); const sets = await p.getByRole("group", { name: "Report about" }).getByRole("link").evaluateAll((l) => l.map((a) => new URL(a.href).searchParams.get("dataset"))); expect(sets.length === 12, sets.join());
  for (const s of sets) {
    await p.goto(BASE + "/reports/builder?dataset=" + encodeURIComponent(s)); const cols = await p.locator("input[name=col]").evaluateAll((l) => l.map((x) => x.value)), by = await p.locator("select[name=by] option").evaluateAll((l) => l.map((x) => x.value).filter(Boolean)), of = await p.locator("select[name=of] option").evaluateAll((l) => l.map((x) => x.value).filter(Boolean));
    const urls = [new URLSearchParams([["dataset", s], ["go", "1"], ...cols.slice(0, 14).map((c) => ["col", c])]), ...by.map((b) => new URLSearchParams({ dataset: s, go: "1", by: b, measure: "count" })), ...of.map((o) => new URLSearchParams({ dataset: s, go: "1", by: by[0], measure: "sum", of: o }))];
    const bad = await p.evaluate(async (us) => (await Promise.all(us.map(async (u) => { const r = await fetch("/reports/builder?" + u); const t = await r.text(); return r.ok && /Report preview|Nothing matches/.test(t) ? null : `${r.status} ${u}`; }))).filter(Boolean), urls.map(String)); expect(bad.length === 0, bad.slice(0, 3).join(" ; "));
  }
}, p);
await step("a total can be saved, downloaded and found again", async () => {
  await go({ dataset: "tasks", by: "branch", measure: "count" }); await p.getByLabel("Report name").fill("Tasks per branch"); await p.getByRole("button", { name: "Save report" }).click(); await p.getByText("Report saved.").waitFor(); await p.getByText("Tasks · totals").waitFor();
  const [{ id }] = await q("select id from custom_reports where company_id = $1", [cid]), r = await fetchIn(p, `/api/export/custom/${id}`); expect(r.text === "Branch,Count\r\nPier,3\r\nHill,1\r\n", JSON.stringify(r.text));
}, p);
await step("no browser errors", async () => expect(errors.length === 0, errors.join(" | ")));
await browser.close(); process.exit(summary() ? 1 : 0);
