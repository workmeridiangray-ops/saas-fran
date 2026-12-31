import { connect, createServer } from "node:net";
import { BASE, addBranch, expect, newUser, open, ownerWithCompany, q, step, summary, uniq } from "./helpers.mjs";

console.log("Offline inspections: save on the device, work without a connection, sync once, handle conflicts");
// The browser talks to the app through this relay; closing it is a real loss of connection, service worker included.
const PORT = 3190, OFF = `http://127.0.0.1:${PORT}`; const socks = new Set(); let relay;
const online = () => new Promise((ok) => { relay = createServer((c) => { const u = connect(Number(new URL(BASE).port), "127.0.0.1"); for (const s of [c, u]) { socks.add(s); s.on("error", () => {}); s.on("close", () => socks.delete(s)); } c.pipe(u); u.pipe(c); }).listen(PORT, "127.0.0.1", ok); });
const offline = () => new Promise((ok) => { relay.close(() => ok()); for (const s of socks) s.destroy(); });
const { browser, page, errors } = await open(); const real = () => errors.filter((e) => !/net::|Failed to fetch|service worker/i.test(e)); const CO = `Field Co ${Date.now()}`; let cid, uid, ids;
const row = async (id) => (await q("select status, score, offline, performed_at, completed_at, client_key from inspections where id = $1", [id]))[0];
const item = (t) => page.locator("li", { hasText: t }).last();
const answer = async (fail) => { for (const t of ["Premises clean and tidy", "Safety equipment present", "Staff in correct uniform", "Current SOPs displayed"]) await item(t).getByText(t.startsWith(fail ?? "~") ? "Fail" : "Pass", { exact: true }).click(); };

