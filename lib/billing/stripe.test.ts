import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { checkoutForm, verifyStripeSignature } from "./stripe";

const now = 1_700_000_000, body = '{"id":"evt_1"}';
const sig = (secret: string, t = now, b = body) => createHmac("sha256", secret).update(`${t}.${b}`).digest("hex");
describe("Stripe webhook signature", () => {
  it("accepts a genuine signature, including while a secret is being rolled", () => {
    expect(verifyStripeSignature("s1", body, `t=${now},v1=${sig("s1")}`, now)).toBe(true);
    expect(verifyStripeSignature("s1", body, `t=${now},v1=${sig("old")},v1=${sig("s1")}`, now)).toBe(true);
  });
  it("refuses a wrong secret, a changed body, an old timestamp and junk", () => {
    expect(verifyStripeSignature("s1", body, `t=${now},v1=${sig("s2")}`, now)).toBe(false);
    expect(verifyStripeSignature("s1", body + " ", `t=${now},v1=${sig("s1")}`, now)).toBe(false);
    expect(verifyStripeSignature("s1", body, `t=${now - 301},v1=${sig("s1", now - 301)}`, now)).toBe(false);
    for (const h of [null, "", "t=,v1=", "v1=" + sig("s1"), `t=${now},v0=${sig("s1")}`, `t=${now},v1=zz`]) expect(verifyStripeSignature("s1", body, h, now)).toBe(false);
    expect(verifyStripeSignature("", body, `t=${now},v1=${sig("")}`, now)).toBe(false);
  });
});
describe("checkout request", () => {
  const input = { invoiceId: "inv", number: "INV-1", amountMinor: 29900, currency: "USD", successUrl: "https://a/ok", cancelUrl: "https://a/no", attempt: 1 };
  it("charges exactly the invoice", () => { const f = checkoutForm(input); expect(f.get("line_items[0][price_data][unit_amount]")).toBe("29900"); expect(f.get("line_items[0][price_data][currency]")).toBe("usd"); expect(f.get("metadata[invoice_id]")).toBe("inv"); });
  it("refuses currencies without hundredths instead of overcharging", () => { expect(() => checkoutForm({ ...input, currency: "JPY" })).toThrow(/JPY/); });
});
