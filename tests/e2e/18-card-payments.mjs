import { BASE, expect, open, ownerWithCompany, q, step, summary, uniq } from "./helpers.mjs";
import { startFakeStripe } from "./fakes/stripe.mjs";

console.log("Card payments: hosted checkout -> signed webhook -> invoice paid (Stripe stand-in)");
const SECRET = process.env.STRIPE_WEBHOOK_SECRET ?? "whsec_standin";
const stripe = await startFakeStripe({ app: BASE, secret: SECRET });
const { browser, page, errors } = await open(); const CO = `Card Co ${Date.now()}`;
const cron = () => fetch(BASE + "/api/cron/renewals", { method: "POST", headers: { Authorization: "Bearer test-cron-secret-0123456789" } });
const inv = async () => (await q("select i.* from platform_invoices i join companies c on c.id = i.company_id where c.name = $1 order by i.period_start desc limit 1", [CO]))[0];
const status = async () => (await q("select status from companies where name = $1", [CO]))[0].status;

await step("a company whose trial ended has an unpaid invoice", async () => {
  await ownerWithCompany(page, uniq("cardowner"), "Cara Owner", CO);
  await q("update subscriptions set current_period_end = now() - interval '12 days' where company_id = (select id from companies where name = $1)", [CO]); await cron(); await cron();
  expect(await status() === "suspended", "expected a long-overdue company to be read-only: " + await status());
}, page);
await step("cancelling at the checkout charges nothing", async () => {
  await page.goto(BASE + "/billing"); await page.getByRole("button", { name: "Pay by card" }).click(); await page.getByRole("heading", { name: /invoice/, level: 1 }).waitFor(); await page.getByText("29900 usd").waitFor();
  await page.getByRole("link", { name: "Cancel" }).click(); await page.getByText("Nothing was charged.").waitFor(); expect((await inv()).status === "open", "invoice changed");
}, page);
await step("forged, replayed and altered webhooks are refused", async () => {
  const s = [...stripe.sessions.values()].at(-1), good = { id: s.id, payment_status: "paid", amount_total: s.amount, currency: s.currency };
  expect((await stripe.send("checkout.session.completed", good, { key: "whsec_wrong" })).status === 400, "forged signature accepted");
  expect((await stripe.send("checkout.session.completed", good, { t: Math.floor(Date.now() / 1000) - 3600 })).status === 400, "hour-old webhook accepted");
  expect((await fetch(BASE + "/api/webhooks/stripe", { method: "POST", body: "{}" })).status === 400, "unsigned webhook accepted");
  expect((await stripe.send("checkout.session.completed", { ...good, payment_status: "unpaid" })).body.includes("ignored"), "unpaid checkout counted as paid");
  expect((await inv()).status === "open", "invoice was marked paid by a bad webhook");
});
await step("paying reuses the same checkout, marks the invoice paid and unlocks the workspace", async () => {
  const n = stripe.sessions.size; await page.goto(BASE + "/billing"); await page.getByRole("button", { name: "Pay by card" }).click(); await page.getByRole("button", { name: "Pay now" }).click();
  await page.getByText("Payment received").waitFor(); expect(stripe.sessions.size === n, "a second checkout was created"); expect((await inv()).status === "paid", "not paid"); expect(await status() === "active", await status());
}, page);
await step("the same event delivered twice changes nothing", async () => {
  const s = [...stripe.sessions.values()].at(-1), o = { id: s.id, payment_status: "paid", amount_total: s.amount, currency: s.currency };
  const a = await stripe.send("checkout.session.completed", o, { id: "evt_twice_" + s.id }), b = await stripe.send("checkout.session.completed", o, { id: "evt_twice_" + s.id });
  expect(a.status === 200 && b.status === 200 && b.body.includes("repeat"), a.body + b.body);
});
await step("no card details are ever sent to the app, only a checkout for the invoice amount", async () => {
  const f = stripe.calls.at(-1).form; expect(f["line_items[0][price_data][unit_amount]"] === "29900" && f.mode === "payment", JSON.stringify(f)); expect(!Object.keys(f).some((k) => /card|cvc/i.test(k)), "card fields");
});
await step("no browser errors", async () => expect(errors.length === 0, errors.join(" | ")));
stripe.close(); await browser.close(); process.exit(summary() ? 1 : 0);
