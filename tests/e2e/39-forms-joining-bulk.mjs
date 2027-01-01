import { BASE, addBranch, expect, inviteAndJoin, localDay, open, ownerWithCompany, newUser, q, signUpAndIn, step, summary, uniq, until, lastMailLink } from "./helpers.mjs";

console.log("Checklist builder, repeating inspections, joining with a code, skills, bulk changes, pages, previews, two people editing, the command centre's filter, ready-made forms");
const { browser, page: owner, errors } = await open(); const T = Date.now(), co = `Forms Co ${T}`; let mgr, cid, b1, b2, mgrEmail = uniq("formsm");
const press = (p, name) => p.getByRole("button", { name, exact: true }).first().click(), f = (p, l) => p.getByLabel(new RegExp(`^${l}( \\*)?$`)).first(), said = (p, t) => p.getByText(t, { exact: false }).first().waitFor();
const cron = (k) => fetch(`${BASE}/api/cron/${k}`, { method: "POST", headers: { Authorization: "Bearer test-cron-secret-0123456789" } });
await step("a company, two branches in two regions, and a manager", async () => {
  await ownerWithCompany(owner, uniq("formso"), "Fay Forms", co); cid = (await q("select id from companies where name = $1", [co]))[0].id; await q("update subscriptions set plan_id = 'scale', plan_version = (select max(version) from plan_versions where plan_id = 'scale') where company_id = $1", [cid]);
  b1 = await addBranch(owner, "Coast", "CO1"); b2 = await addBranch(owner, "Valley", "VA1"); await q("update branches set status = 'active', created_at = now() - interval '9 days' where company_id = $1", [cid]);
  const r = (await q("insert into regions(company_id, name) values ($1, 'South') returning id", [cid]))[0].id; await q("update branches set region_id = $1 where id = $2", [r, b1]);
  ({ page: mgr } = await inviteAndJoin(owner, browser, mgrEmail, "Moe Manager", "Branch manager"));
}, owner);
await step("a checklist is written, tried out and published", async () => {
  await owner.goto(BASE + "/checklists?tab=forms"); await owner.getByRole("link", { name: "New checklist" }).first().click(); await f(owner, "Name").fill("Lunch rush"); await owner.locator("#form-lines").fill("Grill clean\nMenu board right | sometimes");
  await said(owner, "Not understood yet: line 2"); await press(owner, "Publish checklist"); await said(owner, "Line 2: use"); await until(async () => (await owner.locator("#form-lines").inputValue()).includes("sometimes"), "typed questions came back");
  await owner.locator("#form-lines").fill("Grill clean\nMenu board right | optional"); await owner.getByRole("region", { name: "Try it out" }).getByText("Done", { exact: true }).first().click(); await said(owner, "This could be sent for review now."); await press(owner, "Publish checklist"); await said(owner, "Checklist published.");
  await owner.goto(BASE + "/checklists"); await said(owner, "Lunch rush");
}, owner);
await step("changing it makes a new version and keeps what was answered", async () => {
  const t = (await q("select id from checklist_templates where company_id = $1 and name = 'Lunch rush'", [cid]))[0].id; await owner.goto(`${BASE}/checklists/forms/${t}`); await owner.locator("#form-lines").fill("Grill clean\nFryer oil changed"); await press(owner, "Publish new version"); await said(owner, "New version published");
  const v = await q("select status, items->1->>'text' b from checklist_templates where company_id = $1 and name = 'Lunch rush' order by created_at", [cid]); expect(v.length === 2 && v[0].status === "archived" && v[0].b === "Menu board right" && v[1].b === "Fryer oil changed", JSON.stringify(v));
}, owner);
await step("a day nobody sent is listed as missed", async () => {
  await q("update checklist_templates set created_at = now() - interval '4 days' where company_id = $1", [cid]); await owner.goto(BASE + "/checklists?tab=missed"); await owner.getByRole("region", { name: "Missed checklists" }).getByText("Lunch rush").first().waitFor();
}, owner);
await step("an inspection form starts from a ready-made one and repeats by itself", async () => {
  await owner.goto(BASE + "/inspections/forms/new"); await owner.getByRole("heading", { name: "Start from a ready-made one" }).waitFor(); const name = (await owner.locator('a[href*="?from="]').first().innerText()).trim(); await owner.locator('a[href*="?from="]').first().click(); await until(async () => (await f(owner, "Name").inputValue()) === name, "the example filled the form"); await f(owner, "Name").fill("Quarterly visit"); await press(owner, "Save template"); await owner.waitForURL(/ok=/);
  await owner.goto(BASE + "/inspections?tab=repeating"); await f(owner, "Template").selectOption({ label: "Quarterly visit" }); await owner.getByLabel("Coast").check(); await f(owner, "Inspector").selectOption({ label: "Moe Manager" }); await f(owner, "Repeats").selectOption("quarter"); await f(owner, "First visit").fill(localDay(2)); await press(owner, "Save repeating inspection"); await said(owner, "Each visit is planned ahead of its day");
  const r = await cron("webhooks"); expect(r.ok, `cron said ${r.status}`); const v = await q("select i.scheduled_for::text d, p.display_name who from inspections i join profiles p on p.id = i.inspector_id where i.company_id = $1 and schedule_id is not null", [cid]); expect(v.length === 1 && v[0].who === "Moe Manager", JSON.stringify(v));
  await cron("webhooks"); expect((await q("select count(*)::int n from inspections where company_id = $1 and schedule_id is not null", [cid]))[0].n === 1, "planned twice");
}, owner);
await step("someone asks to join with the code and gets in only after a yes", async () => {
  await owner.goto(BASE + "/people"); await press(owner, "Create a code"); await said(owner, "Here is the code"); const code = (await owner.locator("p.font-mono").innerText()).trim(); const email = uniq("formsj"), { page: jo } = await newUser(browser);
  await signUpAndIn(jo, email, "Jo Joiner"); await jo.waitForURL(/onboarding/); await jo.getByRole("link", { name: "Join a company" }).click(); await f(jo, "Company code").fill("AAAA-BBBB-CCCC"); await press(jo, "Ask to join"); await said(jo, "That code isn't right");
  await f(jo, "Company code").fill(code.toLowerCase()); await jo.getByLabel("Who you are (optional)").fill("Weekend shift"); await press(jo, "Ask to join"); await said(jo, "Your request was sent"); await said(jo, "Waiting for an answer");
  expect((await q("select count(*)::int n from memberships m join profiles p on p.id = m.user_id where p.email = $1", [email]))[0].n === 0, "in before a yes");
  await owner.goto(BASE + "/people"); await said(owner, "Weekend shift"); await owner.getByLabel("Role for Jo Joiner").selectOption({ label: "Employee" }); await owner.getByText("Limit to branches").first().click(); await owner.locator('form:has(button:has-text("Let in")) label', { hasText: "Valley" }).click(); await owner.getByRole("button", { name: "Let in Jo Joiner" }).click(); await said(owner, "They're in.");
  const m = await q("select m.status, m.branch_ids, r.name from memberships m join profiles p on p.id = m.user_id join membership_roles x on x.membership_id = m.id join roles r on r.id = x.role_id where p.email = $1", [email]); expect(m.length === 1 && m[0].name === "Employee" && m[0].branch_ids[0] === b2, JSON.stringify(m)); await lastMailLink(email, /http\S+\/workspaces/);
  await jo.goto(BASE + "/workspaces"); await jo.getByText(co).first().waitFor();
}, owner);
await step("coming back after a suspension gives only the new role", async () => {
  const id = (await q("select m.id from memberships m join profiles p on p.id = m.user_id where p.email = $1", [mgrEmail]))[0].id; await q("update memberships set status = 'suspended' where id = $1", [id]);
  await owner.goto(BASE + "/people"); const form = owner.locator('form:has(button:has-text("Send invitation"))').first(); await form.getByLabel("Email").fill(mgrEmail); await form.getByLabel("Role").selectOption({ label: "Employee" }); await press(owner, "Send invitation"); await said(owner, `Invitation sent to ${mgrEmail}`); await mgr.goto(await lastMailLink(mgrEmail, /http\S+\/invite\/\S+/)); await press(mgr, "Accept and open workspace"); await mgr.waitForURL((u) => u.pathname === "/");
  const r = (await q("select r.name from membership_roles x join roles r on r.id = x.role_id where x.membership_id = $1", [id])).map((x) => x.name); expect(r.join() === "Employee", r.join()); await q("update membership_roles set role_id = (select id from roles where company_id = $2 and name = 'Branch manager') where membership_id = $1", [id, cid]);
}, owner);
await step("a skill is recorded and the register shows the gap", async () => {
  const uid = (await q("select id from profiles where email = $1", [mgrEmail]))[0].id; await owner.goto(`${BASE}/staff/${uid}`); await f(owner, "Skill").fill("Forklift"); await owner.getByLabel("Valid until (optional)").fill(localDay(10)); await press(owner, "Save skill"); await said(owner, "Skill saved.");
  await owner.goto(BASE + "/staff/skills"); await said(owner, "Only one person"); await owner.locator("main").getByRole("link", { name: "Forklift", exact: true }).click(); await said(owner, "Moe Manager"); await said(owner, "Soon"); expect((await cron("renewals")).ok, "daily job"); expect((await q("select count(*)::int n from notifications where company_id = $1 and title like 'A skill needs%'", [cid]))[0].n === 2, "both reminded");
}, owner);
await step("lists come in pages", async () => {
  await q("insert into tasks(company_id, branch_id, title, created_by, priority) select $1, case when n % 2 = 0 then $2::uuid else $3::uuid end, 'Job ' || lpad(n::text, 3, '0'), m.user_id, 'normal' from generate_series(1, 60) n cross join (select user_id from memberships where company_id = $1 order by created_at limit 1) m", [cid, b1, b2]);
  await owner.goto(BASE + "/tasks?sort=task"); await said(owner, "1 to 50"); expect(await owner.getByText("Job 055").count() === 0, "page one holds 50"); await owner.getByRole("link", { name: "Next" }).click(); await said(owner, "Job 055"); await owner.getByRole("link", { name: "Previous" }).click(); await said(owner, "Job 001");
}, owner);
await step("a preview opens beside the list and closes with Escape", async () => {
  await owner.getByRole("link", { name: "Preview Job 002" }).click(); const box = owner.getByRole("complementary", { name: "Preview: Job 002" }); await box.getByText("Coast").waitFor(); await owner.keyboard.press("Escape"); await box.waitFor({ state: "detached" }); expect(/sort=task/.test(owner.url()) && !/peek/.test(owner.url()), owner.url());
}, owner);
await step("several tasks change at once, and the one that can't says why", async () => {
  const [stuck] = await q("select id from tasks where company_id = $1 and title = 'Job 002'", [cid]); await q("update tasks set requires_evidence = true where id = $1", [stuck.id]);
  await owner.reload(); for (const n of ["001", "002", "003"]) await owner.getByLabel(`Choose Job ${n}`).check(); await said(owner, "3 chosen"); await press(owner, "Change them…"); await owner.getByRole("heading", { name: "Change several tasks" }).waitFor(); await f(owner, "Status").selectOption("done"); await f(owner, "Priority").selectOption("high"); await press(owner, "Change all 3"); await said(owner, "2 changed, 1 not");
  const r = await q("select title, status, priority from tasks where company_id = $1 and title in ('Job 001','Job 002','Job 003') order by 1", [cid]); expect(r[0].status === "done" && r[1].status === "open" && r[2].priority === "high", JSON.stringify(r)); expect(await owner.locator('input[type="hidden"][name="id"]').count() === 1, "only the refused one is left");
  await f(owner, "Assignee").selectOption({ label: "Moe Manager" }); await press(owner, "Change 1"); await said(owner, "1 task changed.");
}, owner);
await step("two people editing: the second is told, and keeps what they typed", async () => {
  const other = await owner.context().newPage(); await owner.goto(`${BASE}/branches/${b1}`); await other.goto(`${BASE}/branches/${b1}`); const save = (p) => p.locator('form:has(input[name="stamp"])').getByRole("button").last().click();
  await f(other, "Branch name").fill("Coast North"); await save(other); await said(other, "Branch details saved."); await f(owner, "Branch name").fill("Coast South"); await save(owner); await said(owner, "Someone else changed this"); expect((await q("select name from branches where id = $1", [b1]))[0].name === "Coast North", "overwrote it");
  await until(async () => (await f(owner, "Branch name").inputValue()) === "Coast South", "typing was lost"); await save(owner); await said(owner, "Branch details saved."); expect((await q("select name from branches where id = $1", [b1]))[0].name === "Coast South", "second save"); await other.close();
}, owner);
await step("the command centre narrows to a region, and the view is kept", async () => {
  await owner.goto(BASE + "/"); await owner.getByLabel("Where").selectOption({ label: "South" }); await press(owner, "Apply"); await owner.waitForURL(/at=region/); await owner.getByText("1 of 1").first().waitFor(); await owner.getByLabel("Name for this view").fill("The south"); await press(owner, "Save view"); await owner.goto(BASE + "/"); await owner.getByText("2 of 2").first().waitFor(); await owner.getByRole("link", { name: "The south" }).click(); await owner.getByText("1 of 1").first().waitFor();
  await owner.getByText("Panels", { exact: true }).click(); await owner.getByRole("link", { name: /Network health/ }).click(); await owner.getByRole("heading", { name: "Network health" }).waitFor({ state: "detached" });
}, owner);
await step("platform staff add a ready-made form and companies are offered it", async () => {
  const e = uniq("formss"), { page: staff } = await newUser(browser); await ownerWithCompany(staff, e, "Sid Staff", `Staff Co ${T}`); await q("insert into platform_staff(user_id, role) select id, 'super_admin' from profiles where email = $1", [e]);
  await staff.goto(BASE + "/platform/forms?edit=new&kind=checklist"); await f(staff, "Name").fill(`Storm check ${T}`); await staff.locator("#form-lines").fill("Shutters down\nSigns in"); await press(staff, "Save template"); await said(staff, `Storm check ${T}`); await owner.goto(BASE + "/checklists/forms/new"); await owner.getByRole("link", { name: `Storm check ${T}` }).waitFor();
  await staff.getByRole("button", { name: `Hide Storm check ${T}` }).click(); await said(staff, "No longer offered"); await owner.reload(); expect(await owner.getByRole("link", { name: `Storm check ${T}` }).count() === 0, "still offered"); expect((await q("select count(*)::int n from audit_log where table_name = 'starter_forms'"))[0].n >= 2, "logged");
}, owner);
await step("no script errors", async () => { expect(errors.length === 0, errors.slice(0, 3).join(" | ")); });
await browser.close(); process.exit(summary() ? 1 : 0);
