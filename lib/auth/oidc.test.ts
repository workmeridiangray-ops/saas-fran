import { createHmac, createSign, generateKeyPairSync, type KeyObject } from "node:crypto";
import { describe, expect, it } from "vitest";
import { claimedEmail, pkceChallenge, verifyIdToken, type Claims, type Jwk } from "./oidc";

const NOW = 1_700_000_000, want = { issuer: "https://idp.example", clientId: "app", nonce: "n1" };
const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 }), other = generateKeyPairSync("rsa", { modulusLength: 2048 }), ec = generateKeyPairSync("ec", { namedCurve: "P-256" });
const jwk = (k: KeyObject, kid: string): Jwk => ({ ...(k.export({ format: "jwk" }) as Jwk), kid, use: "sig" });
const keys = [jwk(rsa.publicKey, "r1"), jwk(ec.publicKey, "e1")];
const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const base: Claims = { iss: want.issuer, sub: "u1", aud: "app", exp: NOW + 300, iat: NOW, nonce: "n1", email: "Ann@Example.com" };
const sign = (c: Partial<Claims> = {}, key: KeyObject = rsa.privateKey, header: object = { alg: "RS256", kid: "r1" }) => { const d = `${enc(header)}.${enc({ ...base, ...c })}`; return `${d}.${createSign("SHA256").update(d).sign(key.asymmetricKeyType === "ec" ? { key, dsaEncoding: "ieee-p1363" } : key).toString("base64url")}`; };
const check = (t: string) => verifyIdToken(t, keys, want, NOW);

describe("ID token checks", () => {
  it("accepts genuine RSA and EC tokens", () => { expect(check(sign()).sub).toBe("u1"); expect(check(sign({}, ec.privateKey, { alg: "ES256", kid: "e1" })).sub).toBe("u1"); });
  it("refuses a token signed by someone else, tampered with, unsigned, or using an HMAC trick", () => {
    expect(() => check(sign({}, other.privateKey))).toThrow(/signature/);
    const [h, , s] = sign().split("."); expect(() => check(`${h}.${enc({ ...base, sub: "admin" })}.${s}`)).toThrow(/signature/);
    expect(() => check(`${enc({ alg: "none" })}.${enc(base)}.x`)).toThrow(/algorithm/);
    const d = `${enc({ alg: "HS256", kid: "r1" })}.${enc(base)}`; expect(() => check(`${d}.${createHmac("sha256", rsa.publicKey.export({ type: "spki", format: "pem" })).update(d).digest("base64url")}`)).toThrow(/algorithm/);
    expect(() => check("a.b")).toThrow();
  });
  it("refuses the wrong issuer, application, sign-in or time", () => {
    expect(() => check(sign({ iss: "https://evil.example" }))).toThrow(/issuer/);
    expect(() => check(sign({ aud: "another" }))).toThrow(/different application/); expect(() => check(sign({ aud: ["app", "another"] }))).toThrow(/different application/);
    expect(check(sign({ aud: ["app", "another"], azp: "app" })).sub).toBe("u1");
    expect(() => check(sign({ nonce: "n2" }))).toThrow(/this sign-in/); expect(() => check(sign({ nonce: undefined }))).toThrow(/this sign-in/);
    expect(() => check(sign({ exp: NOW - 600 }))).toThrow(/expired/); expect(() => check(sign({ iat: NOW + 600 }))).toThrow(/yet/);
  });
  it("only trusts an address the provider hasn't marked unverified", () => {
    expect(claimedEmail(base)).toBe("ann@example.com"); expect(claimedEmail({ ...base, email_verified: false })).toBeNull(); expect(claimedEmail({ ...base, email: undefined })).toBeNull();
    expect(claimedEmail({ ...base, email: undefined, preferred_username: "ann@corp.example" })).toBe("ann@corp.example");
  });
  it("matches the PKCE example in RFC 7636", () => expect(pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"));
});
