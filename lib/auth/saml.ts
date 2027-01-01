import { X509Certificate } from "node:crypto";
import { SAML, ValidateInResponseTo } from "@node-saml/node-saml";
import { DOMParser } from "@xmldom/xmldom";

/** A problem whose message is safe to show to the person signing in or setting this up. */
export class SamlError extends Error {}
export interface SamlProvider { entityId: string; ssoUrl: string; certs: string[] }
export interface SamlClaims { sub: string; email: string; name?: string }
type El = { getAttribute(n: string): string | null; getElementsByTagNameNS(ns: string, l: string): ArrayLike<El>; textContent: string | null; localName: string | null; namespaceURI: string | null };
const MD = "urn:oasis:names:tc:SAML:2.0:metadata", DS = "http://www.w3.org/2000/09/xmldsig#", ASSERTION = "urn:oasis:names:tc:SAML:2.0:assertion", PROTOCOL = "urn:oasis:names:tc:SAML:2.0:protocol", REDIRECT = "urn:oasis:names:tc:SAML:2.0:bindings:HTTP-Redirect", BEARER = "urn:oasis:names:tc:SAML:2.0:cm:bearer";
const all = (e: El, ns: string, name: string) => Array.from(e.getElementsByTagNameNS(ns, name));

/** SAML never needs a DOCTYPE, and entities declared in one are a way to attack the parser. */
function parse(xml: string): El {
  if (/<!(DOCTYPE|ENTITY)/i.test(xml)) throw new SamlError("That XML contains a DOCTYPE, which isn't allowed.");
  const stop = () => { throw new SamlError("That isn't valid XML."); };
  const root = new DOMParser({ errorHandler: { warning: stop, error: stop, fatalError: stop } }).parseFromString(xml.trim().replace(/^\uFEFF/, ""), "text/xml")?.documentElement;
  if (!root) throw new SamlError("That isn't valid XML.");
  return root as unknown as El;
}

