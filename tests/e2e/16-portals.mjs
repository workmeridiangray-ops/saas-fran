import { BASE, PW, addBranch, expect, lastMailLink, newUser, open, ownerWithCompany, q, db, step, summary, uniq } from "./helpers.mjs";

console.log("Portals: a supplier sees only its own orders; a contractor only their own tasks");
const { browser, page: owner, errors } = await open();
const CO = `Portal Co ${Date.now()}`; const ownerEmail = uniq("portowner"), supEmail = uniq("portsup"), conEmail = uniq("portcon");
let sup, con, companyId, poA;

const joinAs = async (email, name) => {
  const { page } = await newUser(browser); const url = await lastMailLink(email, /http\S+\/invite\/\S+/);
  await page.goto(url); await page.getByRole("link", { name: "Create account" }).click();
  await page.getByLabel("Your name").fill(name); await page.getByLabel("Work email").fill(email); await page.getByLabel("Password").fill(PW);
  await page.getByRole("button", { name: "Create account" }).click(); await page.waitForURL(/verify/);
  await page.goto(await lastMailLink(email, /http\S+verify\S+/)); await page.getByRole("button", { name: "Confirm my email" }).click(); await page.waitForURL(/signin/);
  await page.getByLabel("Email").fill(email); await page.getByLabel("Password").fill(PW); await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/invite/); await page.getByRole("button", { name: "Accept and open workspace" }).click(); return page;
};
const invite = async (email, kindLabel, supplier) => {
  await owner.goto(BASE + "/people"); const f = owner.locator('form:has(button:has-text("Send portal invitation"))');
  await f.getByLabel("Their address").fill(email); await f.getByLabel("They are a").selectOption({ label: kindLabel });
  if (supplier) await f.getByLabel(/^Supplier/).selectOption({ label: supplier });
  await f.getByRole("button", { name: "Send portal invitation" }).click(); await owner.getByText(`Portal invitation sent to ${email}`).waitFor();
};

