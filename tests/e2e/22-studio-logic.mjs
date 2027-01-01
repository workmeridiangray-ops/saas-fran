import { BASE, expect, inviteAndJoin, open, ownerWithCompany, q, step, summary, uniq } from "./helpers.mjs";

console.log("Studio logic: sections, conditional fields, links, approvals, automatic actions");
const { browser, page: p, errors } = await open(); const CO = `Logic Co ${Date.now()}`; let mgr;
const form = (b) => p.locator(`form:has(button:has-text("${b}"))`), save = async (btn, msg) => { await p.getByRole("button", { name: btn, exact: true }).click(); await p.getByText(msg).waitFor(); };
const type = async (one, many, st) => { await p.goto(BASE + "/studio"); const f = form("Add record type"); await f.getByLabel("Name (singular)").fill(one); await f.getByLabel("Name (plural)").fill(many); await f.getByLabel("Statuses, in order").fill(st); await save("Add record type", "Record type added."); };
const field = async (label, kind, o = {}) => { await p.goto(BASE + "/studio"); const f = form("Add field"); await f.getByLabel("Add it to").selectOption({ label: "Visits" }); await f.getByLabel("Field name").fill(label); await f.getByLabel("Type", { exact: true }).selectOption(kind); if (o.options) await f.getByLabel(/^Options/).fill(o.options); if (o.link) await f.getByLabel(/^Links to/).selectOption({ label: o.link }); if (o.section) await f.getByLabel("Section").fill(o.section); if (o.required) await f.getByLabel("Required").check(); await save("Add field", "Field added."); };
const edit = async (label) => { await p.goto(BASE + "/studio"); await p.getByRole("link", { name: `Edit ${label}` }).click(); await p.getByRole("heading", { name: `Edit ${label}` }).waitFor(); };