export function readCert(text: string): { pem: string; validTo: Date } {
  const b64 = text.replace(/-----(BEGIN|END) CERTIFICATE-----/g, "").replace(/\s+/g, ""); let c: X509Certificate;
  try { c = new X509Certificate(Buffer.from(b64, "base64")); } catch { throw new SamlError("The signing certificate can't be read."); }
  if (c.publicKey.asymmetricKeyType !== "rsa" || (c.publicKey.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) throw new SamlError("The signing certificate must use an RSA key of at least 2048 bits.");
  return { pem: c.toString().trim(), validTo: new Date(c.validTo) };
}

/** What we need from the file an identity provider offers as its "federation metadata". */
export function readMetadata(xml: string, allowHttp = false): SamlProvider {
  if (xml.length > 1_000_000) throw new SamlError("That metadata is too large.");
  const root = parse(xml), idps = all(root, MD, "IDPSSODescriptor");
  if (idps.length === 0) throw new SamlError("That isn't an identity provider's metadata. Copy the metadata your provider gives you, not the one from this page.");
  if (idps.length > 1) throw new SamlError("That metadata describes several providers. Use the one for this application only.");
  const entity = root.localName === "EntityDescriptor" ? root : all(root, MD, "EntityDescriptor").find((e) => all(e, MD, "IDPSSODescriptor").length)!, idp = idps[0]!;
  const entityId = entity.getAttribute("entityID")?.trim(); if (!entityId || entityId.length > 1024) throw new SamlError("The metadata has no entity ID.");
  if (idp.getAttribute("WantAuthnRequestsSigned") === "true") throw new SamlError("Your provider wants signed sign-in requests, which this app doesn't send. Turn that off in your provider, then use its new metadata.");
  const ssoUrl = all(idp, MD, "SingleSignOnService").find((s) => s.getAttribute("Binding") === REDIRECT)?.getAttribute("Location") ?? "";
  let u: URL; try { u = new URL(ssoUrl); } catch { throw new SamlError("The metadata has no sign-in address for the HTTP-Redirect binding. Turn it on in your provider."); }
  if (u.username || u.password || (u.protocol !== "https:" && !(allowHttp && u.protocol === "http:"))) throw new SamlError("Your provider's sign-in address must start with https://.");
  const certs = [...new Set(all(idp, MD, "KeyDescriptor").filter((k) => k.getAttribute("use") !== "encryption").flatMap((k) => all(k, DS, "X509Certificate").map((c) => readCert(c.textContent ?? "").pem)))];
  if (certs.length === 0) throw new SamlError("The metadata has no signing certificate."); if (certs.length > 5) throw new SamlError("The metadata has too many signing certificates.");
  return { entityId, ssoUrl, certs };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
export const spMetadata = (entityId: string, acs: string) => `<?xml version="1.0" encoding="UTF-8"?>
<md:EntityDescriptor xmlns:md="${MD}" entityID="${esc(entityId)}"><md:SPSSODescriptor AuthnRequestsSigned="false" WantAssertionsSigned="true" protocolSupportEnumeration="${PROTOCOL}"><md:NameIDFormat>urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress</md:NameIDFormat><md:AssertionConsumerService index="0" isDefault="true" Binding="urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST" Location="${esc(acs)}"/></md:SPSSODescriptor></md:EntityDescriptor>
`;

const client = (p: SamlProvider, entityId: string, acs: string, requestId: string) => {
  const known = new Map([[requestId, new Date().toISOString()]]), take = async (k: string | null) => { const v = known.get(k ?? "") ?? null; known.delete(k ?? ""); return v; };
  return new SAML({
    issuer: entityId, audience: entityId, callbackUrl: acs, entryPoint: p.ssoUrl, idpCert: p.certs, idpIssuer: p.entityId, generateUniqueId: () => requestId,
    identifierFormat: null, disableRequestedAuthnContext: true, signatureAlgorithm: "sha256", digestAlgorithm: "sha256",
    // Either the whole response or the assertion must be signed: the library refuses an answer where neither is, and only reads what was.
    wantAuthnResponseSigned: false, wantAssertionsSigned: false, acceptedClockSkewMs: 60_000, maxAssertionAgeMs: 600_000,
    // The answer must name the one request we're waiting on. The caller uses each request once, so a second copy finds nothing to answer.
    validateInResponseTo: ValidateInResponseTo.always, requestIdExpirationPeriodMs: 900_000, rejectReplayedAssertions: false,
    cacheProvider: { saveAsync: async (k, v) => { known.set(k, v); return { value: v, createdAt: Date.now() }; }, getAsync: async (k) => known.get(k) ?? null, removeAsync: take, consumeAsync: take },
  });
};
export const requestUrl = (p: SamlProvider, entityId: string, acs: string, requestId: string, state: string) => client(p, entityId, acs, requestId).getAuthorizeUrlAsync(state, {});

const decode = (b64: string) => Buffer.from(b64, "base64").toString("utf8");
/** Who an answer says it's from, and whether we asked for it. Nothing here is verified: only for choosing where to start a proper sign-in. */
export function peek(response: string): { issuer: string | null; answersARequest: boolean } {
  const r = parse(decode(response)); return { issuer: all(r, ASSERTION, "Issuer")[0]?.textContent?.trim() || null, answersARequest: !!r.getAttribute("InResponseTo") };
}

const STRONG = new Set(["sha256", "sha384", "sha512"].flatMap((h) => [`http://www.w3.org/2001/04/xmldsig-more#rsa-${h}`, h === "sha384" ? "http://www.w3.org/2001/04/xmldsig-more#sha384" : `http://www.w3.org/2001/04/xmlenc#${h}`]));
const isEmail = (s: string) => s.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s);
const EMAIL = ["email", "mail", "emailaddress", "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress", "urn:oid:0.9.2342.19200300.100.1.3"];
const NAME = ["displayname", "http://schemas.microsoft.com/identity/claims/displayname", "urn:oid:2.16.840.1.113730.3.1.241", "name", "cn", "urn:oid:2.5.4.3"];
const GIVEN = ["firstname", "givenname", "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/givenname", "urn:oid:2.5.4.42"], FAMILY = ["lastname", "surname", "sn", "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/surname", "urn:oid:2.5.4.4"];

/** Checks an answer completely: signature, issuer, audience, dates, the address it was meant for and the request it answers. */
export async function readResponse(response: string, p: SamlProvider, entityId: string, acs: string, requestId: string): Promise<SamlClaims> {
  const doc = parse(decode(response));
  if (Array.from(doc.getElementsByTagNameNS("*", "EncryptedAssertion")).length) throw new SamlError("Your identity provider encrypts its answers, which isn't supported. Ask your administrator to turn off assertion encryption.");
  // The library still accepts SHA-1, which can be forged.
  for (const e of ["SignatureMethod", "DigestMethod"].flatMap((n) => Array.from(doc.getElementsByTagNameNS("*", n)))) if (!STRONG.has(e.getAttribute("Algorithm") ?? "")) throw new SamlError("Your identity provider signs with an outdated method. Ask your administrator to switch signing to SHA-256.");
  const { profile } = await client(p, entityId, acs, requestId).validatePostResponseAsync({ SAMLResponse: response });
  if (!profile) throw new Error("no assertion");
  const signed = parse(profile.getAssertionXml!()), nameId = all(signed, ASSERTION, "Subject").flatMap((s) => all(s, ASSERTION, "NameID"))[0];
  const meant = all(signed, ASSERTION, "SubjectConfirmation").some((c) => c.getAttribute("Method") === BEARER && all(c, ASSERTION, "SubjectConfirmationData").some((d) => d.getAttribute("Recipient") === acs && !!d.getAttribute("NotOnOrAfter") && [null, "", requestId].includes(d.getAttribute("InResponseTo"))));
  if (!meant) throw new Error("the assertion was not addressed to this app");
  const attrs = new Map<string, string>();
  for (const a of all(signed, ASSERTION, "Attribute")) { const v = all(a, ASSERTION, "AttributeValue").map((x) => (x.textContent ?? "").trim()).find(Boolean); for (const k of [a.getAttribute("Name"), a.getAttribute("FriendlyName")]) if (k && v && !attrs.has(k.toLowerCase())) attrs.set(k.toLowerCase(), v); }
  const pick = (names: string[]) => names.map((n) => attrs.get(n)).find(Boolean), id = (nameId?.textContent ?? "").trim(), format = nameId?.getAttribute("Format") ?? "";
  // The name ID is what the administrator mapped, so an address there wins over an attribute people may be able to edit themselves.
  const email = [format.endsWith(":emailAddress") ? id : "", pick(EMAIL) ?? "", format.endsWith(":transient") ? "" : id].map((e) => e.toLowerCase()).find(isEmail);
  if (!email) throw new SamlError("Your identity provider didn't send an email address for you. Ask your administrator to send it as the name ID or as an attribute called email.");
  const sub = !id || format.endsWith(":transient") || isEmail(id) ? email : id;
  const name = pick(NAME) ?? [pick(GIVEN), pick(FAMILY)].filter(Boolean).join(" ");
  return { sub: sub.slice(0, 500), email, ...(name && { name: name.slice(0, 120) }) };
}
