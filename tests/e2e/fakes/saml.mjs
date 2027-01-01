// A stand-in SAML identity provider: metadata, a sign-in page, and signed answers that can be spoiled on purpose.
// It lives at "localhost" while the app is at 127.0.0.1, so browsers treat the two as different sites, as they are in real life.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { SignedXml } from "xml-crypto";

const pair = () => { const d = mkdtempSync(join(tmpdir(), "idp-")); execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", `${d}/k`, "-out", `${d}/c`, "-days", "60", "-subj", "/CN=Fake IdP"], { stdio: "ignore" }); const r = { key: readFileSync(`${d}/k`, "utf8"), cert: readFileSync(`${d}/c`, "utf8") }; rmSync(d, { recursive: true }); return r; };
export function startFakeSaml({ port = 3203, acs, audience }) {
  const base = `http://localhost:${port}`, entity = `${base}/entity/${Date.now()}`, good = pair(), rogue = pair(), ctl = { who: "", spoil: null, last: null };
  const t = (s) => new Date(Date.now() + s * 1000).toISOString(), id = () => "_" + randomBytes(12).toString("hex");
  const answer = (req) => {
    const sp = ctl.spoil, end = t(sp === "expired" ? -600 : 300), inR = req ? ` InResponseTo="${sp === "request" ? "_other" : req}"` : "", iss = `<saml:Issuer xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion">${entity}</saml:Issuer>`;
    const a = `<saml:Assertion xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" ID="${id()}" Version="2.0" IssueInstant="${t(0)}"><saml:Issuer>${entity}</saml:Issuer><saml:Subject><saml:NameID Format="urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress">${ctl.who}</saml:NameID><saml:SubjectConfirmation Method="urn:oasis:names:tc:SAML:2.0:cm:bearer"><saml:SubjectConfirmationData${inR} Recipient="${acs}" NotOnOrAfter="${end}"/></saml:SubjectConfirmation></saml:Subject><saml:Conditions NotBefore="${t(-900)}" NotOnOrAfter="${end}"><saml:AudienceRestriction><saml:Audience>${sp === "audience" ? "https://another.app" : audience}</saml:Audience></saml:AudienceRestriction></saml:Conditions><saml:AttributeStatement><saml:Attribute Name="displayName"><saml:AttributeValue>Saml Person</saml:AttributeValue></saml:Attribute></saml:AttributeStatement></saml:Assertion>`;
    const doc = `<samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" ID="${id()}" Version="2.0" IssueInstant="${t(0)}"${inR} Destination="${acs}">${iss}<samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status>${a}</samlp:Response>`;
    const s = new SignedXml({ privateKey: sp === "key" ? rogue.key : good.key, signatureAlgorithm: "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256", canonicalizationAlgorithm: "http://www.w3.org/2001/10/xml-exc-c14n#" }), at = "//*[local-name(.)='Assertion']";
    s.addReference({ xpath: at, transforms: ["http://www.w3.org/2000/09/xmldsig#enveloped-signature", "http://www.w3.org/2001/10/xml-exc-c14n#"], digestAlgorithm: "http://www.w3.org/2001/04/xmlenc#sha256" }); s.computeSignature(doc, { location: { reference: `${at}/*[local-name(.)='Issuer']`, action: "after" } });
    return sp === "edit" ? s.getSignedXml().replace(`>${ctl.who}<`, `>${ctl.to}<`) : s.getSignedXml();
  };
  const page = (title, req, relay) => `<title>${title}</title><h1>${title}</h1><p>${ctl.who}</p><form method="post" action="${acs}"><input type="hidden" name="SAMLResponse" value="${Buffer.from(answer(req)).toString("base64")}">${relay ? `<input type="hidden" name="RelayState" value="${relay}">` : ""}<button>Approve</button></form>`;
  const srv = createServer((req, res) => {
    const u = new URL(req.url, base), html = (h) => { res.writeHead(200, { "content-type": "text/html" }); res.end(h); };
    if (u.pathname === "/metadata") { res.writeHead(200, { "content-type": "application/xml" }); return res.end(`<EntityDescriptor xmlns="urn:oasis:names:tc:SAML:2.0:metadata" entityID="${entity}"><IDPSSODescriptor protocolSupportEnumeration="urn:oasis:names:tc:SAML:2.0:protocol"><KeyDescriptor use="signing"><KeyInfo xmlns="http://www.w3.org/2000/09/xmldsig#"><X509Data><X509Certificate>${good.cert.replace(/-----[A-Z ]+-----/g, "")}</X509Certificate></X509Data></KeyInfo></KeyDescriptor><SingleSignOnService Binding="urn:oasis:names:tc:SAML:2.0:bindings:HTTP-Redirect" Location="${base}/sso"/></IDPSSODescriptor></EntityDescriptor>`); }
    if (u.pathname === "/sso") { const x = inflateRawSync(Buffer.from(u.searchParams.get("SAMLRequest") ?? "", "base64")).toString(); ctl.last = x; return html(page("Corporate sign-in", / ID="([^"]+)"/.exec(x)[1], u.searchParams.get("RelayState"))); }
    if (u.pathname === "/tile") return html(page("My apps", null, ""));
    res.writeHead(404); res.end();
  });
  return new Promise((ok) => srv.listen(port, () => ok({ base, entity, ctl, close: () => srv.close() })));
}
