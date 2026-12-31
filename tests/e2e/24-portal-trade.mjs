import { BASE, PW, addBranch, db, expect, lastMailLink, newUser, open, ownerWithCompany, q, step, summary, uniq } from "./helpers.mjs";

console.log("Portal trade: delivery dates, invoices matched to receipts, sealed quotes, files");
const { browser, page: p, errors } = await open(); const CO = `Trade Co ${Date.now()}`, sup = uniq("trsup"), con = uniq("trcon"), pdf = { name: "invoice.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 test") }; let s, c, cid, po;
const join = async (email, name, kind, supplier) => {
  await p.goto(BASE + "/people"); const f = p.locator('form:has(button:has-text("Send portal invitation"))'); await f.getByLabel("Their address").fill(email); await f.getByLabel("They are a").selectOption(kind); if (supplier) await f.getByLabel(/^Supplier/).selectOption({ label: supplier }); await f.getByRole("button", { name: "Send portal invitation" }).click(); await p.getByText(`Portal invitation sent to ${email}`).waitFor();
  const { page: x } = await newUser(browser); await x.goto(await lastMailLink(email, /http\S+\/invite\/\S+/)); await x.getByRole("link", { name: "Create account" }).click(); await x.getByLabel("Your name").fill(name); await x.getByLabel("Work email").fill(email); await x.getByLabel("Password").fill(PW); await x.getByRole("button", { name: "Create account" }).click(); await x.waitForURL(/verify/);
  await x.goto(await lastMailLink(email, /http\S+verify\S+/)); await x.getByRole("button", { name: "Confirm my email" }).click(); await x.waitForURL(/signin/); await x.getByLabel("Email").fill(email); await x.getByLabel("Password").fill(PW); await x.getByRole("button", { name: "Sign in" }).click(); await x.waitForURL(/invite/); await x.getByRole("button", { name: "Accept and open workspace" }).click(); await x.waitForURL(/portal/); return x;
};
await step("a buyer with an order, a supplier and a contractor", async () => {
  await ownerWithCompany(p, uniq("trown"), "Tom Owner", CO); const b = await addBranch(p, "Pier", "PR1"); [{ id: cid }] = await q("select id from companies where name = $1", [CO]);
  const [{ id: sid }] = await q("insert into suppliers(company_id, name) values ($1,'ColdTech') returning id", [cid]), [{ id: it }] = await q("insert into catalog_items(company_id, supplier_id, sku, name, unit_price_minor) values ($1,$2,'P','Panel',5000) returning id", [cid, sid]), [{ user_id: u }] = await q("select user_id from memberships where company_id = $1", [cid]);
  const k = await db.connect(); try { await k.query("begin"); await k.query("set local session_replication_role = replica"); const r = (await k.query("insert into requisitions(company_id, branch_id, supplier_id, number, requester_id, status, total_minor) values ($1,$2,$3,'RQ-1',$4,'ordered',20000) returning id", [cid, b, sid, u])).rows[0].id;
    po = (await k.query("insert into purchase_orders(company_id, branch_id, supplier_id, requisition_id, number, total_minor, created_by) values ($1,$2,$3,$4,'PO-9',20000,$5) returning id", [cid, b, sid, r, u])).rows[0].id; await k.query("insert into po_lines(company_id, po_id, item_id, qty_ordered, unit_price_minor) values ($1,$2,$3,4,5000)", [cid, po, it]); await k.query("commit"); } finally { k.release(); }
  s = await join(sup, "Sid Supplier", "supplier", "ColdTech"); c = await join(con, "Cal Contractor", "contractor");
}, p);
await step("the supplier gives a delivery date and the buyer sees it", async () => {
  const d = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10); await s.getByLabel("Delivery date for order PO-9").fill(d); await s.getByRole("button", { name: "Save date" }).click(); await s.getByText("Delivery date saved.").waitFor(); await p.goto(BASE + "/purchasing/orders/" + po); await p.getByText("Delivery expected").waitFor();
}, p);
await step("the supplier sends an invoice with a file; billing more than the order is refused", async () => {
  await s.getByRole("link", { name: "Invoices" }).click(); const f = async (n, a, file) => { await s.getByLabel("Your invoice number").fill(n); await s.getByLabel("Invoice date").fill("2026-06-01"); await s.getByLabel(/^Amount/).fill(a); if (file) await s.locator("input[type=file]").setInputFiles(file); await s.getByRole("button", { name: "Send invoice" }).click(); };
  await f("CT-1", "500.00"); await s.getByText(/more than the order/).waitFor(); await f("CT-1", "150.00", pdf); await s.getByText("Invoice sent.").waitFor(); await s.getByText("With the buyer").waitFor();
}, s);
await step("the buyer can't approve it until the goods have arrived", async () => {
  await p.goto(BASE + "/purchasing?tab=invoices"); await p.getByRole("link", { name: "PO-9" }).click(); await p.getByText(/more than the goods received so far/).waitFor(); expect(await p.getByRole("button", { name: "Approve" }).count() === 0, "approve offered");
  await p.getByLabel("Arrived now: Panel").fill("3"); await p.getByRole("button", { name: "Record receipt" }).click(); await p.getByText(/Goods accepted so far: \$150\.00/).waitFor(); await p.getByRole("button", { name: "Approve" }).click(); await p.getByText("Invoice approved for payment.").waitFor();
  const href = await p.getByRole("link", { name: "invoice.pdf" }).getAttribute("href"), r = await p.evaluate(async (u) => (await fetch(u)).text(), href); expect(r.startsWith("%PDF"), "file not readable"); expect((await c.evaluate(async (u) => (await fetch(u)).status, href)) === 404, "a contractor can read a supplier's invoice"); expect((await s.evaluate(async (u) => (await fetch(u)).status, href)) === 200, "the supplier can't read its own file");
  await p.getByRole("button", { name: "Mark paid" }).click(); await p.getByText("Marked as paid.").waitFor(); await s.goto(BASE + "/portal?tab=invoices"); await s.getByText(/· paid /).waitFor();
}, p);
await step("quotes are asked for, answered privately and compared", async () => {
  await p.goto(BASE + "/purchasing?tab=quotes"); await p.getByRole("link", { name: "Ask for quotes" }).click(); await p.getByLabel("What do you need?").fill("Refit the cold room"); await p.getByLabel("ColdTech").check(); await p.getByLabel("Cal Contractor").check(); await p.getByRole("button", { name: "Send request" }).click(); await p.getByRole("heading", { name: "Refit the cold room" }).waitFor();
  for (const [x, amt, days] of [[s, "9000", "30"], [c, "8500.50", "14"]]) { await x.goto(BASE + "/portal?tab=quotes"); await x.getByRole("link", { name: "Quotes wanted (1)" }).waitFor(); await x.getByRole("link", { name: "Refit the cold room" }).click(); await x.getByLabel(/^Your price/).fill(amt); await x.getByLabel("Lead time (days)").fill(days); await x.getByRole("button", { name: "Send quote" }).click(); await x.getByText("Quote sent.").waitFor(); }
  expect(!(await c.locator("main").innerText()).includes("9,000"), "a contractor can see a rival's price"); await p.reload(); const rows = await p.getByRole("table").locator("tbody tr").allInnerTexts(); expect(/Cal Contractor.*8,500\.50.*14 days/s.test(rows[0]) && /ColdTech.*9,000/s.test(rows[1]), rows.join("|"));
}, p);
await step("choosing one tells both and closes the request", async () => {
  await p.getByRole("button", { name: "Accept Cal Contractor" }).click(); await p.getByText("Quote accepted.").waitFor(); await c.goto(BASE + "/portal?tab=quotes"); await c.getByText("Accepted").waitFor(); await s.goto(BASE + "/portal?tab=quotes"); await s.getByText("Not chosen").waitFor(); await s.getByRole("link", { name: "Refit the cold room" }).click(); await s.getByText("This request is closed.").waitFor(); expect(await s.getByRole("button", { name: /quote/i }).count() === 0, "can still quote");
}, p);
await step("no browser errors", async () => expect(errors.length === 0, errors.join(" | ")));
await browser.close(); process.exit(summary() ? 1 : 0);
