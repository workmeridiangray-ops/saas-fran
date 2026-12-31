import { BASE, addBranch, expect, inviteAndJoin, open, ownerWithCompany, q, step, summary, uniq } from "./helpers.mjs";

console.log("Checklists: fill in, save, submit with everything required, send back, correct, approve");
const { browser, page: owner, errors } = await open(); const co = `Check Co ${Date.now()}`; let mgr, url;
await step("a branch has today's opening and closing checklists", async () => {
  await ownerWithCompany(owner, uniq("chk"), "Cho Owner", co); await addBranch(owner, "Harbour", "HB1"); ({ page: mgr } = await inviteAndJoin(owner, browser, uniq("chkm"), "Mo Manager", "Branch manager"));
  await mgr.goto(BASE + "/checklists"); await mgr.getByRole("link", { name: /Start/ }).first().click(); await mgr.waitForURL(/\/checklists\/[0-9a-f-]{36}\/[0-9a-f-]{36}/); await mgr.getByRole("button", { name: "Submit for review" }).waitFor(); url = mgr.url().split("?")[0];
}, owner);
await step("progress is kept, and it can't be submitted with a required item open", async () => {
  await mgr.getByRole("radio", { name: "Done" }).first().check({ force: true }); await mgr.getByRole("button", { name: "Save progress" }).click(); await mgr.getByText("Progress saved.").waitFor(); await mgr.goto(url);
  expect(await mgr.getByRole("radio", { name: "Done" }).first().isChecked(), "the saved answer was lost"); await mgr.getByRole("button", { name: "Submit for review" }).click(); await mgr.getByText(/Complete the required items first/).waitFor();
}, mgr);
const fill = async () => { await mgr.goto(url); for (const r of await mgr.getByRole("radio", { name: "Done" }).all()) await r.check({ force: true }); await mgr.getByRole("button", { name: "Submit for review" }).click(); await mgr.getByText("Checklist submitted for review.").waitFor(); };
await step("once submitted it can be read but not changed", async () => { await fill(); await mgr.goto(url); await mgr.getByText(/can't be edited/).waitFor(); expect(await mgr.getByRole("button", { name: "Submit for review" }).count() === 0, "still editable"); }, mgr);
await step("the reviewer sends it back with a reason, which the branch sees", async () => {
  await owner.goto(BASE + "/checklists?tab=review"); await owner.getByText("Mo Manager").waitFor(); await owner.getByPlaceholder(/Note \(required to send back\)/).or(owner.getByLabel(/Note \(required to send back\)/)).first().fill("The back door was open"); await owner.getByRole("button", { name: "Send back" }).click(); await owner.getByText("Sent back for correction.").waitFor();
  await mgr.goto(url); await mgr.getByText("The back door was open").waitFor();
}, owner);
await step("it is corrected, submitted again and approved", async () => {
  await fill(); await owner.goto(BASE + "/checklists?tab=review"); await owner.getByRole("button", { name: "Approve" }).click(); await owner.getByText("Checklist approved.").waitFor();
  const [r] = await q("select r.status from checklist_runs r join companies c on c.id = r.company_id where c.name = $1", [co]); expect(r.status === "approved", r.status);
}, owner);
await step("no browser errors", async () => expect(errors.length === 0, errors.join(" | ")));
await browser.close(); process.exit(summary() ? 1 : 0);
