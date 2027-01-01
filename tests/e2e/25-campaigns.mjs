import { localDay, BASE, addBranch, expect, inviteAndJoin, open, ownerWithCompany, q, step, summary, uniq } from "./helpers.mjs";

console.log("Campaigns: brief -> approval -> branch joins and adapts -> proof -> results -> comparison");
const { browser, page: p, errors } = await open(); const CO = `Camp Co ${Date.now()}`, NAME = "Summer menu"; let mk, bm, url; const today = localDay(), later = localDay(9), png = { name: "poster.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") };
await step("a marketer and a branch manager join", async () => {
  await ownerWithCompany(p, uniq("camp"), "Cy Owner", CO); await addBranch(p, "Pier", "PR1"); await addBranch(p, "Hill", "HL1"); const [{ id: cid }] = await q("select id from companies where name = $1", [CO]);
  await q("insert into roles(company_id, name, grants) values ($1, 'Marketing', '[{\"resource\":\"marketing\",\"actions\":[\"view\",\"create\",\"edit\"]},{\"resource\":\"branches\",\"actions\":[\"view\"]}]')", [cid]);
  ({ page: mk } = await inviteAndJoin(p, browser, uniq("campmk"), "Mia Marketer", "Marketing")); const e = uniq("campbm"); ({ page: bm } = await inviteAndJoin(p, browser, e, "Ben Manager", "Branch manager"));
  await q("update memberships set branch_ids = array(select id from branches where company_id = $1 and code = 'PR1') where company_id = $1 and user_id = (select id from identity.users where email = $2)", [cid, e]);
}, p);
await step("the marketer writes a campaign with steps and branches", async () => {
  await mk.goto(BASE + "/campaigns"); await mk.getByRole("link", { name: "New campaign" }).click(); await mk.getByLabel("Campaign name").fill(NAME); await mk.getByLabel("Starts").fill(today); await mk.getByLabel("Ends").fill(later); await mk.getByLabel("Budget (USD)").fill("1200"); await mk.getByLabel("Brief").fill("Push the summer menu."); await mk.getByLabel("What each branch does").fill("Window poster | proof\nBrief the team"); await mk.getByLabel("Pier").check(); await mk.getByLabel("Hill").check(); await mk.getByRole("button", { name: "Save campaign" }).click(); await mk.getByRole("heading", { name: NAME }).waitFor(); url = mk.url().split("?")[0];
  await mk.getByRole("button", { name: "Send for approval" }).click(); await mk.getByText("Waiting for someone other than the author").waitFor(); expect(await mk.getByRole("button", { name: /Approve/ }).count() === 0, "the author can approve");
}, mk);
await step("it can be sent back with a note, changed and approved by someone else", async () => {
  await p.goto(url); await p.getByLabel("What needs to change").fill("Mention the kids' menu"); await p.getByRole("button", { name: "Send back" }).click(); await p.getByText("Sent back with your note.").waitFor();
  await mk.goto(url); await mk.getByText("Mention the kids' menu").waitFor(); await mk.getByRole("link", { name: "Edit" }).click(); await mk.getByLabel("Brief").fill("Push the summer and kids' menus."); await mk.getByRole("button", { name: "Save campaign" }).click(); await mk.getByRole("button", { name: "Send for approval" }).click(); await mk.getByText("Sent for approval.").waitFor();
  await p.goto(url); await p.getByRole("button", { name: "Approve and send to branches" }).click(); await p.getByText("Approved.").waitFor();
}, p);
await step("the branch manager is told, joins and asks for a change", async () => {
  await bm.goto(BASE + "/notifications"); await bm.getByText("New campaign: " + NAME).waitFor(); await bm.goto(url); expect(await bm.getByRole("table").getByText("Hill").count() === 0, "sees another branch"); await bm.locator("main").getByRole("link", { name: "Pier", exact: true }).click(); await bm.getByLabel(/^Change you'd like/).fill("Poster in Spanish"); await bm.getByRole("button", { name: "Join campaign" }).click(); await bm.getByText("Change waiting for a decision").waitFor(); expect(await bm.getByRole("button", { name: "Approve change" }).count() === 0, "can approve own change");
}, bm);
await step("the centre approves the change", async () => { await p.goto(url); await p.getByText("Change to decide").waitFor(); await p.locator("main").getByRole("link", { name: "Pier", exact: true }).click(); await p.getByLabel("Answer to the change").fill("Go ahead"); await p.getByRole("button", { name: "Approve change" }).click(); await p.getByText("Change approved.").waitFor(); }, p);
await step("steps need proof where the brief asks for it", async () => {
  await bm.reload(); await bm.getByText("Answer: Go ahead").waitFor(); await bm.getByRole("button", { name: "Mark done for Window poster" }).click(); await bm.getByText(/attach a photo or file as proof first/).waitFor(); await bm.locator("input[type=file]").setInputFiles(png); await bm.getByRole("button", { name: "Attach", exact: true }).click(); await bm.getByRole("link", { name: /poster\.png/ }).waitFor();
  await bm.getByRole("button", { name: "Mark done for Window poster" }).click(); await bm.getByRole("button", { name: "Mark done for Window poster" }).waitFor({ state: "detached" }); await bm.getByRole("button", { name: "Mark done for Brief the team" }).click(); await bm.getByRole("button", { name: "Mark done for Brief the team" }).waitFor({ state: "detached" });
}, bm);
await step("results are sent and compared", async () => {
  await bm.getByLabel("Enquiries").fill("40"); await bm.getByLabel("Sales (USD)").fill("3200"); await bm.getByLabel("Spend (USD)").fill("400"); await bm.getByRole("button", { name: "Send results" }).click(); await bm.getByText("Results sent.").waitFor();
  await p.goto(BASE + "/campaigns?tab=results"); const row = await p.getByRole("table").locator("tbody tr").innerText(); expect(/40.*\$3,200\.00.*\$400\.00.*\$10\.00/s.test(row), row); await p.getByRole("img", { name: /Summer menu: 40/ }).waitFor();
}, p);
await step("enquiries are recorded and given to a branch, which sees only its own", async () => {
  await p.goto(url); for (const [n, b] of [["Ana Diaz", "Pier"], ["Bo Lind", "Hill"]]) { const f = p.locator('form:has(button:has-text("Add enquiry"))'); await f.getByLabel("Name").fill(n); await f.getByLabel("Phone or email").fill("555 0100"); await f.getByLabel("Give it to").selectOption({ label: b }); await f.getByRole("button", { name: "Add enquiry" }).click(); await p.getByText(n, { exact: true }).waitFor(); }
  await bm.goto(url); await bm.getByText("Ana Diaz", { exact: true }).waitFor(); expect(await bm.getByText("Bo Lind").count() === 0, "sees another branch's enquiry"); await bm.getByLabel("Status").selectOption("won"); await bm.getByRole("button", { name: "Update" }).click(); await bm.getByText("Enquiry updated.").waitFor();
}, p);
await step("the calendar shows it in its month", async () => { await p.goto(BASE + "/campaigns?tab=calendar"); await p.locator("main").getByRole("link", { name: new RegExp(NAME) }).first().waitFor(); await p.getByRole("link", { name: "Previous month" }).click(); await p.getByText(/Nothing runs this month/).waitFor(); }, p);
await step("no browser errors", async () => expect(errors.length === 0, errors.join(" | ")));
await browser.close(); process.exit(summary() ? 1 : 0);
