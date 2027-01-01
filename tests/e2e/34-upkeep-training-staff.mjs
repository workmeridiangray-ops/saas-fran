import { BASE, addBranch, expect, inviteAndJoin, localDay, open, ownerWithCompany, q, step, summary, uniq } from "./helpers.mjs";

console.log("Equipment upkeep, learning paths, certificates, sessions, staff records, joining and leaving");
const { browser, page: owner, errors } = await open(); const co = `Upkeep Co ${Date.now()}`; let emp, cid, bid, empId, oven;
const cron = () => fetch(BASE + "/api/cron/renewals", { method: "POST", headers: { Authorization: "Bearer test-cron-secret-0123456789" } }).then((r) => r.json());
const press = (p, name) => p.getByRole("button", { name, exact: true }).first().click(), id = async (sql, args) => (await q(sql, args))[0].id;
await step("a company with an oven, two courses and an employee", async () => {
  await ownerWithCompany(owner, uniq("upk"), "Uma Owner", co); cid = await id("select id from companies where name = $1", [co]); bid = await addBranch(owner, "Pier", "P1"); const e = uniq("upke");
  ({ page: emp } = await inviteAndJoin(owner, browser, e, "Eli Employee", "Employee")); empId = await id("select id from profiles where email = $1", [e]); await q("update memberships set branch_ids = array[$2]::uuid[] where company_id = $1 and user_id = $3", [cid, bid, empId]);
  await owner.goto(BASE + "/assets"); await owner.getByLabel("Name").fill("Pizza oven"); await press(owner, "Add asset"); await owner.getByText("Asset added.").waitFor(); oven = await id("select id from assets where company_id = $1", [cid]);
  for (const [n, a] of [["Hygiene", "Wash hands"], ["Ovens", "Mind the heat"]]) { await owner.goto(BASE + "/training/new"); await owner.getByLabel("Title").fill(n); await owner.getByLabel("Quiz", { exact: true }).fill(`What first?\n* ${a}\nNothing`); await press(owner, "Create course"); await owner.getByText("Course created.").waitFor(); }
}, owner);
await step("a service schedule opens its own job a week ahead", async () => {
  await owner.goto(BASE + `/assets/${oven}`); await owner.getByLabel("What has to be done").fill("Clean the burners"); await owner.getByLabel("Every (days)").fill("30"); await owner.getByLabel("Next due").fill(localDay(3)); await press(owner, "Add schedule"); await owner.getByText("Service schedule added.").waitFor();
  const r = await cron(); expect(r.maintenance >= 1, JSON.stringify(r)); await owner.reload(); const jobs = owner.getByRole("listitem").filter({ hasText: "Clean the burners" }).first(); await jobs.getByText("Service", { exact: true }).waitFor();
  await owner.getByLabel("What was done").fill("All cleaned"); await owner.getByLabel(/^Cost/).fill("40.00"); await press(owner, "Finish job"); await owner.getByText("Job finished.").waitFor(); await owner.getByText("$40.00").first().waitFor(); await owner.getByText(/Last done/).waitFor();
}, owner);
await step("a breakdown takes it out of use until it's fixed", async () => {
  await owner.getByLabel("What's wrong").fill("Door won't close"); await owner.getByLabel("Contractor").fill("FixIt"); await owner.getByLabel("It can't be used until it's repaired").check(); await press(owner, "Open job"); await owner.getByText("Job opened.").waitFor(); await owner.getByText("Under repair").first().waitFor(); await owner.getByText("1 time", { exact: true }).waitFor();
  await owner.goto(BASE + "/assets"); await owner.getByText("1 open job").waitFor(); await owner.locator("main").getByRole("link", { name: "Pizza oven", exact: true }).click(); await press(owner, "Start job"); await owner.getByText("Job started.").waitFor(); await owner.getByLabel("What was done").fill("New hinge"); await press(owner, "Finish job"); await owner.getByText("Job finished.").waitFor();
  expect((await q("select status from assets where id = $1", [oven]))[0].status === "active", "still out of use"); await owner.goto(BASE + "/calendar?month=" + localDay(30).slice(0, 7)); await owner.getByText("Clean the burners: Pizza oven").filter({ visible: true }).first().waitFor();
}, owner);
await step("a learning path gives the next course when one is passed", async () => {
  await owner.goto(BASE + "/training/paths"); await owner.getByLabel("Title").fill("New starters"); await owner.getByLabel("Course 1").selectOption({ label: "Hygiene" }); await owner.getByLabel("Course 2").selectOption({ label: "Ovens" }); await press(owner, "Create path"); await owner.getByText("Learning path created.").waitFor();
  await owner.getByLabel("Eli Employee").check(); await press(owner, "Assign path"); await owner.getByText("Assigned to 1 person.").waitFor(); await owner.getByText("Now on: Hygiene").waitFor();
  await emp.goto(BASE + "/training"); await emp.getByText("0 of 2 courses").waitFor(); expect(await emp.getByRole("link", { name: "Ovens", exact: true }).count() === 0, "second course given too early");
  for (const c of ["Hygiene", "Ovens"]) { await emp.goto(BASE + "/training"); await emp.getByRole("link", { name: c, exact: true }).click(); await emp.getByRole("radio").first().check(); await press(emp, "Submit quiz"); await emp.getByText("You passed with 100%").waitFor(); }
  await emp.goto(BASE + "/training"); await emp.getByText("Finished", { exact: true }).waitFor();
}, emp);
await step("the certificate prints on one landscape page with the person's name", async () => {
  await emp.getByRole("link", { name: "Certificate for Ovens" }).click(); await emp.getByRole("heading", { name: "Certificate of completion" }).waitFor(); await emp.getByText("Eli Employee").waitFor(); const pdf = await emp.pdf({ preferCSSPageSize: true }); expect((pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) ?? []).length === 1, "not one page");
}, emp);
await step("a session records who came and completes its course", async () => {
  await owner.goto(BASE + "/training/sessions/new"); await owner.getByLabel("Title").fill("Fire drill"); await owner.getByLabel("Branch", { exact: true }).selectOption({ label: "Pier" }); await owner.getByLabel("Starts").fill(localDay(-1) + "T09:00"); await owner.getByLabel("Course it covers").selectOption({ label: "Hygiene" }); await owner.getByLabel(/^Attending completes/).check(); await owner.getByLabel("Uma Owner").check(); await owner.getByLabel("Eli Employee").check(); await press(owner, "Plan session"); await owner.getByText(/Session planned/).waitFor();
  await owner.getByLabel("Uma Owner").check(); await press(owner, "Save attendance"); await owner.getByText("Attendance recorded.").waitFor(); await owner.getByText("Held", { exact: true }).waitFor(); await owner.goto(BASE + "/training/sessions"); await owner.getByText("1 of 2").waitFor(); await owner.goto(BASE + "/training"); await owner.getByRole("link", { name: "Certificate for Hygiene" }).waitFor();
}, owner);
await step("staff keep up their own contacts; the job is for managers", async () => {
  await emp.goto(BASE + "/staff"); expect(await emp.getByRole("link", { name: "Uma Owner" }).count() === 0, "employee sees others"); await emp.getByRole("link", { name: "My record" }).click(); await emp.getByLabel("In an emergency, call").fill("Sam Partner"); await emp.getByLabel("Their phone").fill("call me"); await press(emp, "Save contact details"); await emp.getByText(/Enter a phone number using digits/).waitFor();
  await emp.getByLabel("In an emergency, call").fill("Sam Partner"); await emp.getByLabel("Their phone").fill("+1 555 0101"); await press(emp, "Save contact details"); await emp.getByText("Contact details saved.").waitFor(); await emp.getByLabel("Home address").fill("1 Main St"); await press(emp, "Save private details"); await emp.getByText("Private details saved.").waitFor(); expect(await emp.getByRole("button", { name: "Save job details" }).count() === 0, "employee can edit the job");
}, emp);
await step("joining and leaving checklists, and a warning about access left open", async () => {
  await owner.goto(BASE + "/staff/lists"); const t = owner.getByLabel("Joining steps, one per line"); await t.fill("Sign contract\nHand over keys"); await owner.getByRole("button", { name: "Save checklist" }).first().click(); await owner.getByText(/Checklist saved/).waitFor();
  await owner.goto(BASE + "/staff"); await owner.locator("main").getByRole("link", { name: "Eli Employee", exact: true }).click(); await press(owner, "Start joining checklist"); await owner.getByText("Joining checklist started.").waitFor(); await owner.getByRole("button", { name: "Mark done: Sign contract" }).click(); await owner.getByText("Step done.").waitFor(); await owner.getByText("Joining checklist · 1/2").waitFor();
  await owner.getByLabel("Job title").fill("Baker"); await owner.getByLabel("First day").fill("2025-01-06"); await owner.getByLabel("Last day").fill(localDay(-2)); await press(owner, "Save job details"); await owner.getByText("Job details saved.").waitFor(); await owner.getByText(/but can still sign in/).waitFor(); await owner.goto(BASE + "/staff"); await owner.getByText("Left, still has access").waitFor(); await owner.getByText("1 step left").waitFor();
}, owner);
await step("no browser errors", async () => expect(errors.length === 0, errors.join(" | ")));
await browser.close(); process.exit(summary() ? 1 : 0);
