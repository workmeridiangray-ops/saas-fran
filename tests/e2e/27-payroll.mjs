import { until, BASE, addBranch, expect, fetchIn, inviteAndJoin, open, ownerWithCompany, q, step, summary, uniq } from "./helpers.mjs";

console.log("Time clock and payroll: clock in and out, corrections, approval, terminal punches, rates, pay run, export");
const { browser, page: p, errors } = await open(); const CO = `Pay Co ${Date.now()}`; let emp, acc, cid, run, plus = 0; const usd = (n) => `$${n.toFixed(2)}`; const e1 = uniq("payemp");
const click = (x, n) => x.getByRole("button", { name: n, exact: true }).click(), see = (x, t) => x.getByText(t).first().waitFor();
const [y, mm] = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" }).split("-").map(Number), m = mm - 1,   // the company's month, which for a few hours isn't UTC's
  iso = (d) => d.toISOString().slice(0, 10), first = iso(new Date(Date.UTC(y, m - 1, 1))), day = iso(new Date(Date.UTC(y, m - 1, 10)));
await step("a team: an employee at one branch and an accountant", async () => {
  await ownerWithCompany(p, uniq("pay"), "Pat Owner", CO); await addBranch(p, "Pier", "PR1"); [{ id: cid }] = await q("select id from companies where name = $1", [CO]);
  await q("insert into roles(company_id, name, grants) values ($1, 'Accounts', '[{\"resource\":\"people\",\"actions\":[\"view\",\"sensitive\",\"approve\",\"pay\"]}]')", [cid]); ({ page: emp } = await inviteAndJoin(p, browser, e1, "Eli Employee", "Employee")); ({ page: acc } = await inviteAndJoin(p, browser, uniq("payacc"), "Ada Accounts", "Accounts"));
}, p);
await step("the employee clocks in and out and sees no one else's pay", async () => {
  await emp.goto(BASE + "/"); const nav = emp.getByRole("navigation", { name: "Main" }); expect(await nav.getByRole("link", { name: "Payroll" }).count() === 0, "payroll is in an employee's menu"); await nav.getByRole("link", { name: "Time clock" }).click(); await see(emp, "You're not clocked in"); await click(emp, "Clock in"); await see(emp, /Clocked in at Pier since/); await click(emp, "Clock out"); await see(emp, "To approve");
  await emp.goto(BASE + "/payroll"); await see(emp, /access|permission/i); expect(await emp.getByRole("button", { name: "Calculate pay" }).count() === 0, "an employee can start a pay run");
}, emp);
await step("missing time needs a reason, then waits for approval", async () => {
  await emp.goto(BASE + "/time"); await emp.getByLabel("Day").fill(day); await emp.getByLabel("Start").fill("09:00"); await emp.getByLabel("Finish").fill("17:30"); await emp.getByLabel("Break (minutes)").fill("30"); await emp.getByLabel("Why").fill("Forgot to clock in"); await click(emp, "Save time"); await see(emp, "8 h");
}, emp);
await step("a terminal sends punches by staff number; a problem is shown, a resend changes nothing", async () => {
  await p.goto(BASE + "/time?tab=numbers"); await p.getByLabel("Staff number of Eli Employee").fill("1007"); await click(p, "Save Eli Employee"); await see(p, "Staff number saved."); await q("update subscriptions set plan_id = 'scale' where company_id = $1", [cid]);
  await p.goto(BASE + "/integrations"); const f = p.locator('form:has(button:has-text("Create key"))'); await f.getByLabel(/^Name/).fill("Clock"); await f.getByLabel(/device data/).check(); await click(p, "Create key"); const key = await p.getByLabel("Your new API key").inputValue();
  const send = async (punches) => { const r = await fetch(BASE + "/api/v1/devices/punches", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ punches }) }); return { status: r.status, body: await r.json() }; }, ago = (h) => new Date(Date.now() - h * 36e5).toISOString();
  const batch = [{ id: "b", branch: "PR1", staff: "1007", at: ago(26) }, { id: "a", branch: "PR1", staff: "1007", at: ago(30) }, { id: "c", branch: "PR1", staff: "404", at: ago(25) }], one = await send(batch); expect(one.status === 200, JSON.stringify(one)); expect(one.body.results.map((r) => r.id + r.result).join() === "ain,bout,cproblem", JSON.stringify(one.body)); await send(batch);
  expect((await q("select 1 from time_entries where company_id = $1 and source = 'device'", [cid])).length === 1, "a resend made more time"); expect((await send([{ id: "z", branch: "PR1", staff: "1007", at: "yesterday" }])).status === 422, "a bad time was accepted");
  await p.goto(BASE + "/time?tab=team"); await see(p, "Nobody active has that staff number"); await click(p, "Clear Staff number 404".replace("Staff number ", "")); await see(p, "Cleared.");
}, p);
await step("the owner approves the time; one entry is refused with a reason the employee sees", async () => {
  await p.goto(BASE + "/time?tab=team"); const boxes = p.getByRole("checkbox", { name: /Eli Employee/ }); expect(await boxes.count() === 3, `${await boxes.count()} entries`); await boxes.first().check(); await click(p, "Refuse ticked"); await see(p, /say why the time is refused/i); await until(() => boxes.first().isChecked(), "the ticked entry was forgotten after the error"); await p.getByLabel("Note about the time").fill("Only a test"); await click(p, "Refuse ticked"); await see(p, "Refused. The person has been told.");
  for (const b of await p.getByRole("checkbox", { name: /Eli Employee/ }).all()) await b.check(); await click(p, "Approve ticked"); await see(p, "Approved."); await emp.goto(BASE + "/time"); await see(emp, "Only a test");
}, p);
await step("the accountant sets a rate, but not their own", async () => {
  await acc.goto(BASE + "/payroll?tab=rates"); const set = async (who, rate) => { await acc.getByLabel("Person").selectOption({ label: who }); await acc.getByLabel("Rate (USD)").fill(rate); await acc.getByLabel("From").fill(first); await click(acc, "Save pay rate"); }; await set("Ada Accounts", "99"); await see(acc, /someone else must set your own pay/i); await set("Eli Employee", "20.00"); await see(acc, "Pay rate saved.");
}, acc);
await step("last month's run is calculated, adjusted, and needs someone else to approve", async () => {
  await acc.goto(BASE + "/payroll"); await click(acc, "Calculate pay"); await acc.getByRole("heading", { name: /PAY-0001/ }).waitFor(); run = acc.url().split("?")[0]; // On the first two days of a month the terminal's punches fall in the month being paid, so they're paid too.
  plus = Number((await q("select coalesce(sum(minutes), 0) / 60 h from time_entries where company_id = $1 and source = 'device' and work_day < date_trunc('month', app.today($1))", [cid]))[0].h); await see(acc, usd(160 + plus * 20)); await acc.getByLabel("Person", { exact: true }).selectOption({ label: "Eli Employee" }); await acc.getByLabel("What for").fill("Travel"); await acc.getByLabel("Amount (USD)").fill("12.50"); await click(acc, "Add adjustment"); await see(acc, "Adjustment added."); await see(acc, usd(172.5 + plus * 20)); expect(await acc.getByRole("button", { name: /^Approve/ }).count() === 0, "the starter can approve");
  await emp.goto(BASE + "/time?tab=pay"); await see(emp, "Nothing here yet"); await p.goto(run); await click(p, `Approve ${usd(172.5 + plus * 20)}`); await see(p, "Approved. Everyone can now see their own pay."); await emp.reload(); await see(emp, usd(172.5 + plus * 20));
}, p);
await step("the export has the figures, and only for people who may see pay", async () => {
  const url = "/api/export/payroll/" + run.split("/").pop(), r = await fetchIn(p, url), csv = r.text; expect(r.status === 200 && /PAY-0001,.*1007,Eli Employee,/.test(csv) && csv.includes(`${(8 + plus).toFixed(2)},0.00,0.00,${(160 + plus * 20).toFixed(2)},0.00,0.00,0.00,12.50,${(172.5 + plus * 20).toFixed(2)},USD`), csv.slice(0, 600)); expect((await fetchIn(emp, url)).status === 404, "an employee downloaded the payroll");
}, p);
await step("the run is marked paid and its time can't be changed", async () => { await click(p, "Mark as paid"); await see(p, "Marked as paid."); await p.goto(BASE + "/time?tab=team"); expect(await p.getByText("8 h 0").count() === 0, ""); await emp.goto(BASE + "/time"); await see(emp, "In a pay run"); }, p);
await step("no browser errors", async () => expect(errors.length === 0, errors.join(" | ")));
await browser.close(); process.exit(summary() ? 1 : 0);
