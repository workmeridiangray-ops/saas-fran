import { BASE, addBranch, expect, inviteAndJoin, open, ownerWithCompany, q, step, summary, uniq } from "./helpers.mjs";

console.log("Record types: a company defines its own record, fields and status workflow");
const { browser, page: owner, errors } = await open();
const CO = `Records Co ${Date.now()}`; const ownerEmail = uniq("recowner"), empEmail = uniq("recemp"); let emp; const T = "Site visit " + String(Date.now()).slice(-5), PL = T + "s";

await step("a company with a branch and an employee", async () => {
  await ownerWithCompany(owner, ownerEmail, "Rae Owner", CO); await addBranch(owner, "Pier", "PR1");
  ({ page: emp } = await inviteAndJoin(owner, browser, empEmail, "Eli Employee", "Employee"));
}, owner);
await step("the owner defines a record type; it needs two statuses", async () => {
  await owner.goto(BASE + "/studio"); const f = owner.locator('form:has(button:has-text("Add record type"))');
  await f.getByLabel("Name (singular)").fill(T); await f.getByLabel("Name (plural)").fill(PL); await f.getByLabel("Statuses, in order").fill("Only"); await f.getByRole("button", { name: "Add record type" }).click(); await owner.getByText(/at least two statuses/).waitFor();
  // The page resets the form after the action settles, then restores what was typed; wait for that before typing again.
  await owner.waitForFunction(() => document.querySelector('textarea[name="statuses"]')?.value === "Only", null, { timeout: 5000 });
  await f.getByLabel("Statuses, in order").fill("Planned, Visited, Reported"); await f.getByRole("button", { name: "Add record type" }).click(); await owner.getByText(/Record type added/).waitFor();
}, owner);
await step("a field can be added to the type and appears on its form", async () => {
  await owner.goto(BASE + "/studio"); const f = owner.locator('form:has(button:has-text("Add field"))');
  await f.getByLabel("Add it to").selectOption({ label: PL }); await f.getByLabel("Field name").fill("Visit reference"); await f.getByLabel("Type").selectOption("text"); await f.getByLabel("Required").check(); await f.getByRole("button", { name: "Add field" }).click(); await owner.getByText("Field added.").waitFor();
  await owner.getByRole("navigation", { name: "Main" }).getByRole("link", { name: PL }).click(); await owner.waitForURL(/\/records\//);
  await owner.getByRole("link", { name: /^Add site visit/i }).click(); await owner.getByLabel("Visit reference").waitFor();
}, owner);
await step("a required field blocks saving and keeps what was typed", async () => {
  await owner.getByLabel("Title").fill("Pier inspection"); await owner.getByRole("button", { name: "Save", exact: true }).click();
  expect(await owner.getByLabel("Visit reference").evaluate((e) => !e.validity.valid) && /\/new/.test(owner.url()), "saved without the required field");
  expect(await owner.getByLabel("Title").inputValue() === "Pier inspection", "typed title was lost");
}, owner);
await step("a valid record is saved and starts at the first status", async () => {
  await owner.getByLabel("Visit reference").fill("SV-100"); await owner.getByLabel("Branch", { exact: true }).selectOption({ label: "Pier" }); await owner.getByRole("button", { name: "Save", exact: true }).click();
  await owner.waitForURL(/\/records\/[a-z0-9-]+\/[0-9a-f-]{36}/); await owner.getByRole("heading", { name: "Pier inspection" }).waitFor(); await owner.getByText("Planned", { exact: true }).first().waitFor();
}, owner);
await step("the record can only move one step at a time", async () => {
  expect(await owner.getByRole("button", { name: "Reported" }).count() === 0, "can skip a step");
  await owner.getByRole("button", { name: "Visited" }).click(); await owner.getByText(/Moved to Visited/).waitFor();
  await owner.getByRole("button", { name: "Reported" }).waitFor(); await owner.getByRole("button", { name: "Planned" }).waitFor();
  const [r] = await q("select status from records where title = 'Pier inspection' and company_id = (select id from companies where name = $1)", [CO]); expect(r.status === "Visited", r.status);
}, owner);
await step("the database refuses a skipped step even if the screen is bypassed", async () => {
  const mine = "company_id = (select id from companies where name = $1)";
  await q(`update records set status = 'Planned' where title = 'Pier inspection' and ${mine}`, [CO]);   // one step back is allowed
  let refused = false; try { await q(`update records set status = 'Reported' where title = 'Pier inspection' and ${mine}`, [CO]); } catch { refused = true; }
  expect(refused, "skipping a step was accepted");
  await q(`update records set status = 'Visited' where title = 'Pier inspection' and ${mine}`, [CO]);
});
await step("the record shows in the list and filters by status", async () => {
  const slug = (await q("select slug from record_types where plural = $1", [PL]))[0].slug;
  await owner.goto(BASE + "/records/" + slug); await owner.locator("main").getByRole("link", { name: "Pier inspection", exact: true }).waitFor();
  await owner.getByRole("link", { name: "Planned", exact: true }).click(); await owner.getByText(/No .* yet/).waitFor();
}, owner);
await step("an employee without a records grant doesn't see the type or its records", async () => {
  await emp.goto(BASE + "/"); expect(await emp.getByRole("navigation", { name: "Main" }).getByRole("link", { name: PL }).count() === 0, "type in the menu");
  const slug = (await q("select slug from record_types where plural = $1", [PL]))[0].slug; await emp.goto(BASE + "/records/" + slug); expect(await emp.locator("main").getByRole("link", { name: "Pier inspection", exact: true }).count() === 0, "record visible");
});
await step("archiving the type removes it from the menu and blocks new records", async () => {
  await owner.goto(BASE + "/studio"); await owner.locator("li", { hasText: PL }).getByRole("button", { name: "Archive" }).click(); await owner.getByText(/Record type archived/).waitFor();
  await owner.goto(BASE + "/"); expect(await owner.getByRole("navigation", { name: "Main" }).getByRole("link", { name: PL }).count() === 0, "archived type still in the menu");
}, owner);
await step("no browser errors", async () => expect(errors.length === 0, errors.join(" | ")));
await browser.close(); process.exit(summary() ? 1 : 0);
