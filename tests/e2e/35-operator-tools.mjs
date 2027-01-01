import { BASE, addBranch, expect, fetchIn, inviteAndJoin, lastMailLink, open, ownerWithCompany, q, step, summary, uniq } from "./helpers.mjs";

console.log("Public pages, add-ons and discount codes, help requests, and support looking at a workspace only when allowed");
const { browser, page: owner, errors } = await open(); const T = Date.now(), co = `Ops Co ${T}`, code = `SAVE-${T}`.slice(0, 20), addon = `Ten users ${T}`; let staff, emp, cid;
const press = (p, name) => p.getByRole("button", { name, exact: true }).first().click();
await step("a customer with an employee, and a member of platform staff", async () => {
  await ownerWithCompany(owner, uniq("ops"), "Oona Owner", co); cid = (await q("select id from companies where name = $1", [co]))[0].id; await addBranch(owner, "Harbour", "HB1"); ({ page: emp } = await inviteAndJoin(owner, browser, uniq("opse"), "Eli Employee", "Employee"));
  const e = uniq("opss"); staff = await (await browser.newContext()).newPage(); staff.on("pageerror", (x) => errors.push(x.message)); await ownerWithCompany(staff, e, "Sid Support", `Staff Co ${T}`); await q("insert into platform_staff(user_id, role) select id, 'super_admin' from profiles where email = $1", [e]);
}, owner);
await step("public pages for features, industries, updates and status open without an account", async () => {
  const p = await (await browser.newContext()).newPage(); for (const u of ["/features/inspections", "/industries/retail", "/updates", "/status"]) { const r = await p.goto(BASE + u); expect(r.status() === 200, u); await p.locator("h1").waitFor(); }
  expect((await p.goto(BASE + "/features/nothing")).status() === 404, "unknown page"); await p.goto(BASE + "/welcome"); await p.getByRole("link", { name: "Printing" }).first().click(); await p.getByRole("heading", { name: "Keep jobs and machines moving" }).waitFor();
  await p.getByRole("link", { name: "Book a demonstration" }).first().click(); await p.getByLabel("Your name").fill("Dee Demo"); await p.getByLabel("Work email").fill(uniq("demo")); await p.getByLabel("Company").fill(`Demo Co ${T}`); await press(p, "Send request"); await p.getByText("Your request has been received.").waitFor(); await p.context().close();
  await staff.goto(BASE + "/platform/demos"); const c = staff.locator("section").filter({ has: staff.getByRole("heading", { name: `Demo Co ${T}` }) }).last(); await c.getByLabel("Status").selectOption("contacted"); await press(c, "Save"); await staff.getByText("Saved.").waitFor();
}, staff);
await step("staff publish an update and a problem, then resolve it", async () => {
  await staff.goto(BASE + "/platform/news"); await staff.getByLabel(/^Title( \*)?$/).last().fill(`New map ${T}`); await staff.getByLabel(/^What changed( \*)?$/).fill("Branches on a map."); await press(staff, "Publish"); await staff.getByText("Published.", { exact: true }).waitFor();
  await staff.getByLabel(/^Title( \*)?$/).first().fill(`Slow emails ${T}`); await staff.getByLabel("What people will notice").fill("Emails arrive late."); await press(staff, "Show on status page"); await staff.getByText("Shown on the status page.").waitFor();
  const p = await (await browser.newContext()).newPage(); await p.goto(BASE + "/status"); await p.getByText(`Slow emails ${T}`).waitFor(); await p.goto(BASE + "/updates"); await p.getByText(`New map ${T}`).waitFor();
  const n = staff.locator("section").filter({ has: staff.getByRole("heading", { name: `Slow emails ${T}` }) }).last(); await n.getByLabel("What has changed").fill("Fixed."); await press(n, "Resolved"); await staff.getByText("Marked as resolved.").waitFor(); await p.goto(BASE + "/status"); await p.getByRole("heading", { name: "Last 90 days" }).waitFor(); await p.context().close();
}, staff);
await step("an add-on and a code change the limits and the next invoice", async () => {
  await staff.goto(BASE + "/platform/offers"); await staff.getByLabel("Name").fill(addon); await staff.getByLabel("Price per month (USD)").fill("20.00"); await staff.getByLabel("Users", { exact: true }).fill("10"); await press(staff, "Put on sale"); await staff.getByText("Add-on on sale.").waitFor();
  await staff.getByLabel(/^Code( \*)?$/).fill(code); await staff.getByLabel("Percent off").fill("50"); await staff.getByLabel("For how many months").fill("3"); await press(staff, "Create code"); await staff.getByText("Code created.").waitFor();
  const before = (await q("select max_users, monthly_price_minor p from app.current_plan($1)", [cid]))[0]; await owner.goto(BASE + "/billing"); const o = await owner.getByLabel("Add-on", { exact: true }).locator("option").filter({ hasText: addon }).getAttribute("value"); await owner.getByLabel("Add-on", { exact: true }).selectOption(o); await owner.getByLabel("How many").fill("2"); await press(owner, "Add"); await owner.getByText("Added. Your new limits apply now.").waitFor();
  expect((await q("select max_users from app.current_plan($1)", [cid]))[0].max_users === before.max_users + 20, "limit didn't rise"); await owner.getByLabel(/^Code( \*)?$/).fill("WRONG-1"); await press(owner, "Use code"); await owner.getByText(/that code isn't valid/i).waitFor();
  await owner.getByLabel(/^Code( \*)?$/).fill(code.toLowerCase()); await press(owner, "Use code"); await owner.getByText("Discount added.").waitFor(); await owner.getByText("On your next 3 invoices").waitFor();
  await q("update subscriptions set current_period_end = now() - interval '1 minute' where company_id = $1", [cid]); await q("update company_addons set charged_from = (select current_period_end from subscriptions where company_id = $1) where company_id = $1", [cid]); await q("select app.run_renewals()");
  const inv = (await q("select id, amount_minor from platform_invoices where company_id = $1", [cid]))[0]; expect(Number(inv.amount_minor) === Math.round((Number(before.p) + 4000) / 2), `invoice ${inv.amount_minor}`); await owner.goto(BASE + `/print/invoice/${inv.id}`); await owner.getByText(`2 × ${addon}`).waitFor(); await owner.getByText(`Discount ${code}`).waitFor(); await q("select app.mark_invoice_paid($1)", [inv.id]);
}, owner);
await step("an employee asks for help, and support answers by page and email", async () => {
  await emp.goto(BASE + "/support"); await emp.getByLabel("Subject").fill("Blank printer page"); await emp.getByLabel("Details").fill("It shows nothing."); await press(emp, "Send"); await emp.getByText(/Sent. We'll answer here/).waitFor();
  await staff.goto(BASE + "/platform/support"); await staff.getByRole("row").filter({ hasText: co }).getByRole("link", { name: /Blank printer page/ }).click(); await staff.getByLabel("Your answer").fill("Let me have a look."); await press(staff, "Send answer"); await staff.getByText("Answer sent.").waitFor(); await emp.reload(); await emp.getByText("Let me have a look.").waitFor();
  await staff.goto(BASE + `/platform/companies/${cid}`); expect(await staff.getByRole("button", { name: "Open workspace" }).count() === 0, "can open without permission");
}, staff);
await step("support asks to look; only the owner can allow it", async () => {
  await staff.goto(BASE + "/platform/support?show=all"); await staff.getByRole("row").filter({ hasText: co }).getByRole("link", { name: /Blank printer page/ }).click(); await staff.getByLabel("What do you need to look at?").fill("The blank printer page"); await press(staff, "Ask for access"); await staff.getByText(/Asked\./).waitFor();
  await emp.goto(BASE + "/support"); expect(await emp.getByRole("button", { name: "Allow access" }).count() === 0, "employee can allow"); await owner.goto(BASE + "/support"); await owner.getByText("The blank printer page").waitFor(); await press(owner, "Allow access"); await owner.getByText(/Access allowed/).waitFor();
}, owner);
await step("once allowed, support can open every screen and change nothing", async () => {
  await staff.goto(BASE + `/platform/companies/${cid}`); await press(staff, "Open workspace"); await staff.getByText(/looking at a customer's workspace, read only/).waitFor(); await staff.goto(BASE + "/branches"); await staff.locator("main").getByRole("link", { name: "Harbour", exact: true }).waitFor();
  const bad = []; for (const u of ["/", "/announcements", "/approvals", "/tasks", "/checklists", "/calendar", "/handover", "/inspections", "/knowledge", "/tickets", "/organisation", "/franchise", "/projects", "/assets", "/campaigns", "/industry", "/people", "/staff", "/roster", "/time", "/payroll", "/training", "/purchasing", "/stock", "/royalties", "/reports", "/billing", "/studio", "/integrations", "/audit", "/notifications", "/search?q=harbour"]) { const r = await staff.goto(BASE + u); if (r.status() >= 500 || (await staff.getByText("Something went wrong").count())) bad.push(u); }
  if (bad.length) console.log(bad.join());
  expect(bad.length === 0, `broken for support: ${bad.join(" ")}`);
  for (const u of ["/tasks/new", "/branches/new", "/payroll", "/people/sso"]) { await staff.goto(BASE + u); expect(await staff.locator("main form").filter({ has: staff.locator("button") }).count() === 0, `${u} offers a form`); }
  const ex = await fetchIn(staff, "/api/export/company"); expect(ex.status !== 200, "support can download everything");
  const n = (await q("select count(*) n from tasks where company_id = $1", [cid]))[0].n; await staff.goto(BASE + "/"); await staff.evaluate(() => fetch("/tasks/new", { method: "POST", body: new FormData() })); expect((await q("select count(*) n from tasks where company_id = $1", [cid]))[0].n === n, "something was written");
  await press(staff, "Leave"); await staff.waitForURL(/platform\/support/);
}, staff);
await step("the owner sees it was opened and ends it, at once", async () => {
  await owner.goto(BASE + "/support"); await owner.getByText(/last opened/).waitFor(); await press(owner, "End access"); await owner.getByText("Access ended.").waitFor(); await staff.goto(BASE + `/platform/companies/${cid}`); await staff.getByText("Not allowed.", { exact: false }).waitFor();
}, owner);
await step("no browser errors", async () => expect(errors.length === 0, errors.join(" | ")));
await browser.close(); process.exit(summary() ? 1 : 0);
