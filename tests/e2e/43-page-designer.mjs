import { BASE, addBranch, expect, inviteAndJoin, newUser, open, ownerWithCompany, q, signIn, step, summary, uniq } from "./helpers.mjs";

console.log("Page designer: build a page by dragging and by keyboard, publish it to a role, and lay out a record's screen");
const { browser, page: owner, errors } = await open(); const co = `Page Co ${Date.now()}`, boss = uniq("pgo"); let cid, emp, mgr, url, id;
await owner.setViewportSize({ width: 1400, height: 1600 });
const btn = (p, name) => p.getByRole("button", { name, exact: true }), said = (p, t) => p.getByText(t, { exact: false }).first().waitFor(), side = () => owner.getByRole("region", { name: "Chosen block" }), item = (p, t) => p.getByRole("list", { name: "Blocks, in order" }).getByRole("listitem").filter({ hasText: t });
const add = async (kind) => owner.getByRole("group", { name: "Add a block" }).getByRole("button", { name: `+ ${kind}` }).click(), pick = (re) => owner.getByRole("button", { name: re }).click();
const box = async (l) => { await l.scrollIntoViewIfNeeded(); return l.boundingBox(); };
const pull = async (handle, dx, dy) => { const b = await box(handle); await owner.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await owner.mouse.down(); await Promise.all([owner.mouse.move(b.x + dx / 2, b.y + b.height / 2 + dy / 2, { steps: 4 }), owner.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2 + dy), owner.mouse.up()]); };   // a quick flick: released before the last move is drawn
const draft = async () => (await q("select draft from company_pages where id = $1", [id]))[0].draft;

