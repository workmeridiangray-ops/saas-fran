import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { SignedXml } from "xml-crypto";
import { describe, expect, it } from "vitest";
import { peek, readMetadata, readResponse, requestUrl, spMetadata, type SamlProvider } from "./saml";

function keys(bits = 2048) { const d = mkdtempSync(join(tmpdir(), "saml-")); execFileSync("openssl", ["req", "-x509", "-newkey", `rsa:${bits}`, "-nodes", "-keyout", `${d}/k`, "-out", `${d}/c`, "-days", "30", "-subj", "/CN=test"], { stdio: "ignore" }); const r = { key: readFileSync(`${d}/k`, "utf8"), cert: readFileSync(`${d}/c`, "utf8") }; rmSync(d, { recursive: true }); return r; }
const idp = keys(), rogue = keys(), ME = "https://app.test/api/auth/saml/metadata", ACS = "https://app.test/api/auth/saml/acs", IDP = "https://idp.test/entity", REQ = "_req1", P: SamlProvider = { entityId: IDP, ssoUrl: "https://idp.test/sso?idpid=7", certs: [idp.cert] };
const at = (s: number) => new Date(Date.now() + s * 1000).toISOString();
type O = Partial<{ key: string; sign: "assertion" | "response" | "none"; sha1: boolean; aud: string; iss: string; req: string; to: string; until: number; nameId: string; format: string; attrs: Record<string, string>; edit: (x: string) => string }>;
function answer(o: O = {}) {
  const iss = o.iss ?? IDP, req = o.req ?? REQ;
  const a = `<saml:Assertion xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" ID="_a1" Version="2.0" IssueInstant="${at(0)}"><saml:Issuer>${iss}</saml:Issuer><saml:Subject><saml:NameID Format="urn:oasis:names:tc:SAML:${o.format ?? "1.1:nameid-format:emailAddress"}">${o.nameId ?? "emma@corp.test"}</saml:NameID><saml:SubjectConfirmation Method="urn:oasis:names:tc:SAML:2.0:cm:bearer"><saml:SubjectConfirmationData InResponseTo="${req}" Recipient="${o.to ?? ACS}" NotOnOrAfter="${at(o.until ?? 300)}"/></saml:SubjectConfirmation></saml:Subject><saml:Conditions NotBefore="${at(-5)}" NotOnOrAfter="${at(o.until ?? 300)}"><saml:AudienceRestriction><saml:Audience>${o.aud ?? ME}</saml:Audience></saml:AudienceRestriction></saml:Conditions><saml:AuthnStatement AuthnInstant="${at(0)}"/><saml:AttributeStatement>${Object.entries(o.attrs ?? { displayName: "Emma Example" }).map(([k, v]) => `<saml:Attribute Name="${k}"><saml:AttributeValue>${v}</saml:AttributeValue></saml:Attribute>`).join("")}</saml:AttributeStatement></saml:Assertion>`;
  let x = `<samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" ID="_r1" Version="2.0" IssueInstant="${at(0)}" InResponseTo="${req}" Destination="${ACS}"><saml:Issuer xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion">${iss}</saml:Issuer><samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status>${a}</samlp:Response>`;
  if (o.sign !== "none") {
    const s = new SignedXml({ privateKey: o.key ?? idp.key, signatureAlgorithm: o.sha1 ? "http://www.w3.org/2000/09/xmldsig#rsa-sha1" : "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256", canonicalizationAlgorithm: "http://www.w3.org/2001/10/xml-exc-c14n#" }), path = o.sign === "response" ? "/*[local-name(.)='Response']" : "//*[local-name(.)='Assertion']";
    s.addReference({ xpath: path, transforms: ["http://www.w3.org/2000/09/xmldsig#enveloped-signature", "http://www.w3.org/2001/10/xml-exc-c14n#"], digestAlgorithm: o.sha1 ? "http://www.w3.org/2000/09/xmldsig#sha1" : "http://www.w3.org/2001/04/xmlenc#sha256" });
    s.computeSignature(x, { location: { reference: `${path}/*[local-name(.)='Issuer']`, action: "after" } }); x = s.getSignedXml();
  }
  return Buffer.from((o.edit ?? ((y) => y))(x)).toString("base64");
}
const read = (o?: O, req = REQ) => readResponse(answer(o), P, ME, ACS, req);

