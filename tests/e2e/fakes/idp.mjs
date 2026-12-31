// A stand-in OpenID Connect provider (discovery, sign-in page, token endpoint, keys) that enforces PKCE, client auth and exact redirect.
import { createHash, createSign, generateKeyPairSync, randomBytes } from "node:crypto";
import { createServer } from "node:http";

export function startFakeIdp({ port = 3202, clientId = "nm-app", clientSecret = "idp-secret", redirectUri }) {
  const issuer = `http://127.0.0.1:${port}`, { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 }), rogue = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const codes = new Map(), people = {}, ctl = { tamper: null, last: null }; const enc = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const token = (claims, key) => { const d = `${enc({ alg: "RS256", kid: "k1" })}.${enc(claims)}`; return `${d}.${createSign("SHA256").update(d).sign(key).toString("base64url")}`; };
  const srv = createServer(async (req, res) => {
    const u = new URL(req.url, issuer); let raw = ""; for await (const c of req) raw += c; const json = (o, s = 200) => { res.writeHead(s, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
    if (u.pathname === "/.well-known/openid-configuration") return json({ issuer, authorization_endpoint: issuer + "/authorize", token_endpoint: issuer + "/token", jwks_uri: issuer + "/keys", token_endpoint_auth_methods_supported: ["client_secret_basic"] });
    if (u.pathname === "/keys") return json({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: "k1", use: "sig", alg: "RS256" }] });
    if (u.pathname === "/authorize") {
      const p = Object.fromEntries(u.searchParams); ctl.last = p;
      if (p.client_id !== clientId || p.redirect_uri !== redirectUri || p.code_challenge_method !== "S256") return json({ error: "invalid_request" }, 400);
      const code = randomBytes(16).toString("hex"); codes.set(code, p); const e = p.login_hint;
      res.writeHead(200, { "content-type": "text/html" }); return res.end(`<h1>Corporate sign-in</h1><p>${e}</p><a href="${redirectUri}?code=${code}&state=${encodeURIComponent(p.state)}">Approve</a> <a href="${redirectUri}?error=access_denied&state=${encodeURIComponent(p.state)}">Refuse</a>`);
    }
    if (u.pathname === "/token") {
      const f = new URLSearchParams(raw), p = codes.get(f.get("code")); codes.delete(f.get("code"));
      const auth = Buffer.from((req.headers.authorization ?? "").replace("Basic ", ""), "base64").toString();
      if (auth !== `${clientId}:${clientSecret}`) return json({ error: "invalid_client" }, 401);
      if (!p || f.get("redirect_uri") !== p.redirect_uri || createHash("sha256").update(f.get("code_verifier") ?? "").digest("base64url") !== p.code_challenge) return json({ error: "invalid_grant" }, 400);
      const now = Math.floor(Date.now() / 1000), who = people[p.login_hint] ?? {}; let c = { iss: issuer, sub: "sub-" + p.login_hint, aud: clientId, iat: now, exp: now + 300, nonce: p.nonce, email: p.login_hint, email_verified: true, name: "Sso Person", ...who };
      if (ctl.tamper === "nonce") c.nonce = "other"; if (ctl.tamper === "expired") c.exp = now - 3600;
      return json({ access_token: "x", token_type: "Bearer", id_token: token(c, ctl.tamper === "key" ? rogue.privateKey : privateKey) });
    }
    res.writeHead(404); res.end();
  });
  return new Promise((ok) => srv.listen(port, "127.0.0.1", () => ok({ issuer, people, ctl, close: () => srv.close() })));
}
