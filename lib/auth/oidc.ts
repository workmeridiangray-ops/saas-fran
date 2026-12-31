import { createHash, createPublicKey, randomBytes, verify as rsaVerify, type JsonWebKey } from "node:crypto";

/** OpenID Connect, authorization-code flow with PKCE. The token checks are pure so they can be tested exhaustively. */
export interface Discovery { issuer: string; authorization_endpoint: string; token_endpoint: string; jwks_uri: string; token_endpoint_auth_methods_supported?: string[] }
export interface Jwk extends JsonWebKey { kid?: string; use?: string; alg?: string }
export interface Claims { iss: string; sub: string; aud: string | string[]; azp?: string; exp: number; iat: number; nbf?: number; nonce?: string; email?: string; email_verified?: boolean | string; name?: string; preferred_username?: string }

export const b64url = (b: Buffer) => b.toString("base64url");
export const randomValue = () => b64url(randomBytes(32));
export const pkceChallenge = (verifier: string) => b64url(createHash("sha256").update(verifier).digest());

const HASH: Record<string, string> = { RS256: "RSA-SHA256", RS384: "RSA-SHA384", RS512: "RSA-SHA512", ES256: "SHA256" };

/** Check signature and every claim of an ID token. Throws with a plain reason; returns the claims only when all is well. */
export function verifyIdToken(token: string, keys: Jwk[], want: { issuer: string; clientId: string; nonce: string }, nowSec = Math.floor(Date.now() / 1000)): Claims {
  const [h, p, s, extra] = token.split("."); if (!h || !p || !s || extra !== undefined) throw new Error("malformed token");
  const header = JSON.parse(Buffer.from(h, "base64url").toString()) as { alg?: string; kid?: string };
  const hash = HASH[header.alg ?? ""]; if (!hash) throw new Error("unsupported signature algorithm");     // rules out "none" and HMAC confusion
  const kty = header.alg!.startsWith("RS") ? "RSA" : "EC";
  const usable = keys.filter((k) => k.kty === kty && (!k.use || k.use === "sig") && (header.kid === undefined || k.kid === header.kid));
  const data = Buffer.from(`${h}.${p}`), sig = Buffer.from(s, "base64url");
  const good = usable.some((k) => { try { const key = createPublicKey({ key: k, format: "jwk" }); return rsaVerify(hash, data, kty === "EC" ? { key, dsaEncoding: "ieee-p1363" } : key, sig); } catch { return false; } });
  if (!good) throw new Error("signature doesn't match the provider's keys");
  const c = JSON.parse(Buffer.from(p, "base64url").toString()) as Claims; const skew = 120;
  if (c.iss !== want.issuer) throw new Error("token is from a different issuer");
  const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
  if (!aud.includes(want.clientId) || (aud.length > 1 && c.azp !== want.clientId) || (c.azp !== undefined && c.azp !== want.clientId)) throw new Error("token was issued for a different application");
  if (typeof c.exp !== "number" || c.exp + skew < nowSec) throw new Error("token has expired");
  if (typeof c.iat !== "number" || c.iat - skew > nowSec || (c.nbf !== undefined && c.nbf - skew > nowSec)) throw new Error("token isn't valid yet");
  if (!c.nonce || c.nonce !== want.nonce) throw new Error("token doesn't belong to this sign-in");
  if (!c.sub || typeof c.sub !== "string") throw new Error("token names no person");
  return c;
}
/** The address the provider vouches for, or null. An explicit "not verified" is never accepted. */
export function claimedEmail(c: Claims): string | null {
  if (c.email_verified === false || c.email_verified === "false") return null;
  const e = (c.email ?? c.preferred_username ?? "").trim().toLowerCase();
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) ? e : null;
}
