import { BASE, addBranch, expect, inviteAndJoin, open, ownerWithCompany, q, step, summary, uniq } from "./helpers.mjs";

console.log("Several approval steps on a company's own records: two approvers in turn, an amount, a refusal, withdrawing");
const { browser, page: owner, errors } = await open(); const co = `Refit Co ${Date.now()}`; let cid, tid, mgr, fin;
const press = (p, name) => p.getByRole("button", { name, exact: true }).first().click(), f = (p, l) => p.getByLabel(new RegExp(`^${l}( \\*)?$`)).first(), said = (p, t) => p.getByText(t, { exact: false }).first().waitFor();
const add = async (title, cost) => { await mgr.goto(BASE + "/records/refits/new"); await f(mgr, "Title").fill(title); await mgr.getByLabel("Branch", { exact: true }).selectOption({ label: "Coast" }); if (cost) await f(mgr, "Cost").fill(cost); await press(mgr, "Save"); await mgr.getByRole("heading", { name: title }).waitFor(); return mgr.url().split("?")[0]; };
const inbox = async (p, title) => { await p.goto(BASE + "/approvals"); await p.getByRole("navigation", { name: "Requests" }).getByRole("link", { name: new RegExp(title) }).click(); await p.getByRole("heading", { name: new RegExp(title) }).waitFor(); };

await step("a company, a branch manager and someone in finance", async () => {
  await ownerWithCompany(owner, uniq("refit"), "Rae Owner", co); cid = (await q("select id from companies where name = $1", [co]))[0].id; await q("update subscriptions set plan_id = 'scale', plan_version = (select max(version) from plan_versions where plan_id = 'scale') where company_id = $1", [cid]);
  await addBranch(owner, "Coast", "CO1"); ({ page: mgr } = await inviteAndJoin(owner, browser, uniq("refitm"), "Moe Manager", "Branch manager")); ({ page: fin } = await inviteAndJoin(owner, browser, uniq("refitf"), "Fay Finance", "Finance"));
  await q(`update roles set grants = grants || '[{"resource":"records","actions":["view","create","edit"]}]' where company_id = $1 and name = 'Branch manager'`, [cid]); await q(`update roles set grants = grants || '[{"resource":"approvals","actions":["view","approve"]}]' where company_id = $1 and name = 'Finance'`, [cid]);
  await q("update memberships set approval_limit_minor = 100000000 where company_id = $1", [cid]);
  await owner.goto(BASE + "/studio"); await owner.getByLabel("Name (singular)").fill("Refit"); await owner.getByLabel("Name (plural)").fill("Refits"); await owner.getByLabel("Statuses, in order").fill("Draft, Agreed, Done"); await press(owner, "Add record type"); await said(owner, "Record type added");
  await owner.getByLabel("Add it to").selectOption({ label: "Refits" }); await owner.getByLabel("Field name").fill("Cost"); await owner.getByLabel("Type", { exact: true }).selectOption({ label: "Number" }); await press(owner, "Add field"); await said(owner, "Field added."); tid = (await q("select id from record_types where company_id = $1", [cid]))[0].id;
}, owner);
await step("the owner sets two steps, the second only for larger amounts", async () => {
  await owner.goto(`${BASE}/studio/types/${tid}`); await owner.getByLabel("Before it becomes").selectOption("Agreed"); await owner.getByLabel("Step 1 approver").selectOption({ label: "Company owner" }); await owner.getByLabel("Step 2 (optional)").selectOption({ label: "Finance" }); await owner.locator("[name=from2]").fill("500"); await press(owner, "Save steps"); await said(owner, "Choose the amount field too");
  await owner.goto(`${BASE}/studio/types/${tid}`); await owner.getByLabel("Before it becomes").selectOption("Agreed"); await owner.getByLabel("Amount field").selectOption({ label: "Cost" }); await owner.getByLabel("Step 1 approver").selectOption({ label: "Company owner" }); await owner.getByLabel("Step 2 (optional)").selectOption({ label: "Finance" }); await owner.locator("[name=from2]").fill("500"); await press(owner, "Save steps"); await said(owner, "Approval steps saved."); await said(owner, "Finance (from 500)");
}, owner);
let big, small;
await step("a request needs the amount, then locks the record", async () => {
  big = await add("New counter"); await press(mgr, "Agreed (ask for approval)"); await said(mgr, "Fill in Cost first"); await f(mgr, "Cost").fill("900"); await press(mgr, "Save changes"); await said(mgr, "Saved."); await press(mgr, "Agreed (ask for approval)"); await said(mgr, "Sent for approval."); await said(mgr, "Waiting for approval to become Agreed");
  expect(await mgr.getByRole("button", { name: "Save changes" }).count() === 0, "the record can still be edited");
}, mgr);
await step("the first approver sees the record's details and decides; the second is told and finishes it", async () => {
  await inbox(owner, "New counter"); await said(owner, "$900.00"); await owner.getByLabel("Details").getByText("900").waitFor(); await press(owner, "Approve"); await said(owner, "Decision recorded: approved."); await mgr.goto(big); await said(mgr, "✓ Company owner");
  await fin.goto(BASE + "/notifications"); await said(fin, "Approval needed: "); await inbox(fin, "New counter"); await press(fin, "Approve"); await said(fin, "Decision recorded: approved.");
  await mgr.goto(big); await mgr.getByRole("button", { name: "Save changes" }).waitFor(); expect((await q("select status from records where title = 'New counter' and company_id = $1", [cid]))[0].status === "Agreed", "it didn't move");
}, fin);
await step("a small amount needs one step; a refusal says why and unlocks it", async () => {
  small = await add("Fresh paint", "80"); await press(mgr, "Agreed (ask for approval)"); await said(mgr, "Sent for approval."); await inbox(owner, "Fresh paint"); await press(owner, "Reject with reason"); await said(owner, "Give a reason"); await owner.getByLabel("Reason").fill("Wait until spring"); await press(owner, "Reject with reason"); await said(owner, "Decision recorded: rejected.");
  await mgr.goto(small); await said(mgr, "Not approved to become Agreed"); await said(mgr, "Wait until spring"); await press(mgr, "Agreed (ask for approval)"); await said(mgr, "Sent for approval."); await press(mgr, "Withdraw request"); await said(mgr, "Request withdrawn."); await mgr.getByRole("button", { name: "Save changes" }).waitFor();
  await press(mgr, "Agreed (ask for approval)"); await said(mgr, "Sent for approval."); await inbox(owner, "Fresh paint"); await press(owner, "Approve"); await said(owner, "Decision recorded: approved."); await mgr.goto(small); await press(mgr, "Done"); await said(mgr, "Moved to Done.");
}, mgr);
await step("removing the steps lets people move records themselves again", async () => {
  await owner.goto(`${BASE}/studio/types/${tid}`); await owner.getByRole("button", { name: "Remove Agreed" }).click(); await said(owner, "Approval steps removed."); await add("Shelf", "1000"); await press(mgr, "Agreed"); await said(mgr, "Moved to Agreed.");
}, mgr);
await step("no browser errors", async () => expect(errors.length === 0, errors.join(" | ")));
await browser.close(); process.exit(summary() ? 1 : 0);
