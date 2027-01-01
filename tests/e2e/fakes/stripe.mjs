// A stand-in for Stripe's API and hosted checkout page. It signs webhooks the way Stripe documents, so the app's real code path runs.
import { createHmac, randomBytes } from "node:crypto";
import { createServer } from "node:http";

export function startFakeStripe({ port = 3201, app, secret }) {
  const sessions = new Map(), calls = [], byKey = new Map(), refunds = [], mode = { refund: "ok" };   // mode.refund: "ok", "refuse" (Stripe says no) or "lost" (made, but the answer never arrives)
  const send = async (type, object, { id = "evt_" + randomBytes(8).toString("hex"), key = secret, t = Math.floor(Date.now() / 1000) } = {}) => {
    const body = JSON.stringify({ id, type, data: { object } });
    const r = await fetch(app + "/api/webhooks/stripe", { method: "POST", body, headers: { "stripe-signature": `t=${t},v1=${createHmac("sha256", key).update(`${t}.${body}`).digest("hex")}` } });
    return { status: r.status, body: await r.text(), id };
  };
  const srv = createServer(async (req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${port}`); let raw = ""; for await (const c of req) raw += c;
    if (req.method === "POST" && url.pathname === "/v1/checkout/sessions") {
      if (req.headers.authorization !== "Bearer sk_test_standin") { res.writeHead(401, { "content-type": "application/json" }); return res.end('{"error":{"message":"bad key"}}'); }
      const k = req.headers["idempotency-key"]; calls.push({ key: k, form: Object.fromEntries(new URLSearchParams(raw)) });
      let s = byKey.get(k); if (!s) { const f = new URLSearchParams(raw), id = "cs_test_" + randomBytes(8).toString("hex"); s = { id, url: `http://127.0.0.1:${port}/pay/${id}`, livemode: false, amount: Number(f.get("line_items[0][price_data][unit_amount]")), currency: f.get("line_items[0][price_data][currency]"), ok: f.get("success_url"), no: f.get("cancel_url"), name: f.get("line_items[0][price_data][product_data][name]") }; byKey.set(k, s); sessions.set(id, s); }
      res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify({ id: s.id, url: s.url, livemode: false }));
    }
    const json = (code, o) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
    if (url.pathname.startsWith("/v1/") && req.headers.authorization !== "Bearer sk_test_standin") return json(401, { error: { message: "bad key" } });
    if (req.method === "GET" && url.pathname.startsWith("/v1/checkout/sessions/")) { const x = sessions.get(url.pathname.split("/").pop()); return x ? json(200, { id: x.id, payment_intent: "pi_" + x.id }) : json(404, { error: { message: "No such checkout session" } }); }
    if (req.method === "GET" && url.pathname === "/v1/refunds") return json(200, { data: refunds.filter((r) => r.payment_intent === url.searchParams.get("payment_intent")) });
    if (req.method === "POST" && url.pathname === "/v1/refunds") {
      const f = new URLSearchParams(raw), pi = f.get("payment_intent"), paid = sessions.get(pi.slice(3))?.amount ?? 0, back = refunds.filter((r) => r.payment_intent === pi).reduce((n, r) => n + r.amount, 0), amount = Number(f.get("amount") ?? paid - back);
      if (mode.refund === "refuse") return json(402, { error: { message: "The card's bank refused the refund." } });
      if (amount <= 0 || amount + back > paid) return json(400, { error: { message: "Refund amount is greater than the charge." } });
      const r = { id: "re_" + randomBytes(8).toString("hex"), status: "succeeded", amount, payment_intent: pi, metadata: { nm_ref: f.get("metadata[nm_ref]") } }; refunds.push(r);
      return mode.refund === "lost" ? json(500, {}) : json(200, r);
    }
    const s = sessions.get(url.pathname.split("/").pop());
    if (s && url.pathname.startsWith("/pay/")) { res.writeHead(200, { "content-type": "text/html" }); return res.end(`<h1>${s.name}</h1><p>${s.amount} ${s.currency}</p><form method="post" action="/do/${s.id}"><button>Pay now</button></form><a href="${s.no}">Cancel</a>`); }
    if (s && url.pathname.startsWith("/do/")) { await send("checkout.session.completed", { id: s.id, payment_status: "paid", amount_total: s.amount, currency: s.currency }); res.writeHead(303, { location: s.ok }); return res.end(); }
    res.writeHead(404); res.end();
  });
  return new Promise((ok) => srv.listen(port, "127.0.0.1", () => ok({ sessions, calls, refunds, mode, send, close: () => srv.close() })));
}