describe("SAML answers", () => {
  it("reads who signed in, whether the assertion or the whole response is signed", async () => {
    expect(await read()).toEqual({ sub: "emma@corp.test", email: "emma@corp.test", name: "Emma Example" });
    expect((await read({ sign: "response" })).email).toBe("emma@corp.test");
  });
  it("finds the address in the name ID or the usual attributes, and prefers the one the administrator mapped", async () => {
    expect(await read({ format: "2.0:nameid-format:persistent", nameId: "x-81", attrs: { "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress": "Emma@Corp.test", firstName: "Emma", lastName: "E" } })).toEqual({ sub: "x-81", email: "emma@corp.test", name: "Emma E" });
    expect((await read({ attrs: { mail: "boss@corp.test" } })).email).toBe("emma@corp.test");
    expect((await read({ format: "2.0:nameid-format:transient", nameId: "once", attrs: { mail: "emma@corp.test" } })).sub).toBe("emma@corp.test");
    await expect(read({ format: "2.0:nameid-format:persistent", nameId: "x-81" })).rejects.toThrow(/didn't send an email/);
  });
  it.each<[string, O]>([["no signature", { sign: "none" }], ["another key", { key: rogue.key }], ["SHA-1", { sha1: true }], ["another audience", { aud: "https://other.test" }], ["another issuer", { iss: "https://evil.test" }], ["another request", { req: "_other" }], ["another address", { to: "https://other.test/acs" }], ["an expired answer", { until: -120 }],
    ["a changed address", { edit: (x) => x.replace(">emma@corp.test<", ">boss@corp.test<") }], ["a changed address under a signed response", { sign: "response", edit: (x) => x.replace(">emma@corp.test<", ">boss@corp.test<") }],
    ["a second, unsigned assertion", { edit: (x) => { const a = x.slice(x.indexOf("<saml:Assertion"), x.indexOf("</saml:Assertion>") + 17); return x.replace("<saml:Assertion", a.replace(/<(ds:)?Signature[\s\S]*<\/(ds:)?Signature>/, "").replace('ID="_a1"', 'ID="_a2"').replace("emma@", "boss@") + "<saml:Assertion"); } }],
    ["a DOCTYPE", { edit: (x) => `<!DOCTYPE x [<!ENTITY e "v">]>${x}` }]])("refuses %s", async (_n, o) => { await expect(read(o)).rejects.toThrow(); });
  // Comments aren't covered by the signature, so an attacker with the longer address could try to cut it down to someone else's.
  it("isn't fooled by a comment slipped into a signed address", async () => { expect((await read({ nameId: "emma@corp.test.evil.test", edit: (x) => x.replace("emma@corp.test.evil", "emma@corp.test<!---->.evil") })).email).toBe("emma@corp.test.evil.test"); });
  it("looks at an unverified answer only to see who sent it", () => expect(peek(answer())).toEqual({ issuer: IDP, answersARequest: true }));
});
describe("SAML requests and metadata", () => {
  const md = (o: { cert?: string; loc?: string; signed?: string; use?: string } = {}) => `<EntityDescriptor xmlns="urn:oasis:names:tc:SAML:2.0:metadata" entityID="${IDP}"><IDPSSODescriptor ${o.signed ? 'WantAuthnRequestsSigned="true" ' : ""}protocolSupportEnumeration="urn:oasis:names:tc:SAML:2.0:protocol"><KeyDescriptor${o.use ? ` use="${o.use}"` : ""}><KeyInfo xmlns="http://www.w3.org/2000/09/xmldsig#"><X509Data><X509Certificate>${(o.cert ?? idp.cert).replace(/-----[A-Z ]+-----|\n/g, "")}</X509Certificate></X509Data></KeyInfo></KeyDescriptor><SingleSignOnService Binding="urn:oasis:names:tc:SAML:2.0:bindings:HTTP-Redirect" Location="${o.loc ?? "https://idp.test/sso"}"/></IDPSSODescriptor></EntityDescriptor>`;
  it("sends a request that names this app, its address and an ID, and keeps the provider's own parameters", async () => {
    const u = new URL(await requestUrl(P, ME, ACS, REQ, "st")), x = inflateRawSync(Buffer.from(u.searchParams.get("SAMLRequest")!, "base64")).toString();
    expect([u.searchParams.get("idpid"), u.searchParams.get("RelayState")]).toEqual(["7", "st"]); for (const s of [`ID="${REQ}"`, ME, ACS]) expect(x).toContain(s);
  });
  it("reads a provider's metadata", () => expect(readMetadata(md())).toMatchObject({ entityId: IDP, ssoUrl: "https://idp.test/sso", certs: [idp.cert.trim()] }));
  it("refuses what it can't use, and says why", () => {
    for (const [x, why] of [[spMetadata(ME, ACS), /isn't an identity provider/], ["<a>", /valid XML/], ["hello", /valid XML/], [`<!DOCTYPE a>${md()}`, /DOCTYPE/], [md({ loc: "http://idp.test/sso" }), /https/], [md({ signed: "y" }), /signed sign-in requests/], [md({ use: "encryption" }), /no signing certificate/], [md({ cert: keys(1024).cert }), /2048/]] as [string, RegExp][]) expect(() => readMetadata(x)).toThrow(why);
  });
});
