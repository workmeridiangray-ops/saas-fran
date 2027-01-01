import { BASE, addBranch, expect, inviteAndJoin, localDay, newUser, open, ownerWithCompany, q, step, summary, uniq } from "./helpers.mjs";

console.log("Public pages, spreadsheet import, repeating tasks, announcements");
const { browser, page: owner, errors } = await open(); const co = `Import Co ${Date.now()}`; let staff, cid;
const cron = () => fetch(BASE + "/api/cron/webhooks", { method: "POST", headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` } });
await step("a first visit opens the public home page, and the prices are the plans on sale", async () => {
  const { ctx, page } = await newUser(browser); await page.goto(BASE + "/"); await page.waitForURL(/\/welcome$/); await page.getByRole("heading", { level: 1, name: "Run every branch from one place" }).waitFor();
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Pricing" }).click(); await page.waitForURL(/\/pricing$/); const text = await page.getByRole("table").innerText();
  for (const p of await q("select p.name, v.monthly_price_minor from plans p join lateral (select * from plan_versions where plan_id = p.id order by version desc limit 1) v on true where p.is_public")) expect(text.includes(p.name) && text.includes((Number(p.monthly_price_minor) / 100).toFixed(2)), `${p.name} is missing or has another price`);
  await page.goto(BASE + "/help"); await page.getByRole("heading", { name: "Inspect a branch" }).waitFor(); await page.getByRole("button", { name: "Español" }).click(); await page.waitForURL(/\/welcome$/); await page.getByRole("heading", { level: 1, name: "Gestiona todas tus sucursales desde un solo lugar" }).waitFor();
  await page.goto(BASE + "/tasks"); await page.waitForURL(/signin\?next=%2Ftasks/); await ctx.close();
});
const box = () => owner.getByLabel("Or paste rows from your spreadsheet"), press = (name) => owner.getByRole("button", { name }).click();
await step("an import names each problem by line and saves nothing", async () => {
  await ownerWithCompany(owner, uniq("imp"), "Ira Owner", co); cid = (await q("select id from companies where name = $1", [co]))[0].id; await owner.goto(BASE + "/branches"); await owner.getByRole("link", { name: "Import", exact: true }).click(); await owner.waitForURL(/import\?kind=branches/);
  await box().fill("Name,Code,Time zone\nHarbour,HB1,\n,ST1,\nPier,hb1,Mars/Base"); await press("Check"); await owner.getByText(/Line 3: “Name” is empty/).waitFor(); await owner.getByText(/Line 4: “Mars\/Base” isn't a time zone/).waitFor();
  expect((await q("select 1 from branches where company_id = $1", [cid])).length === 0, "something was saved");
}, owner);
await step("a file is checked, then imported; importing it again adds nothing", async () => {
  const file = { name: "branches.csv", mimeType: "text/csv", buffer: Buffer.from("Código;Nombre;Dirección\nhb1;Caf\xe9 Harbour;12 Quay St\nst1;Station;\n", "latin1") };   // as an older Excel saves it
  await box().fill(""); await owner.getByLabel("CSV file").setInputFiles(file); await press("Check"); await owner.getByText("2 ready to import.").waitFor(); await press("Import 2"); await owner.getByText("2 added.").waitFor(); await owner.getByRole("link", { name: "See them" }).click(); await owner.getByRole("link", { name: "Café Harbour" }).first().waitFor();
  await owner.goto(BASE + "/import?kind=branches"); await owner.getByLabel("CSV file").setInputFiles(file); await press("Check"); await owner.getByText("Everything in this file is already here.").waitFor();
}, owner);
await step("an import past the plan's limit is refused whole", async () => {
  await owner.goto(BASE + "/import?kind=branches"); await box().fill("name,code\n" + Array.from({ length: 30 }, (_, i) => `Shop ${i},S${10 + i}`).join("\n")); await press("Check"); await press("Import 30"); await owner.getByText(/plan limit reached/).waitFor();
  expect((await q("select 1 from branches where company_id = $1", [cid])).length === 2, "part of it was saved");
}, owner);
await step("suppliers, then their items with exact prices", async () => {
  await owner.goto(BASE + "/import?kind=suppliers"); await box().fill("name,email\nFresh Foods,orders@example.com"); await press("Check"); await press("Import 1"); await owner.getByText("1 added.").waitFor();
  await owner.goto(BASE + "/import?kind=items"); await box().fill("supplier,sku,name,unit,price,tax\nfresh foods,MLK,Milk,carton,1.20,5%"); await press("Check"); await press("Import 1"); await owner.getByText("1 added.").waitFor();
  const [i] = await q("select unit_price_minor p, tax_bp t from catalog_items where company_id = $1", [cid]); expect(Number(i.p) === 120 && i.t === 500, JSON.stringify(i)); await owner.goto(BASE + "/purchasing?tab=suppliers"); await owner.getByText("Milk").first().waitFor();
}, owner);
await step("someone who can't add branches can't import them", async () => {
  ({ page: staff } = await inviteAndJoin(owner, browser, uniq("impe"), "Eli Staff", "Employee")); await staff.goto(BASE + "/import?kind=branches"); expect(await staff.getByRole("button", { name: "Check" }).count() === 0, "the form is shown");
}, staff);
await step("a repeating task makes one task on its day, and the person is told", async () => {
  await owner.goto(BASE + "/tasks"); await owner.getByRole("link", { name: "Repeating tasks" }).click(); await owner.waitForURL(/tasks\/repeating/); const f = owner.locator('form:has(button:has-text("Save repeating task"))');
  await f.getByLabel(/^Title/).fill("Deep clean the fryer"); await f.getByLabel("Repeats").selectOption({ label: "Every week" }); await f.getByLabel("Assign to").selectOption({ label: "Eli Staff" }); await f.getByRole("button").click(); await owner.getByText("Repeating task saved.").first().waitFor();
  expect((await cron()).status === 200, "scheduler failed"); await cron(); await owner.goto(BASE + "/tasks"); await owner.locator("main").getByRole("link", { name: "Deep clean the fryer", exact: true }).waitFor(); expect(await owner.locator("main").getByRole("link", { name: "Deep clean the fryer", exact: true }).count() === 1, "made twice");
  await staff.goto(BASE + "/notifications"); await staff.getByText("New task: Deep clean the fryer").waitFor(); await owner.goto(BASE + "/tasks/repeating"); await owner.getByRole("button", { name: "Pause Deep clean the fryer" }).click(); await owner.getByText("Paused", { exact: true }).waitFor();
  await owner.getByRole("button", { name: "Start again Deep clean the fryer" }).click(); await owner.getByText("Active", { exact: true }).waitFor(); const [s] = await q("select next_on::text n from task_schedules where company_id = $1", [cid]); expect(s.n === localDay(7), `next is ${s.n}, not ${localDay(7)}`);
}, owner);
await step("an announcement reaches people at the chosen branch only, until it's withdrawn", async () => {
  await owner.goto(BASE + "/announcements"); const f = owner.locator('form:has(button:has-text("Send"))').last(), send = async (title, one) => { await f.getByLabel(/^Title/).fill(title); await f.getByLabel("Message").fill("Line one\nLine two"); if (one) { await f.getByLabel("People at these branches").check(); await f.getByLabel("Station").check(); } await f.getByRole("button", { name: "Send" }).click(); await owner.getByRole("heading", { name: title }).waitFor(); };
  await send("New uniforms on Monday"); await q("update memberships set branch_ids = array[(select id from branches where company_id = $1 and code = 'HB1')] where company_id = $1 and user_id in (select id from profiles where display_name = 'Eli Staff')", [cid]); await owner.goto(BASE + "/announcements"); await send("Station closes early", true);
  await staff.goto(BASE + "/"); await staff.getByText("New uniforms on Monday").first().waitFor(); expect(await staff.getByText("Station closes early").count() === 0, "someone at another branch sees it"); await staff.goto(BASE + "/announcements"); expect(await staff.getByRole("button", { name: "Send" }).count() === 0, "staff can send");
  await owner.getByRole("button", { name: "Withdraw New uniforms on Monday" }).click(); await owner.getByText(/Announcement withdrawn/).waitFor(); await staff.goto(BASE + "/"); expect(await staff.getByText("New uniforms on Monday").count() === 0, "still shown");
}, owner);
await step("no browser errors", async () => { expect(errors.length === 0, errors.join("\n")); });
await browser.close(); process.exit(summary() ? 1 : 0);
