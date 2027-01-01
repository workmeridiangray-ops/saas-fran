import { BASE, addBranch, expect, inviteAndJoin, open, ownerWithCompany, q, step, summary, uniq } from "./helpers.mjs";

console.log("People limited to one branch: training, documents, checklists, buying, leave and approvals at their branch only");
const { browser, page: owner, errors } = await open(); const co = `Limit Co ${Date.now()}`; let mgr, emp, cid, pier, item;
const press = (p, name) => p.getByRole("button", { name, exact: true }).first().click();
await step("a manager and an employee join, limited to one of two branches", async () => {
  await ownerWithCompany(owner, uniq("lim"), "Olive Owner", co); cid = (await q("select id from companies where name = $1", [co]))[0].id;
  pier = await addBranch(owner, "Pier", "P1"); await addBranch(owner, "Hill", "H1");
  const a = uniq("limm"), b = uniq("lime"); ({ page: mgr } = await inviteAndJoin(owner, browser, a, "Mo Manager", "Branch manager")); ({ page: emp } = await inviteAndJoin(owner, browser, b, "Em Employee", "Employee"));
  await q("update memberships m set branch_ids = array[$2]::uuid[], approval_limit_minor = 500000 from profiles p where p.id = m.user_id and m.company_id = $1 and p.email = any($3)", [cid, pier, [a, b]]);
  const me = (await q("select m.user_id from memberships m where m.company_id = $1 order by m.created_at limit 1", [cid]))[0].user_id;
  await q("insert into courses(company_id, title, lesson, status, questions) values ($1, 'Knife safety', 'Cut away from you.', 'published', '[]')", [cid]).catch(async () => q("insert into courses(company_id, title) values ($1, 'Knife safety')", [cid]));
  await q("insert into enrolments(company_id, course_id, user_id) select c.company_id, c.id, p.id from courses c, profiles p where c.company_id = $1 and p.email = $2", [cid, b]);
  await q("insert into documents(company_id, title, status, created_by) values ($1, 'How we open', 'published', $2)", [cid, me]);
  const sup = (await q("insert into suppliers(company_id, name) values ($1, 'Beans Ltd') returning id", [cid]))[0].id; item = (await q("insert into catalog_items(company_id, supplier_id, sku, name, unit_price_minor) values ($1,$2,'BEAN','Beans',500) returning id", [cid, sup]))[0].id;
}, owner);
await step("the employee sees the company's documents and courses", async () => {
  await emp.goto(BASE + "/knowledge"); await emp.getByText("How we open").first().waitFor(); await emp.goto(BASE + "/training"); await emp.getByText("Knife safety").first().waitFor();
}, emp);
await step("the manager gets today's checklists for their branch only", async () => {
  await mgr.goto(BASE + "/checklists"); await mgr.getByText("Opening checklist").first().waitFor(); const t = await mgr.locator("main").innerText(); expect(t.includes("Pier") && !t.includes("Hill"), t.slice(0, 400));
}, mgr);
await step("the manager can buy for the branch, and it goes for approval", async () => {
  await mgr.goto(BASE + "/purchasing/new"); await mgr.getByText("Beans Ltd").first().waitFor({ state: "attached" }); const sup = (await q("select supplier_id from catalog_items where id = $1", [item]))[0].supplier_id;
  await mgr.goto(BASE + `/purchasing/new?supplier=${sup}`); await mgr.locator(`[name="qty:${item}"]`).fill("3"); const b = mgr.locator('select[name="branch_id"]'); if (await b.count()) { expect((await b.innerText()).includes("Pier") && !(await b.innerText()).includes("Hill"), "other branch offered"); await b.selectOption({ label: "Pier" }); }
  await mgr.getByRole("button", { name: /Submit/ }).click(); await mgr.getByText("Submitted for approval.").waitFor(); expect((await q("select count(*)::int n from requisition_lines where company_id = $1", [cid]))[0].n === 1, "no line");
}, mgr);
await step("the manager sees and approves their own team's leave", async () => {
  await emp.goto(BASE + "/roster?tab=leave"); await emp.locator('[name="from"]').fill("2030-06-03"); await emp.locator('[name="to"]').fill("2030-06-04"); await emp.getByRole("button", { name: /Request/ }).first().click(); await emp.getByText(/Leave requested/).waitFor();
  await mgr.goto(BASE + "/roster?tab=approvals"); await mgr.getByText("Em Employee").first().waitFor(); await press(mgr, "Approve"); await mgr.getByText("No leave waiting for you").waitFor(); expect((await q("select status from leave_requests where company_id = $1", [cid]))[0].status === "approved", "not approved");
}, mgr);
await step("nothing of the other branch opens", async () => {
  const hill = (await q("select id from branches where company_id = $1 and name = 'Hill'", [cid]))[0].id; await mgr.goto(BASE + `/branches/${hill}`); expect(!(await mgr.locator("main").innerText()).includes("H1"), "the other branch is visible");
}, mgr);
await step("no browser errors", async () => expect(errors.length === 0, errors.join(" | ")));
await browser.close(); process.exit(summary() ? 1 : 0);
