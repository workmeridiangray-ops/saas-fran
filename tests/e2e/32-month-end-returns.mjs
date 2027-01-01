import { BASE, addBranch, expect, inviteAndJoin, open, ownerWithCompany, q, step, summary, uniq } from "./helpers.mjs";

console.log("Month end and returns: ageing, credit note, dispute, close and reopen, printable documents, goods sent back, supplier performance");
const { browser, page: owner, errors } = await open(); const co = `Month Co ${Date.now()}`; let fin, cid, bid, stmt, order;
const press = (p, name) => p.getByRole("button", { name, exact: true }).click(), id = async (sql, args) => (await q(sql, args))[0].id;
await step("a franchise company with an issued, overdue statement and a received order", async () => {
  await ownerWithCompany(owner, uniq("mon"), "Mona Owner", co, "franchise"); cid = await id("select id from companies where name = $1", [co]); await owner.goto(BASE + "/billing?to=scale"); await owner.getByRole("button", { name: /Confirm/ }).click(); await owner.getByText("It applies now, during your trial.").waitFor();
  bid = await addBranch(owner, "Lakeside", "LK1"); const partner = await id("insert into franchise_partners(company_id, name) values ($1, 'Lakeside LLC') returning id", [cid]); await q("update branches set ownership = 'franchise', partner_id = $2 where id = $1", [bid, partner]);
  ({ page: fin } = await inviteAndJoin(owner, browser, uniq("monf"), "Finn Finance", "Finance")); const me = (await q("select user_id from memberships where company_id = $1 order by created_at limit 1", [cid]))[0].user_id;
  const rule = await id("insert into royalty_rules(company_id, version, type, rate_bp, effective_from) values ($1, 1, 'percent', 500, '2026-01-01') returning id", [cid]); const month = (await q("select (date_trunc('month', now()) - interval '2 months')::date::text m"))[0].m;
  await q("insert into sales_reports(company_id, branch_id, period, gross_minor, submitted_by) values ($1,$2,$3,2000000,$4)", [cid, bid, month, me]);
  stmt = await id("insert into statements(company_id, partner_id, branch_id, period, rule_id, rule_version, base_minor, royalty_minor, minimum_applied, prepared_by, status, number, issued_at, due_date) values ($1,$2,$3,$4,$5,1,2000000,100000,false,$6,'issued','ROY-0001', now(), current_date - 40) returning id", [cid, partner, bid, month, rule, me]);
  const sup = await id("insert into suppliers(company_id, name) values ($1, 'ColdTech') returning id", [cid]), item = await id("insert into catalog_items(company_id, supplier_id, sku, name, unit_price_minor) values ($1,$2,'ICE','Ice blocks',500) returning id", [cid, sup]), rq = await id("insert into requisitions(company_id, branch_id, supplier_id, number, requester_id, total_minor, status) values ($1,$2,$3,'REQ-1',$4,5000,'draft') returning id", [cid, bid, sup, me]); await q(`do $$ begin set local session_replication_role = replica; update requisitions set status = 'approved' where id = '${rq}'; end $$`);
  order = await id("insert into purchase_orders(company_id, branch_id, supplier_id, requisition_id, number, total_minor, status, created_by) values ($1,$2,$3,$4,'PO-1',5000,'sent',$5) returning id", [cid, bid, sup, rq, me]); await q("insert into po_lines(company_id, po_id, item_id, qty_ordered, unit_price_minor) values ($1,$2,$3,10,500)", [cid, order, item]);
}, owner);
await step("what each partner owes is shown by how late it is", async () => { await owner.goto(BASE + "/royalties"); const row = owner.getByRole("region", { name: "Owed by partner" }).getByRole("row", { name: /Lakeside LLC/ }); const cells = await row.getByRole("cell").allInnerTexts(); expect(cells[3].includes("1,000.00") && cells[5].includes("1,000.00"), cells.join("|")); }, owner);
await step("finance proposes a credit note, and only someone else can issue it", async () => {
  await fin.goto(BASE + `/royalties/${stmt}`); await fin.getByLabel(/^Amount to credit/).fill("1,000.01"); await fin.getByLabel("Why").fill("Counted twice"); await press(fin, "Propose credit note"); await fin.getByText(/can't be more than what is still owed/i).waitFor();
  await fin.getByLabel(/^Amount to credit/).fill("250.00"); await fin.getByLabel("Why").fill("Counted twice"); await press(fin, "Propose credit note"); await fin.getByText("Credit note sent for approval.").waitFor(); expect(await fin.getByRole("button", { name: "Issue credit note" }).count() === 0, "the proposer can issue it");
  await owner.goto(BASE + `/royalties/${stmt}`); await press(owner, "Issue credit note"); await owner.getByText("Credit note issued. Less is owed now.").waitFor(); await owner.getByText("CRN-0001").waitFor(); await owner.getByText("$750.00").first().waitFor();
}, owner);
await step("a dispute is flagged in the list until it's settled", async () => {
  await owner.getByLabel("What the partner disagrees with").fill("They say March was closed for repairs"); await press(owner, "Record dispute"); await owner.getByText("Dispute recorded.").waitFor(); await owner.goto(BASE + "/royalties"); await owner.getByText("Disputed").waitFor();
  await owner.goto(BASE + `/royalties/${stmt}`); await owner.getByLabel("How it was settled").fill("Checked the till reports"); await press(owner, "Statement stands"); await owner.getByText("Dispute settled.").waitFor(); await owner.goto(BASE + "/royalties"); expect(await owner.getByText("Disputed").count() === 0, "still flagged");
}, owner);
await step("the statement prints on one clean page with the credit on it", async () => {
  await owner.goto(BASE + `/royalties/${stmt}`); await owner.getByRole("link", { name: "Print or save as PDF" }).click(); await owner.waitForURL(/print\/statement/); await owner.getByText(/Credit note CRN-0001: Counted twice/).waitFor(); await owner.getByText("Still owed").waitFor();
  const pdf = await owner.pdf({ format: "A4" }); expect(pdf.subarray(0, 4).toString() === "%PDF" && (pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) ?? []).length === 1, "not one page"); await owner.emulateMedia({ media: "print" }); expect(!(await owner.getByRole("button", { name: "Print or save as PDF" }).isVisible()), "the button prints"); await owner.emulateMedia({ media: null });
}, owner);
await step("closing the month locks it; reopening takes a reason", async () => {
  await owner.goto(BASE + "/royalties?tab=close"); const row = owner.getByRole("listitem").filter({ hasText: "1 of 1 branches have reported sales" }); await row.getByRole("button", { name: /^Close month/ }).click(); await owner.getByText("Month closed.").waitFor();
  let refused = ""; try { await q("update sales_reports set gross_minor = 1 where company_id = $1", [cid]); } catch (e) { refused = e.message; } expect(/month is closed/.test(refused), refused || "changed");
  await owner.locator("summary", { hasText: "Reopen" }).first().click(); await owner.getByLabel("Why").fill("A late refund"); await owner.getByRole("button", { name: "Reopen month" }).click(); await owner.getByText("Month reopened.").waitFor(); await owner.getByText("A late refund").waitFor();
}, owner);
await step("goods go back to the supplier, leave stock and can't be paid for", async () => {
  await owner.goto(BASE + `/purchasing/orders/${order}`); await owner.getByLabel("Arrived now: Ice blocks").fill("10"); await press(owner, "Record receipt"); await owner.getByText("Goods receipt recorded.").waitFor(); await owner.getByText("Send goods back").click(); await owner.getByLabel("How many").fill("4"); await owner.getByLabel("Why they're going back").fill("Melted on arrival"); await press(owner, "Record return"); await owner.getByText(/Return recorded/).waitFor(); await owner.getByText("RTN-0001").waitFor();
  const [r] = await q("select (select sum(qty)::int from stock_movements where company_id = $1) qty, (select received_minor::int from order_match($2)) ok", [cid, order]); expect(r.qty === 6 && r.ok === 3000, JSON.stringify(r));
  await owner.getByLabel("Supplier's reference").fill("CN-77"); await press(owner, "They replaced it"); await owner.getByText("Replacement recorded and added to stock.").waitFor(); await owner.goto(BASE + "/stock?tab=moves"); await owner.getByText(/Supplier return · RTN-0001/).waitFor();
}, owner);
await step("supplier performance and the printable order", async () => {
  await owner.goto(BASE + "/purchasing?tab=performance"); const row = owner.getByRole("row", { name: /ColdTech/ }); await row.getByText("40%").waitFor(); await owner.goto(BASE + `/purchasing/orders/${order}`); await owner.getByRole("link", { name: "Print or save as PDF" }).click(); await owner.getByRole("heading", { name: "Purchase order" }).waitFor(); await owner.getByText("Ice blocks").waitFor();
}, owner);
await step("no browser errors", async () => expect(errors.length === 0, errors.join(" | ")));
await browser.close(); process.exit(summary() ? 1 : 0);