await step("a company with a branch, a manager and an employee", async () => {
  await ownerWithCompany(owner, boss, "Pia Owner", co); cid = (await q("select id from companies where name = $1", [co]))[0].id; await q("update subscriptions set plan_id = 'scale', plan_version = (select max(version) from plan_versions where plan_id = 'scale') where company_id = $1", [cid]);
  await addBranch(owner, "Hill", "HI1"); ({ page: emp } = await inviteAndJoin(owner, browser, uniq("pge"), "Eli Employee", "Employee")); ({ page: mgr } = await inviteAndJoin(owner, browser, uniq("pgm"), "Mia Manager", "Branch manager"));
  const by = (await q("select created_by from branches where company_id = $1 limit 1", [cid]).catch(() => []))[0]?.created_by ?? (await q("select user_id from memberships where company_id = $1 order by created_at limit 1", [cid]))[0].user_id;
  for (const t of ["Count the till", "Wipe the fryer"]) await q("insert into tasks(company_id, branch_id, title, created_by, status) select $1, id, $2, $3, 'open' from branches where company_id = $1 limit 1", [cid, t, by]);
  await q("insert into custom_reports(company_id, name, dataset, columns, grouping, created_by) values ($1, 'Tasks by status', 'tasks', '{title}', '{\"by\":\"status\",\"measure\":\"count\"}', $2)", [cid, by]);
}, owner);
await step("blocks are added and filled in, and a draft is saved without leaving", async () => {
  await owner.goto(BASE + "/studio/pages"); await owner.getByLabel("Title").fill("Welcome"); await btn(owner, "Add page").click(); await said(owner, "Page added."); url = owner.url().split("?")[0]; id = url.split("/").pop();
  await add("Heading"); await side().getByLabel("Heading").fill("Good morning"); await add("Text"); await side().getByLabel("Text").fill("# Today\n- Open at nine\n- Smile");
  await add("Number"); await side().getByLabel("Count").selectOption("tasks"); await side().getByLabel("Title").fill("Tasks"); await add("List"); await side().getByLabel("List the latest").selectOption("tasks"); await side().getByLabel("Title").fill("Latest tasks");
  await add("Links"); await side().getByLabel("Name").fill("Supplier site"); await side().getByLabel("Address").fill("javascript:alert(1)"); await btn(owner, "Save draft").click(); await said(owner, "A link must start with https://"); expect(await side().getByLabel("Name").inputValue() === "Supplier site", "a refusal lost the work");
  await side().getByLabel("Address").fill("https://example.com/order"); await btn(owner, "Save draft").click(); await said(owner, "Draft saved."); expect((await draft()).length === 5, "not all blocks were saved");
}, owner);
await step("dragging moves a block and its edge changes the width; undo takes it back", async () => {
  const g = await box(owner.getByRole("list", { name: "Blocks, in order" })), col = g.width / 12;
  await pull(item(owner, "Good morning").locator("[data-edge]"), -col * 6, 0); await btn(owner, "Save draft").click(); await said(owner, "Draft saved."); expect((await draft())[0].w === 6, "the width is " + (await draft())[0].w);
  const top = await box(item(owner, "Good morning")), n = await box(item(owner, "Number: Tasks")); await pull(item(owner, "Number: Tasks").locator("[data-handle]"), top.x + top.width + col * 2 - n.x, top.y + 8 - n.y - n.height / 2);
  await btn(owner, "Save draft").click(); await owner.waitForTimeout(300); let d = await draft(); expect(d[1].kind === "number" && d[1].gap > 0 && d[1].gap <= 3, "the number didn't land beside the heading with space before it: " + JSON.stringify(d.map((x) => [x.kind, x.w, x.gap])));
  await btn(owner, "Undo").click(); await btn(owner, "Save draft").click(); await owner.waitForTimeout(300); d = await draft(); expect(d[2].kind === "number" && d[2].gap === 0, "undo didn't put it back");
}, owner);
await step("the same works with the keyboard alone, and says where things went", async () => {
  await owner.getByRole("button", { name: /^Edit Number: Tasks/ }).focus(); await owner.keyboard.press("Enter"); const b = btn(owner, "Move earlier"); await b.focus(); await owner.keyboard.press("Enter"); await said(owner, "Number: Tasks is now number 2 of 5, columns 7 to 9."); await btn(owner, "Wider").focus(); await owner.keyboard.press("Enter"); await said(owner, "columns 7 to 10");
}, owner);
await step("a picture needs describing before the page can be published", async () => {
  await add("Picture"); const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"); await side().locator("input[type=file]").setInputFiles({ name: "team.png", mimeType: "image/png", buffer: png }); await owner.waitForFunction(() => document.querySelector("[name=d_file]")?.value);
  await btn(owner, "Publish").click(); await said(owner, "Describe every picture"); await side().getByLabel("What it shows").fill("The team at the counter"); await add("Report"); await side().getByLabel("Saved report").selectOption({ label: "Tasks by status" }); await btn(owner, "Publish").click(); await said(owner, "Published. Everyone"); await owner.getByRole("link", { name: "See the page" }).waitFor();
  if (process.env.SHOTS) { await owner.screenshot({ path: process.env.SHOTS + "/designer.png" }); await owner.goto(BASE + "/pages/welcome"); await owner.waitForTimeout(500); await owner.screenshot({ path: process.env.SHOTS + "/page.png" }); await owner.goto(url); }
}, owner);
await step("everyone at work finds it in the menu, each with their own figures; on a phone it's one column", async () => {
  await mgr.goto(BASE + "/"); await mgr.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Welcome", exact: true }).first().click(); await mgr.getByRole("heading", { name: "Good morning" }).waitFor(); await mgr.locator("main").getByRole("link", { name: /Wipe the fryer/ }).waitFor(); await mgr.getByRole("img", { name: "The team at the counter" }).waitFor();
  await emp.goto(BASE + "/pages/welcome"); await emp.getByRole("heading", { name: "Good morning" }).waitFor(); expect(await emp.getByRole("link", { name: "Design this page" }).count() === 0, "staff are offered the designer"); expect(!(await emp.locator("main").innerText()).includes("Tasks by status"), "the report shows to someone without reports");
  await emp.setViewportSize({ width: 390, height: 800 }); await emp.reload(); await emp.getByRole("heading", { name: "Good morning" }).waitFor(); expect(await emp.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "the page is wider than the phone");
  const xs = await emp.locator("main .grid > div").evaluateAll((e) => e.slice(0, 5).map((x) => Math.round(x.getBoundingClientRect().left))); expect(new Set(xs).size === 1, "blocks sit side by side on a phone: " + xs); await emp.goto(url); await emp.getByText(/permission|access/i).first().waitFor();
});
await step("a draft stays private, two people can't overwrite each other unawares, and a page can be for one role", async () => {
  const { page: second } = await newUser(browser); await signIn(second, boss); await second.getByRole("navigation", { name: "Main" }).waitFor(); await second.setViewportSize({ width: 1400, height: 1000 }); await second.goto(url); await second.getByRole("button", { name: /^Edit Heading/ }).waitFor();
  await owner.getByRole("button", { name: /^Edit Heading/ }).click(); await side().getByLabel("Heading").fill("Good evening"); await btn(owner, "Save draft").click(); await said(owner, "Draft saved."); await mgr.reload(); await mgr.getByRole("heading", { name: "Good morning" }).waitFor();
  await second.getByRole("group", { name: "Add a block" }).getByRole("button", { name: "+ Line" }).click(); await btn(second, "Save draft").click(); await said(second, "Someone else changed this"); await second.close();
  await owner.getByLabel("Only people with these roles:").check(); await owner.getByRole("checkbox", { name: "Branch manager" }).check(); await btn(owner, "Save settings").click(); await said(owner, "Page settings saved."); await btn(owner, "Publish").click(); await said(owner, "Published."); await mgr.reload(); await mgr.getByRole("heading", { name: "Good evening" }).waitFor();
  const r = await emp.goto(BASE + "/pages/welcome"); expect(r.status() === 404, "someone without the role can open it"); await btn(owner, "Take the page down").click(); await said(owner, "Page taken down."); expect((await mgr.goto(BASE + "/pages/welcome")).status() === 404, "it's still up");
}, owner);
await step("a record's screen can be laid out, fields can't be lost, and new ones appear", async () => {
  await owner.goto(BASE + "/studio"); await owner.getByLabel("Name (singular)").fill("Visit"); await owner.getByLabel("Name (plural)").fill("Visits"); await owner.getByLabel("Statuses, in order").fill("Open, Done"); await btn(owner, "Add record type").click(); await said(owner, "Record type added");
  const field = async (n, must) => { await owner.goto(BASE + "/studio"); await owner.getByLabel("Add it to").selectOption({ label: "Visits" }); await owner.getByLabel("Field name").fill(n); if (must) await owner.getByRole("checkbox", { name: "Required" }).check(); await btn(owner, "Add field").click(); await said(owner, "Field added."); }; await field("Reason"); await field("Contact", true);
  await owner.getByRole("link", { name: /^Screen layout/ }).click(); await pick(/^Edit Field: Contact/); expect(await btn(owner, "Remove this block").count() === 0, "a field can be removed"); await btn(owner, "Move earlier").click(); await add("Heading"); await side().getByLabel("Heading").fill("Who and why"); await btn(owner, "Move earlier").click(); await btn(owner, "Save layout").click(); await said(owner, "Layout saved."); if (process.env.SHOTS) await owner.screenshot({ path: process.env.SHOTS + "/layout.png" }); await field("Outcome");
  await owner.goto(BASE + "/records/visits/new"); await owner.getByRole("heading", { name: "Who and why" }).waitFor(); const y = async (l) => (await owner.getByLabel(l).first().boundingBox()), a = await y(/^Contact/), b = await y("Reason"), c = await y("Outcome"); expect(a.y <= b.y && (a.y < b.y || a.x < b.x) && c.y >= b.y, "the order on the form isn't the designed one");
  await owner.getByLabel("Title").fill("First"); await owner.getByLabel(/^Contact/).fill("Ana"); await owner.getByLabel("Outcome").fill("Good"); await btn(owner, "Save").click(); await owner.getByRole("heading", { name: "First" }).waitFor(); await owner.getByRole("heading", { name: "Who and why" }).waitFor(); expect(await owner.getByLabel("Outcome").inputValue() === "Good", "a value was lost");
  const tid = (await q("select id from record_types where company_id = $1", [cid]))[0].id; await owner.goto(`${BASE}/studio/types/${tid}/layout-editor`); await btn(owner, "Back to the standard layout").click(); await said(owner, "Back to the standard layout."); await owner.goto(BASE + "/records/visits/new"); await said(owner, "Additional details");
}, owner);
await step("the set-up history shows who changed the page", async () => {
  await owner.goto(BASE + "/studio/history?about=company_pages"); const row = owner.getByRole("row").filter({ hasText: "Welcome" }); await row.first().waitFor(); const text = await row.allInnerTexts(); expect(text.some((x) => x.includes("Created")) && text.some((x) => x.includes("Changed")) && text.every((x) => x.includes("Pia Owner")), text.join(" / "));
}, owner);
await step("no browser errors", async () => expect(errors.length === 0, errors.join(" | ")));
await browser.close(); process.exit(summary() ? 1 : 0);
