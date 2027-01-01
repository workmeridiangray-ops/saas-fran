import { BASE, addBranch, expect, fetchIn, inviteAndJoin, localDay, open, ownerWithCompany, q, step, summary, uniq } from "./helpers.mjs";
import { startFakeStripe } from "./fakes/stripe.mjs";

console.log("Company settings, modules, numbering, daily sales, accounting, comparisons, table columns, refunds, health and public pages");
const stripe = await startFakeStripe({ app: BASE, secret: process.env.STRIPE_WEBHOOK_SECRET ?? "whsec_standin" });
const { browser, page: owner, errors } = await open(); const T = Date.now(), co = `Setup Co ${T}`; let mgr, staff, cid, hb, inv, ex = 0;
const press = (p, name) => p.getByRole("button", { name, exact: true }).first().click(), f = (p, l) => p.getByLabel(new RegExp(`^${l}( \\*)?$`)).first();
const cron = (k) => fetch(`${BASE}/api/cron/${k}`, { method: "POST", headers: { Authorization: "Bearer test-cron-secret-0123456789" } });
await step("a company, two branches, a branch manager and platform staff", async () => {
  await ownerWithCompany(owner, uniq("setupo"), "Oona Owner", co); cid = (await q("select id from companies where name = $1", [co]))[0].id; await q("update subscriptions set plan_id = 'scale', plan_version = (select max(version) from plan_versions where plan_id = 'scale') where company_id = $1", [cid]); hb = await addBranch(owner, "Harbour", "HB1"); await addBranch(owner, "Hilltop", "HT1");
  ({ page: mgr } = await inviteAndJoin(owner, browser, uniq("setupm"), "Mia Manager", "Branch manager"));
  const e = uniq("setups"); staff = await (await browser.newContext()).newPage(); staff.on("pageerror", (x) => errors.push(x.message)); await ownerWithCompany(staff, e, "Sid Staff", `Staff Co ${T}`); await q("insert into platform_staff(user_id, role) select id, 'super_admin' from profiles where email = $1", [e]);
}, owner);
await step("the company profile is saved, and the change is in the set-up history", async () => {
  await owner.goto(BASE + "/organisation"); await owner.getByRole("link", { name: "Company profile" }).click(); await owner.getByLabel("Financial year starts in").selectOption("4"); await owner.getByLabel(/Till difference to allow/).fill("2.00"); await press(owner, "Save"); await owner.getByText("Company profile saved.").waitFor();
  const c = (await q("select fiscal_year_start_month m, till_tolerance_minor t from companies where id = $1", [cid]))[0]; expect(c.m === 4 && Number(c.t) === 200, JSON.stringify(c));
  await owner.goto(BASE + "/studio/history"); await owner.getByRole("cell", { name: /Company profile and modules/ }).first().waitFor();
}, owner);
await step("a module switched off leaves the menu and comes back with everything in it", async () => {
  await owner.goto(BASE + "/studio"); await owner.getByRole("link", { name: "Modules and numbering" }).click(); await owner.getByRole("checkbox", { name: "Tickets" }).uncheck(); await press(owner, "Save modules"); await owner.getByText("Modules saved.").waitFor();
  await owner.goto(BASE + "/tickets"); await owner.getByText(/Your company has switched off/).waitFor(); expect(await owner.getByRole("navigation").getByRole("link", { name: "Tickets", exact: true }).count() === 0, "still in the menu");
  await owner.goto(BASE + "/studio/settings"); await owner.getByRole("checkbox", { name: "Tickets" }).check(); await press(owner, "Save modules"); await owner.getByText("Modules saved.").waitFor(); await owner.goto(BASE + "/tickets"); await owner.getByRole("heading", { name: "Tickets", level: 1 }).waitFor();
}, owner);
await step("tickets take the company's own numbering", async () => {
  await owner.goto(BASE + "/studio/settings"); const form = owner.locator("form").filter({ has: owner.getByText("Tickets", { exact: true }) }).filter({ has: owner.getByLabel("Prefix") }).first();
  await form.getByLabel("Prefix").fill("HELP"); await form.getByLabel("Next number").fill("500"); await form.getByRole("button").click(); await owner.getByText("Numbering saved.").waitFor();
  await owner.goto(BASE + "/tickets/new"); await f(owner, "Title").fill("Door sticks"); await owner.locator("main form button[type=submit], main form button:not([type])").last().click(); await owner.waitForURL(/tickets\/[0-9a-f-]{36}/); expect((await q("select number from tickets where company_id = $1", [cid]))[0].number === "HELP-0500", "number");
}, owner);
await step("a manager sends a day; a gap needs words; the owner sends it back, then checks it", async () => {
  const day = localDay(-1); await mgr.goto(BASE + "/"); await mgr.getByRole("link", { name: "Sales & royalties" }).first().click(); await mgr.getByRole("link", { name: "Daily sales", exact: true }).waitFor(); expect(await mgr.getByRole("link", { name: "Statements" }).count() === 0, "statements offered without the permission"); await mgr.goto(BASE + "/royalties?tab=daily"); await mgr.getByLabel(/^Branch( \*)?$/).first().selectOption({ label: "Harbour" }); await f(mgr, "Day").fill(day); await mgr.getByLabel(/^Sales \(USD\)/).fill("1000"); await mgr.getByLabel(/^Cash counted/).fill("300"); await mgr.getByLabel(/Card total/).fill("650"); await press(mgr, "Send");
  await mgr.getByText(/The money doesn.t match the till/i).first().waitFor(); expect((await q("select 1 from daily_sales where company_id = $1", [cid])).length === 0, "saved with an unexplained gap");
  await mgr.goto(BASE + "/royalties?tab=daily"); await mgr.getByLabel(/^Branch( \*)?$/).first().selectOption({ label: "Harbour" }); await f(mgr, "Day").fill(day); await mgr.getByLabel(/^Sales \(USD\)/).fill("1000"); await mgr.getByLabel(/^Cash counted/).fill("300"); await mgr.getByLabel(/Card total/).fill("650"); await f(mgr, "Note").fill("Fifty short, counted twice"); await press(mgr, "Send"); await mgr.getByText("Daily sales sent.").waitFor();
  await owner.goto(BASE + "/royalties?tab=daily"); await owner.getByText("Send back").first().click(); await owner.getByLabel("What needs another look").fill("Look under the tray"); await owner.getByRole("button", { name: "Send back" }).click(); await owner.getByText("Sent back.").waitFor();
  await q("update daily_sales set status = 'submitted' where company_id = $1", [cid]); await owner.goto(BASE + "/royalties?tab=daily"); await owner.getByRole("button", { name: /^Checked: Harbour/ }).click(); await owner.getByText("Marked as checked.").waitFor();
}, mgr);
await step("a till file is imported and last month is added up from its days", async () => {
  const m = (await q("select to_char(date_trunc('month', app.today($1)) - interval '1 month', 'YYYY-MM') m", [cid]))[0].m;
  await owner.goto(BASE + "/import?kind=daily"); await owner.locator("textarea").first().fill(`branch,date,total,returns,cash,card\nHB1,${m}-03,1500.00,100.00,400,1000\nHB1,${m}-04,600.00,0,600,0\nHB1,${m}-05,100,0,50,0`); await press(owner, "Check"); await owner.getByText(/Say why in the note/).waitFor();
  await owner.locator("textarea").first().fill(`branch,date,total,returns,cash,card\nHB1,${m}-03,1500.00,100.00,400,1000\nHB1,${m}-04,600.00,0,600,0`); await press(owner, "Check"); await press(owner, "Import 2"); await owner.getByText("2 added.").waitFor();
  await owner.goto(BASE + "/royalties?tab=daily"); await owner.getByRole("button", { name: "Make the report" }).first().click(); await owner.getByText("Monthly sales added up from the daily reports.").waitFor();
  if (localDay(-1).startsWith(m)) ex = 1000;   // on the 1st, yesterday's report belongs to last month as well
  const r = (await q("select gross_minor g, exclusions_minor e from sales_reports where company_id = $1", [cid]))[0]; expect(Number(r.g) === 210000 + ex * 100 && Number(r.e) === 10000, JSON.stringify(r));
}, owner);
await step("the accounting file balances and carries the company's own codes", async () => {
  await owner.goto(BASE + "/royalties"); await owner.getByRole("link", { name: "Accounting export" }).first().click(); await owner.getByLabel("Sales", { exact: true }).fill("4000"); await press(owner, "Save codes"); await owner.getByText("Account codes saved.").waitFor(); await owner.getByRole("cell", { name: "Sales, own branch" }).waitFor();
  const href = await owner.getByRole("link", { name: "Download CSV" }).getAttribute("href"), csv = (await fetchIn(owner, href)).text, rows = csv.trim().split(/\r?\n/).slice(1).map((l) => l.split(",").map((c) => c.replaceAll('"', ""))); const sum = (i) => rows.reduce((n, r) => n + Number(r.at(i) || 0), 0);
  expect(rows.length === 2 && sum(-3) === 2000 + ex && sum(-2) === 2000 + ex && csv.includes("4000"), csv); expect((await fetchIn(mgr, href)).status === 403, "a branch manager can't export the books");
}, owner);
await step("branches are compared with the month before, sorted, and downloaded", async () => {
  await owner.goto(BASE + "/reports"); await owner.getByRole("link", { name: "Compare", exact: true }).click(); await owner.getByRole("link", { name: /Net sales/ }).click(); await owner.waitForURL(/sort=-sales/); await owner.locator("main").getByRole("columnheader", { name: /Net sales/ }).waitFor(); await owner.locator("th[aria-sort=descending]").waitFor();
  expect(/Harbour/.test(await owner.locator("tbody tr").first().innerText()) && (await owner.locator("tbody tr").first().innerText()).includes((2000 + ex).toLocaleString("en-US")), await owner.locator("tbody").innerText()); await owner.getByRole("link", { name: "Regions" }).click(); await owner.getByText("No region").waitFor();
  const csv = await fetchIn(owner, "/api/compare?by=branch&period=last_month"); expect(csv.status === 200 && new RegExp(`Harbour.*${2000 + ex}\\.00`).test(csv.text), csv.text); expect((await fetchIn(owner, "/api/compare?by=evil")).status === 400, "unknown grouping");
}, owner);
await step("tables sort, hide columns, and ignore nonsense in the address", async () => {
  for (const t of ["Alpha job", "Zulu job"]) { await owner.goto(BASE + "/tasks/new"); await f(owner, "Title").fill(t); await owner.locator("main form button").last().click(); await owner.waitForURL((u) => !u.pathname.endsWith("/new")); }
  await owner.goto(BASE + "/tasks"); await owner.getByRole("link", { name: "Task", exact: true }).click(); await owner.locator("th[aria-sort=ascending]").waitFor(); expect(/Alpha/.test(await owner.locator("tbody tr").first().innerText()), "ascending"); await owner.getByRole("link", { name: "Task", exact: true }).click(); await owner.locator("th[aria-sort=descending]").waitFor(); expect(/Zulu/.test(await owner.locator("tbody tr").first().innerText()), "descending");
  await owner.getByText("Columns", { exact: true }).click(); await owner.getByRole("link", { name: /^Priority ?: shown/ }).click(); await owner.waitForURL(/hide=priority/); await owner.getByText("Columns (1 hidden)").waitFor(); expect(await owner.getByRole("columnheader", { name: "Priority" }).count() === 0, "column still there"); await owner.locator("th[aria-sort=descending]").waitFor();
  for (const u of ["/tasks?sort=evil;drop&hide=x", "/tickets?sort=-due&hide=type,branch", "/branches?sort=-score&hide=region"]) { await owner.goto(BASE + u); await owner.locator("main table").waitFor(); }
}, owner);
await step("records opened lately are in the menu and forgotten at sign-out", async () => {
  await owner.goto(BASE + `/branches/${hb}`); await owner.locator("main h1").waitFor(); await owner.waitForTimeout(700); await owner.goto(BASE + "/"); await owner.getByRole("navigation", { name: "Recent" }).getByRole("link", { name: /Harbour/ }).waitFor();
  await staff.goto(BASE + "/"); expect(await staff.getByRole("navigation", { name: "Recent" }).count() === 0, "someone else's list");
  const p = await owner.context().newPage(); await p.goto(BASE + "/signin?switch=1"); if (/signin/.test(p.url())) { await p.waitForTimeout(400); expect(!(await p.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("nm-recent:")))), "kept after sign-out"); } await p.close();
}, owner);
await step("an invoice paid by card is refunded in part, through Stripe, once", async () => {
  await q("update subscriptions set current_period_end = now() - interval '1 minute' where company_id = $1", [cid]); await cron("renewals"); inv = (await q("select id, amount_minor from platform_invoices where company_id = $1", [cid]))[0];
  await owner.goto(BASE + "/billing"); await press(owner, "Pay by card"); await owner.getByRole("button", { name: "Pay now" }).click(); await owner.getByText("Payment received").waitFor();
  const give = async (amount, why) => { await staff.goto(BASE + `/platform/invoices/${inv.id}`); await staff.getByLabel(/^Amount/).fill(amount); await f(staff, "Reason").fill(why); await staff.getByLabel("How", { exact: true }).selectOption("card"); await press(staff, "Write credit note"); await staff.getByText("Credit note written.").waitFor(); };
  await give("50.00", "Two days of trouble"); await staff.getByText("Sent back", { exact: true }).waitFor(); expect(stripe.refunds.length === 1 && stripe.refunds[0].amount === 5000, JSON.stringify(stripe.refunds));
  stripe.mode.refund = "lost"; await give("20.00", "One more day"); await staff.getByText("On its way", { exact: true }).waitFor(); stripe.mode.refund = "ok"; await press(staff, "Ask Stripe again"); await staff.getByText("Checked with Stripe.").waitFor(); expect(stripe.refunds.length === 2, "the lost answer was paid twice"); expect(await staff.getByText("On its way", { exact: true }).count() === 0, "still pending");
  stripe.mode.refund = "refuse"; await give("10.00", "Goodwill"); await staff.getByText("The card's bank refused the refund.").waitFor(); stripe.mode.refund = "ok";
  await staff.getByLabel(/^Amount/).fill("99999"); await f(staff, "Reason").fill("Too much"); await press(staff, "Write credit note"); await staff.getByText(/more than is left on the invoice/i).waitFor();
  await owner.goto(BASE + "/billing"); await owner.getByText("$70.00 credited").waitFor(); await owner.goto(BASE + `/print/invoice/${inv.id}`); await owner.getByText(/Two days of trouble/).waitFor(); expect(await owner.getByText(/Goodwill/).count() === 0, "a refund that failed is shown to the customer");
  expect((await owner.goto(BASE + `/platform/invoices/${inv.id}`)).url().includes("/platform/") === false || (await owner.getByText("Give money back").count()) === 0, "a customer can refund themselves");
}, staff);
await step("job history shows on the health page, and one failing job doesn't stop the others", async () => {
  expect((await cron("webhooks")).status === 200, "minute job"); await staff.goto(BASE + "/platform/health"); await staff.getByRole("cell", { name: "Renewals and invoices" }).waitFor();
  const n = async () => Number((await q("select count(*) n from job_runs where job = 'reports' and ok"))[0].n), before = await n();
  await q("insert into job_runs(job, started_at, finished_at, ok, problem) values ('maintenance', now() - interval '1 second', now(), false, $1)", [`Disk went away ${T}`]); await staff.reload(); await staff.getByText(`Disk went away ${T}`).waitFor(); await cron("renewals"); expect(await n() > before, "the last job didn't run");
}, staff);
await step("terms are public only once published, and keep their earlier versions", async () => {
  const p = await (await browser.newContext()).newPage(); await q("delete from site_pages where key = 'cancellation'"); expect((await p.goto(BASE + "/legal/cancellation")).status() === 404, "unpublished page is public"); expect((await p.goto(BASE + "/legal/nothing")).status() === 404, "unknown page");
  const put = async (body) => { await staff.goto(BASE + "/platform/pages?edit=cancellation"); await f(staff, "Text").fill(body); await staff.getByRole("button", { name: /^Publish/ }).click(); await staff.getByText("Published.", { exact: true }).waitFor(); };
  await put("# Leaving\n\nCancel whenever you like.\n\n- No fee <script>alert(1)</script>"); await p.goto(BASE + "/legal/cancellation"); await p.getByRole("heading", { name: "Leaving" }).waitFor(); await p.getByRole("listitem").filter({ hasText: "No fee <script>" }).waitFor();
  await put("# Leaving\n\nCancel with thirty days of notice."); await p.goto(BASE + "/welcome"); await p.getByRole("contentinfo").getByRole("link", { name: "Subscription and cancellation" }).click(); await p.getByText("thirty days of notice").waitFor(); await p.getByText("Earlier versions").click(); await p.getByRole("link", { name: /^Version 1/ }).click(); await p.getByText("whenever you like").waitFor(); await p.getByText("This is an earlier version.").waitFor();
  await staff.goto(BASE + "/platform/pages"); await staff.getByRole("button", { name: /^Hide Subscription/ }).click(); await staff.getByText("Taken down.").waitFor(); expect((await p.goto(BASE + "/legal/cancellation")).status() === 404, "hidden page is public"); expect((await p.goto(BASE + "/works-with")).status() === 200, "works-with"); await q("delete from site_pages where key = 'cancellation'"); await p.context().close();
}, staff);
await step("no browser errors", async () => expect(errors.length === 0, errors.join(" | ")));
stripe.close(); await browser.close(); process.exit(summary() ? 1 : 0);
