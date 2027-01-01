import { BASE, addBranch, expect, fetchIn, inviteAndJoin, localDay, open, ownerWithCompany, q, step, summary, uniq, until } from "./helpers.mjs";

console.log("Daily work: task order, board, calendar, handover, approval cover, branch details, logo and colour, notification choices, favourites");
const { browser, page: owner, errors } = await open(); const co = `Daily Co ${Date.now()}`; let staff, deputy, cid, bid;
const press = (p, name) => p.getByRole("button", { name, exact: true }).click(), newTask = async (title, who) => { await owner.goto(BASE + "/tasks/new"); await owner.getByLabel(/^Title/).fill(title); await owner.getByLabel("Branch", { exact: true }).selectOption({ label: "Harbour" }); if (who) await owner.getByLabel("Assign to").selectOption({ label: who }); await owner.getByLabel(/^Due/).fill(`${localDay(0)}T23:30`); await press(owner, "Create task"); await owner.getByText("Task created.").waitFor(); };
await step("set up a branch, an employee and a manager", async () => {
  await ownerWithCompany(owner, uniq("day"), "Dia Owner", co); cid = (await q("select id from companies where name = $1", [co]))[0].id; bid = await addBranch(owner, "Harbour", "HB1");
  ({ page: staff } = await inviteAndJoin(owner, browser, uniq("daye"), "Eli Staff", "Employee")); ({ page: deputy } = await inviteAndJoin(owner, browser, uniq("dayd"), "Dee Deputy", "Branch manager"));
}, owner);
await step("a task that waits for another can't be finished first", async () => {
  await newTask("Order paint"); await newTask("Paint the wall", "Eli Staff"); await owner.locator("main").getByRole("link", { name: "Paint the wall", exact: true }).click(); await owner.getByLabel("Must be finished first").selectOption({ label: "Order paint (Harbour)" }); await press(owner, "Add"); await owner.getByText(/can't be marked done until/).waitFor();
  await press(owner, "Mark done"); await owner.getByText(/waiting for another one to be finished first/i).waitFor();
}, owner);
await step("cards move on the board, and the next person is told", async () => {
  await owner.goto(BASE + "/tasks"); await owner.getByRole("link", { name: "Board", exact: true }).click(); await owner.waitForURL(/view=board/); await owner.getByRole("button", { name: "Start Order paint" }).click(); const doing = owner.getByRole("region", { name: "In progress" });
  await doing.getByRole("button", { name: "Mark done Order paint" }).click(); await owner.getByRole("region", { name: "Done" }).getByRole("link", { name: "Order paint" }).waitFor(); expect(/view=board/.test(owner.url()), "left the board"); await staff.goto(BASE + "/notifications"); await staff.getByText("Ready to start: Paint the wall").waitFor();
}, owner);
await step("the calendar shows it on the right day at the branch", async () => { await owner.goto(BASE + "/calendar"); const day = owner.locator("td").filter({ hasText: "today" }); await day.getByRole("link", { name: /Paint the wall/ }).waitFor(); await owner.getByRole("link", { name: "Previous month" }).click(); await owner.waitForURL(/month=/); await owner.getByRole("link", { name: "This month" }).click(); await day.getByRole("link", { name: /Paint the wall/ }).click(); await owner.waitForURL(/\/tasks\//); }, owner);
await step("an employee leaves a handover note and the manager marks it read", async () => {
  await staff.goto(BASE + "/handover"); await staff.getByLabel("Note").fill("Freezer two is noisy"); await staff.getByLabel("Urgent").check(); await press(staff, "Leave note"); await staff.getByText("Nobody has marked this as read yet.").waitFor();
  await deputy.goto(BASE + "/handover"); await press(deputy, "I've read this"); await deputy.getByText("Read by Dee Deputy").waitFor(); await staff.reload(); await staff.getByText("Read by Dee Deputy").waitFor();
}, staff);
await step("a deputy decides for someone away, and the record says so", async () => {
  await q("update memberships set approval_limit_minor = 0 where company_id = $1 and user_id = (select id from profiles where display_name = 'Dee Deputy' order by created_at desc limit 1)", [cid]); await q("update memberships set approval_limit_minor = 9000000 where company_id = $1 and user_id = (select user_id from memberships m join membership_roles r on r.membership_id = m.id join roles o on o.id = r.role_id where o.company_id = $1 and o.name = 'Company owner')", [cid]);
  await q("insert into approval_requests(company_id, kind, subject_id, title, amount_minor, requester_id, steps) select $1, 'other', gen_random_uuid(), 'New sign', 50000, (select id from profiles where display_name = 'Eli Staff' order by created_at desc limit 1), jsonb_build_array(jsonb_build_object('role_id', id, 'label', name)) from roles where company_id = $1 and name = 'Company owner'", [cid]);
  await deputy.goto(BASE + "/approvals"); await press(deputy, "Approve"); await deputy.getByText(/not an approver for this step/i).waitFor();
  await owner.goto(BASE + "/approvals"); await owner.getByRole("link", { name: "Cover while away" }).click(); await owner.getByLabel("Who covers").selectOption({ label: "Dee Deputy" }); await owner.getByLabel(/^Last day/).fill(localDay(3)); await press(owner, "Save cover"); await owner.getByText("Dee Deputy covers for Dia Owner").waitFor();
  await deputy.goto(BASE + "/approvals"); await press(deputy, "Approve"); await deputy.getByText("Decision recorded: approved.").waitFor(); await deputy.goto(BASE + "/approvals?tab=decided"); await deputy.getByText(/Dee Deputy\s*for Dia Owner/).first().waitFor();
}, deputy);
await step("hours, contacts and a target are kept on the branch", async () => {
  await owner.goto(BASE + `/branches/${bid}`); await owner.getByLabel("Monday, opens").fill("08:00"); await press(owner, "Save hours"); await owner.getByText(/Give both an opening and a closing time/).waitFor(); await owner.getByLabel("Monday, closes").fill("18:30"); await press(owner, "Save hours"); await owner.getByText("Opening hours saved.").waitFor();
  await owner.getByLabel("Contact name").fill("Pat Plumber"); await owner.getByLabel("Contact phone").fill("555 0101"); await press(owner, "Add contact"); await owner.getByRole("link", { name: "555 0101" }).waitFor(); await owner.getByLabel(/^Sales target/).fill("2,000.00"); await press(owner, "Save target"); await owner.getByText("$2,000.00").or(owner.getByText("US$2,000.00")).first().waitFor();
  expect(await owner.getByLabel("Monday, opens").inputValue() === "08:00", "hours lost");
}, owner);
await step("a pale colour is refused; a dark one and a logo show to everyone", async () => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"); await owner.goto(BASE + "/organisation"); await owner.getByRole("link", { name: "Logo and colour" }).click(); await owner.getByLabel("Use our own colour").check();
  await owner.getByLabel("Colour", { exact: true }).fill("#f5d000"); await press(owner, "Save"); await owner.getByText(/too light to read/).waitFor(); await until(() => owner.getByLabel("Use our own colour").isChecked(), "the tick wasn't put back after the error"); await owner.getByLabel("Colour", { exact: true }).fill("#14532d"); await owner.getByLabel("Logo", { exact: true }).setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: png }); await press(owner, "Save"); await owner.getByAltText("Your current logo").waitFor();
  const shade = await owner.getByRole("button", { name: "Save", exact: true }).evaluate((e) => getComputedStyle(e).backgroundColor); expect(shade === "rgb(20, 83, 45)", shade); await staff.goto(BASE + "/tasks"); const src = await staff.locator('aside img[src^="/api/logo/"]').getAttribute("src"); expect((await fetchIn(staff, src)).status === 200, "no logo"); expect((await fetch(BASE + src)).status === 404, "the logo is public");
}, owner);
await step("someone who mutes announcements isn't notified, but still sees them", async () => {
  await staff.goto(BASE + "/notifications"); await staff.getByRole("link", { name: "Choose what you're told about" }).click(); await staff.getByLabel("Announcements").uncheck(); await press(staff, "Save"); await staff.getByText("Saved.").waitFor(); expect(!(await staff.getByLabel("Announcements").isChecked()), "not kept");
  await owner.goto(BASE + "/announcements"); await owner.getByLabel(/^Title/).fill("Picnic on Friday"); await press(owner, "Send"); await owner.getByText("Announcement sent.").waitFor(); await staff.goto(BASE + "/notifications"); expect(await staff.getByText("Picnic on Friday").count() === 0, "was notified"); await staff.goto(BASE + "/"); await staff.getByText("Picnic on Friday").waitFor();
}, staff);
await step("a favourite page appears in the menu until it's removed", async () => {
  await staff.goto(BASE + "/handover"); await staff.getByRole("button", { name: "Add to favourites" }).click(); const fav = staff.getByRole("complementary").getByRole("navigation", { name: "Favourites" }); await fav.getByRole("link", { name: "Handover" }).waitFor(); await staff.goto(BASE + "/tasks"); await fav.getByRole("link", { name: "Handover" }).click(); await staff.waitForURL(/handover/);
  await staff.getByRole("button", { name: "Remove from favourites" }).click(); await fav.waitFor({ state: "detached" });
}, staff);
await step("no browser errors", async () => expect(errors.length === 0, errors.join(" | ")));
await browser.close(); process.exit(summary() ? 1 : 0);