await step("a company with two suppliers and an order for each", async () => {
  await ownerWithCompany(owner, ownerEmail, "Pia Owner", CO); const branchId = await addBranch(owner, "Harbour", "HB1");
  await owner.goto(BASE + "/purchasing?tab=suppliers");
  for (const n of ["ColdTech", "Brightware"]) { await owner.getByLabel(/^Name/).first().fill(n); await owner.getByRole("button", { name: "Add supplier" }).click(); await owner.getByText(`${n} added.`).waitFor(); }
  [{ id: companyId }] = await q("select id from companies where name = $1", [CO]);
  const c = await db.connect();
  try {
    await c.query("begin"); await c.query("set local session_replication_role = replica");   // fixtures only: skip the approval workflow
    const [{ id: uid }] = (await c.query("select user_id id from memberships where company_id = $1 limit 1", [companyId])).rows;
    for (const [n, total] of [["ColdTech", 4000], ["Brightware", 9900]]) {
      const [{ id: sid }] = (await c.query("select id from suppliers where company_id = $1 and name = $2", [companyId, n])).rows;
      const [{ id: rid }] = (await c.query("insert into requisitions(company_id, branch_id, supplier_id, number, requester_id, status, total_minor) values ($1,$2,$3,$4,$5,'approved',$6) returning id", [companyId, branchId, sid, `R-${n}`, uid, total])).rows;
      const [{ id: pid }] = (await c.query("insert into purchase_orders(company_id, branch_id, supplier_id, requisition_id, number, total_minor, created_by) values ($1,$2,$3,$4,$5,$6,$7) returning id", [companyId, branchId, sid, rid, `PO-${n}`, total, uid])).rows;
      if (n === "ColdTech") poA = pid;
    }
    await c.query("commit");
  } finally { c.release(); }
});
await step("the owner invites a supplier; they accept and land in the portal", async () => {
  await invite(supEmail, "Supplier (sees their own orders)", "ColdTech"); sup = await joinAs(supEmail, "Sid Supplier");
  await sup.waitForURL(/\/portal/); await sup.getByRole("heading", { name: "My portal" }).waitFor();
});
await step("the supplier sees their own order and not the other supplier's", async () => {
  await sup.getByRole("cell", { name: "PO-ColdTech" }).waitFor(); expect(await sup.getByText("PO-Brightware").count() === 0, "another supplier's order is visible");
  expect(await sup.getByText("Harbour").count() > 0, "deliver-to branch missing");
});
await step("the supplier's menu is just the portal, and company screens are closed to them", async () => {
  const nav = sup.getByRole("navigation", { name: "Main" }); await nav.getByRole("link", { name: "My portal" }).waitFor(); expect(await nav.getByRole("link").count() === 1, "extra menu items for a supplier");
  for (const p of ["/branches", "/purchasing", "/people", "/billing", "/audit"]) { await sup.goto(BASE + p); expect(await sup.getByRole("table").count() === 0 && await sup.getByRole("button", { name: /Add|Invite|Send/ }).count() === 0, `${p} shows data to a supplier`); }
});
await step("the supplier acknowledges with a note; the buyer sees it; it can't be done twice", async () => {
  await sup.goto(BASE + "/portal"); await sup.getByLabel(/Note for order PO-ColdTech/).fill("Delivering Tuesday"); await sup.getByRole("button", { name: "Acknowledge" }).click();
  await sup.getByText("Order acknowledged.").waitFor(); await sup.getByText(/Delivering Tuesday/).waitFor(); expect(await sup.getByRole("button", { name: "Acknowledge" }).count() === 0, "can acknowledge twice");
  const [o] = await q("select acknowledged_at, supplier_note from purchase_orders where id = $1", [poA]); expect(o.acknowledged_at && o.supplier_note === "Delivering Tuesday", JSON.stringify(o));
});
await step("the other supplier's order is untouched", async () => {
  const [o] = await q("select acknowledged_at from purchase_orders where number = 'PO-Brightware' and company_id = $1", [companyId]); expect(o.acknowledged_at === null, "acknowledged by the wrong supplier");
});
await step("a contractor is invited, gets a task, and sees only that", async () => {
  await invite(conEmail, "Contractor (sees tasks assigned to them)"); con = await joinAs(conEmail, "Cal Contractor"); await con.waitForURL(/\/portal/);
  const [{ user_id: cid }] = await q("select m.user_id from memberships m join profiles p on p.id = m.user_id where m.company_id = $1 and lower(p.email) = $2", [companyId, conEmail.toLowerCase()]);
  const [{ user_id: oid }] = await q("select m.user_id from memberships m join profiles p on p.id = m.user_id where m.company_id = $1 and lower(p.email) = $2", [companyId, ownerEmail.toLowerCase()]);
  await q("insert into tasks(company_id, title, assignee_id, created_by) values ($1,'Repair the gate',$2,$3), ($1,'Staff rota',$3,$3)", [companyId, cid, oid]);
  await con.goto(BASE + "/portal"); await con.locator("main").getByRole("link", { name: "Repair the gate", exact: true }).waitFor(); expect(await con.getByText("Staff rota").count() === 0, "contractor sees someone else's task");
});
await step("a contractor can't reach people, purchasing or billing, or invite anyone", async () => {
  for (const p of ["/people", "/purchasing", "/billing", "/branches"]) { await con.goto(BASE + p); expect(await con.getByRole("table").count() === 0 && await con.getByRole("button", { name: /Add|Invite|Send/ }).count() === 0, `${p} shows data to a contractor`); }
});
await step("a person who is already a member can't be re-invited as an outside person", async () => {
  await owner.goto(BASE + "/people"); const f = owner.locator('form:has(button:has-text("Send portal invitation"))'); await f.getByLabel("Their address").fill(conEmail); await f.getByLabel("They are a").selectOption({ label: "Auditor (runs inspections)" });
  await f.getByRole("button", { name: "Send portal invitation" }).click(); await owner.getByText("already a member").waitFor();
});
await step("suspending the supplier removes their access at once", async () => {
  await q("update memberships set status = 'suspended' where company_id = $1 and supplier_id is not null", [companyId]);
  await sup.goto(BASE + "/portal"); expect(await sup.getByRole("cell", { name: "PO-ColdTech" }).count() === 0, "suspended supplier still sees orders");
});
await step("no browser errors", async () => expect(errors.length === 0, errors.join(" | ")));
await browser.close(); process.exit(summary() ? 1 : 0);