await step("three inspections are scheduled for one inspector", async () => {
  await online(); await ownerWithCompany(page, uniq("field"), "Finn Field", CO); await addBranch(page, "Pier", "PR1"); await addBranch(page, "Hill", "HL1"); await addBranch(page, "Dock", "DK1");
  [{ cid, uid }] = await q("select c.id cid, m.user_id uid from companies c join memberships m on m.company_id = c.id where c.name = $1", [CO]);
  ids = Object.fromEntries((await q("insert into inspections(company_id, branch_id, template_id, inspector_id, scheduled_for) select $1, b.id, (select id from inspection_templates where company_id = $1 limit 1), $2, current_date from branches b where b.company_id = $1 returning id, (select name from branches where id = branch_id) n", [cid, uid])).map((r) => [r.n, r.id]));
}, page);
await step("opening the offline page saves them on the device", async () => {
  await page.goto(BASE + "/inspections"); expect(await page.getByRole("link", { name: "Work offline" }).getAttribute("href") === "/offline", "no link"); await page.goto(OFF + "/offline");
  await page.getByText("ready to open without a connection").waitFor(); for (const b of ["Pier", "Hill", "Dock"]) await page.getByRole("button", { name: `Start ${b}` }).waitFor();
}, page);
await step("with no connection the page still opens, and other pages lead back to it", async () => {
  await offline(); await page.goto(OFF + "/offline"); await page.getByText("You're offline.").waitFor(); await page.getByRole("button", { name: "Start Pier" }).waitFor();
  await page.goto(OFF + "/tasks"); await page.waitForURL(/\/offline\?from=/); await page.getByRole("button", { name: "Start Pier" }).waitFor();
}, page);
await step("an unfinished or unexplained inspection can't be finished", async () => {
  await page.getByRole("button", { name: "Start Pier" }).click(); await page.getByRole("button", { name: "Finish inspection" }).click(); await page.getByText("4 still open").waitFor();
  await answer("Premises"); await page.getByRole("button", { name: "Finish inspection" }).click(); await page.getByText(/Say what you found.*Premises/).waitFor();
}, page);
await step("answers survive closing the page, and a photo can be taken", async () => {
  await page.getByLabel("Comment for Premises clean and tidy").fill("Grease behind the fryer");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"); await page.getByLabel("Photo for Premises clean and tidy").setInputFiles({ name: "fryer.png", mimeType: "image/png", buffer: png }); await page.getByText("1 photos").waitFor();
  await page.goto(OFF + "/offline"); await page.getByRole("button", { name: "Continue Pier" }).click(); expect(await page.getByLabel("Comment for Premises clean and tidy").inputValue() === "Grease behind the fryer", "comment lost"); await page.getByText("1 photos").waitFor();
  await page.getByRole("button", { name: "Finish inspection" }).click(); await page.getByText("Finished, waiting to sync").waitFor(); expect((await row(ids.Pier)).status === "scheduled", "reached the server while offline?");
}, page);
await step("meanwhile a manager completes one of the others", async () => {
  await page.getByRole("button", { name: "Start Hill" }).click(); await answer(); await page.getByRole("button", { name: "Finish inspection" }).click(); await page.getByText("Finished, waiting to sync").nth(1).waitFor();
  await q("update inspections set status = 'completed', completed_at = now(), score = 55 where id = $1", [ids.Hill]);
}, page);
await step("back online, finished work syncs: score, finding and photo arrive once", async () => {
  await online(); await page.getByRole("button", { name: "Sync now" }).click(); await page.getByText(/Synced · 75%/).waitFor(); const r = await row(ids.Pier);
  expect(r.status === "completed" && Number(r.score) === 75 && r.offline && r.performed_at < r.completed_at, JSON.stringify(r));
  const f = await q("select f.id, f.comment, (select count(*)::int from attachments a where a.subject_id = f.id) n from findings f where inspection_id = $1", [ids.Pier]); expect(f.length === 1 && f[0].comment === "Grease behind the fryer" && f[0].n === 1, JSON.stringify(f));
}, page);
await step("the manager's result stands, and the person is told instead of losing work silently", async () => {
  await page.getByText(/Their result stands/).waitFor(); expect(Number((await row(ids.Hill)).score) === 55, "the first result was overwritten");
  const d = page.waitForEvent("download"); await page.getByRole("button", { name: "Download my copy" }).click(); await d;
}, page);
const post = (p, body, headers = { "Content-Type": "application/json" }) => p.evaluate(async ([b, h]) => { const r = await fetch("/api/offline/inspections", { method: "POST", headers: h, body: JSON.stringify(b) }); return { status: r.status, body: await r.json().catch(() => null) }; }, [body, headers]);
await step("the same work sent twice changes nothing", async () => {
  const r = await row(ids.Pier), again = await post(page, { id: ids.Pier, company: cid, clientKey: r.client_key, performedAt: new Date().toISOString(), answers: {}, comments: {} }); expect(again.status === 200 && again.body.kind === "repeat", JSON.stringify(again));
  expect((await q("select count(*)::int n from findings where inspection_id = $1", [ids.Pier]))[0].n === 1, "duplicate findings");
});
await step("the server checks everything again: incomplete work, other companies and strangers are refused", async () => {
  const k = "11111111-1111-4111-8111-" + String(Date.now()).slice(-12), b = { id: ids.Dock, company: cid, clientKey: k, performedAt: new Date().toISOString(), answers: {}, comments: {} };
  const inc = await post(page, b); expect(inc.status === 422 && /Answer every item/.test(inc.body.error), JSON.stringify(inc)); expect((await post(page, { ...b, company: ids.Dock })).status === 412, "wrong company accepted");
  const { page: s } = await newUser(browser); await s.goto(BASE + "/signin"); expect((await post(s, b)).status === 401, "signed-out sync accepted");
  await ownerWithCompany(s, uniq("rival"), "Riva", `Rival ${Date.now()}`); const [{ id: rc }] = await q("select m.company_id id from memberships m join identity.users u on u.id = m.user_id where u.display_name = 'Riva' order by u.created_at desc limit 1");
  const x = await post(s, { ...b, company: rc }); expect(x.status === 422 && /wasn't found/.test(x.body.error), JSON.stringify(x)); expect((await row(ids.Dock)).status === "scheduled", "another company completed it");
});
await step("no browser errors", async () => expect(real().length === 0, real().join(" | ")));
await offline(); await browser.close(); process.exit(summary() ? 1 : 0);