await step("the owner builds a form with sections, a link and a condition", async () => {
  await ownerWithCompany(p, uniq("logic"), "Lola Owner", CO); ({ page: mgr } = await inviteAndJoin(p, browser, uniq("logicmgr"), "Max Manager", "Branch manager"));
  await type("Site", "Sites", "Open, Shut"); await type("Visit", "Visits", "Planned, Done, Signed off");
  await field("Which site", "link", { link: "Sites" }); await field("Certificate number", "text", { required: true, section: "Gas safety" }); await field("Gas on site", "checkbox", { section: "Gas safety" }); await field("Outcome", "select", { options: "Pass, Fail" });
  await edit("Certificate number"); await p.getByLabel("Show this field").selectOption({ label: "Gas on site is yes" }); await save("Save field", "Field saved."); await p.getByText("Shown when Gas on site is yes").waitFor();
}, p);
await step("fields can be put in order", async () => {
  await p.getByRole("button", { name: "Move Gas on site up" }).click(); await p.getByText("Order saved.").waitFor();
  const o = (await q("select f.key from custom_fields f join companies c on c.id = f.company_id where c.name = $1 order by position", [CO])).map((x) => x.key); expect(o.indexOf("gas_on_site") < o.indexOf("certificate_number"), o.join());
}, p);
await step("the dependent field appears only when it applies, and is required only then", async () => {
  await p.goto(BASE + "/records/sites/new"); await p.getByLabel("Title").fill("Pier 9"); await p.getByRole("button", { name: "Save", exact: true }).click(); await p.getByRole("heading", { name: "Pier 9" }).waitFor();
  await p.goto(BASE + "/records/visits/new"); await p.getByText("Gas safety").waitFor(); expect(!(await p.getByLabel("Certificate number").isVisible()), "hidden field is showing");
  await p.getByLabel("Title").fill("Spring visit"); await p.getByLabel("Which site").selectOption({ label: "SIT-0001 · Pier 9" }); await p.getByLabel("Gas on site").check(); await p.getByLabel("Certificate number").waitFor(); await p.getByLabel("Certificate number").fill("C-77");
  await p.getByLabel("Gas on site").uncheck(); expect(!(await p.getByLabel("Certificate number").isVisible()), "didn't hide again"); await p.getByLabel("Gas on site").check();
  await p.getByRole("button", { name: "Save", exact: true }).click(); await p.getByRole("heading", { name: "Spring visit" }).waitFor();
  const [r] = await q("select r.custom from records r join companies c on c.id = r.company_id where c.name = $1 and title = 'Spring visit'", [CO]); expect(r.custom.certificate_number === "C-77" && r.custom.gas_on_site === true, JSON.stringify(r));
}, p);
await step("turning the condition off removes the value it no longer needs", async () => {
  await p.getByLabel("Gas on site").uncheck(); await p.getByRole("button", { name: "Save changes" }).click(); await p.waitForFunction(() => document.querySelector("input[name=cf_gas_on_site]")?.checked === false && !document.querySelector("form [disabled][type=submit]")); await p.reload(); const [r] = await q("select r.custom from records r join companies c on c.id = r.company_id where c.name = $1 and title = 'Spring visit'", [CO]); expect(!("certificate_number" in r.custom), JSON.stringify(r));
}, p);
await step("linked records lead to each other", async () => {
  await p.locator("main").getByRole("link", { name: "SIT-0001 · Pier 9", exact: true }).click(); await p.getByRole("heading", { name: "Pier 9" }).waitFor(); await p.getByText("Linked from").waitFor(); await p.locator("main").getByRole("link", { name: /Spring visit/ }).click(); await p.getByRole("heading", { name: "Spring visit" }).waitFor();
}, p);
await step("the owner sets an approval rule and three automatic actions", async () => {
  await p.goto(BASE + "/studio"); await p.getByRole("link", { name: "Approvals and automatic actions for Visits" }).click(); await p.getByLabel("Signed off").check(); await save("Save approval rule", "Approval rule saved.");
  const f = form("Add action"), add = async (act, more) => { await f.getByLabel("When it becomes").selectOption("Done"); await f.getByLabel("Do this").selectOption({ label: act }); await more(); await save("Add action", "Automatic action added."); };
  await add("Create a task", async () => { await f.getByLabel("Message or task title").fill("Check {title}"); await f.getByLabel("Task for").selectOption({ label: "Max Manager" }); await f.getByLabel("Task due in (days)").fill("2"); });
  await add("Tell everyone with a role", async () => { await f.getByLabel("Role to tell").selectOption({ label: "Branch manager" }); });
  await f.getByLabel("When it becomes").selectOption("Done"); await f.getByLabel("Do this").selectOption({ label: "Fill in a field" }); await f.getByLabel("Field to fill in").selectOption({ label: "Outcome" }); await f.getByLabel("Value").fill("Maybe"); await p.getByRole("button", { name: "Add action" }).click(); await p.getByText("that value doesn't fit Outcome").waitFor();
  await add("Fill in a field", async () => { await f.getByLabel("Field to fill in").selectOption({ label: "Outcome" }); await f.getByLabel("Value").fill("Pass"); });
  await p.getByText("create the task “Check {title}” for Max Manager, due in 2 days").waitFor();
}, p);
await step("changing the status runs them: task, notification and field", async () => {
  await p.goto(BASE + "/records/visits"); await p.locator("main").getByRole("link", { name: "Spring visit", exact: true }).click(); await p.getByRole("button", { name: "Done" }).click(); await p.getByText("Moved to Done.").waitFor();
  expect(await p.getByLabel("Outcome").inputValue() === "Pass", "field not filled in"); await p.getByText("Create a task").waitFor(); await p.getByRole("link", { name: "Open task" }).click(); await p.getByRole("heading", { name: "Check Spring visit" }).waitFor();
  await mgr.goto(BASE + "/notifications"); await mgr.getByText("New task: Check Spring visit").waitFor(); await mgr.getByText(/Visit VIS-0001 is now Done/).waitFor();
}, p);
await step("someone who can't approve records is told, not offered the button", async () => {
  await q("update roles set grants = grants || '[{\"resource\":\"records\",\"actions\":[\"view\",\"edit\"]}]' where name = 'Branch manager' and company_id = (select id from companies where name = $1)", [CO]);
  await mgr.goto(BASE + "/records/visits"); await mgr.locator("main").getByRole("link", { name: "Spring visit", exact: true }).click(); await mgr.getByText("Signed off needs someone who can approve records.").waitFor(); expect(await mgr.getByRole("button", { name: "Signed off" }).count() === 0, "button offered");
  await p.goto(BASE + "/records/visits"); await p.locator("main").getByRole("link", { name: "Spring visit", exact: true }).click(); await p.getByRole("button", { name: "Signed off" }).click(); await p.getByText("Moved to Signed off.").waitFor();
}, p);
await step("no browser errors", async () => expect(errors.length === 0, errors.join(" | ")));
await browser.close(); process.exit(summary() ? 1 : 0);
