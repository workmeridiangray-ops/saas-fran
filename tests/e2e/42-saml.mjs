import { BASE, expect, inviteAndJoin, newUser, open, ownerWithCompany, q, signIn, step, summary } from "./helpers.mjs";
import { startFakeDns } from "./fakes/dns.mjs";
import { startFakeSaml } from "./fakes/saml.mjs";

console.log("Single sign-on with SAML 2.0: connect from metadata, sign in, and refuse spoiled, borrowed and repeated answers");
const dns = await startFakeDns(), idp = await startFakeSaml({ acs: BASE + "/api/auth/saml/acs", audience: BASE + "/api/auth/saml/metadata" });
const { browser, page: owner, errors } = await open(); const n = Date.now(), CO = `Saml Co ${n}`, D = `saml${n}.example`, boss = `boss@${D}`, emma = `emma@${D}`;
const go = async (who, as = who) => { idp.ctl.who = who; const { page } = await newUser(browser); await page.goto(BASE + "/sso"); await page.getByLabel("Work email").fill(as); await page.getByRole("button", { name: "Continue" }).click(); await page.getByRole("heading", { name: "Corporate sign-in" }).waitFor(); return page; };
const ok = (p) => p.getByRole("button", { name: "Approve" }).click(), home = (p) => p.getByRole("navigation", { name: "Main" }).waitFor(), save = () => owner.getByRole("button", { name: /^(Connect|Save connection)$/ }).click();

await step("the owner connects from the provider's metadata; the wrong file and OpenID details are told apart", async () => {
  await ownerWithCompany(owner, boss, "Olga Boss", CO); await inviteAndJoin(owner, browser, emma, "Emma Employee", "Employee");
  await owner.goto(BASE + "/people/sso"); await owner.getByRole("link", { name: "SAML 2.0" }).click(); await owner.getByText(BASE + "/api/auth/saml/acs").waitFor();
  const ours = await (await owner.request.get(BASE + "/api/auth/saml/metadata")).text(); expect(ours.includes("/api/auth/saml/acs"), "our metadata is wrong"); await owner.getByLabel("Or paste the metadata").fill(ours); await save(); await owner.getByText(/isn't an identity provider's metadata/).waitFor();
  await owner.goto(BASE + "/people/sso?with=saml"); await owner.getByLabel("Metadata address").fill(idp.base + "/metadata"); await save(); await owner.getByText("Connection saved.").waitFor(); await owner.getByText(idp.entity).waitFor(); await owner.getByText(/Valid until/).waitFor();
  await owner.locator("input[name=domain]").fill(D); await owner.getByRole("button", { name: "Add domain" }).click(); await owner.getByText("Domain added.").waitFor();
  dns.txt.set(D, [(await q("select token from identity.sso_domains where domain = $1", [D]))[0].token]); await owner.getByRole("button", { name: "Check record" }).click(); await owner.getByText("Domain verified.").waitFor();
  await owner.getByLabel("Single sign-on is").selectOption("optional"); await owner.getByRole("button", { name: "Save policy" }).click(); await owner.getByText("Sign-in policy saved.").waitFor();
}, owner);
await step("a member signs in, coming back from another site", async () => { const p = await go(emma); await ok(p); await home(p); await p.getByText(CO).first().waitFor(); expect(new URL(p.url()).search === "", "the ticket stays in the address"); });
await step("spoiled answers are refused: wrong key, audience, request, dates, or an edited address", async () => {
  idp.ctl.to = boss;
  for (const s of ["key", "audience", "request", "expired", "edit"]) { idp.ctl.spoil = s; const p = await go(emma); await ok(p); await p.getByText(/couldn't confirm that sign-in/).waitFor(); await p.goto(BASE + "/tasks"); await p.waitForURL(/signin/); } idp.ctl.spoil = null;
});
await step("nobody can start a sign-in and have a colleague finish it for them", async () => {
  const thief = await go(boss), form = await thief.content(), state = /name="RelayState" value="([^"]+)"/.exec(form)[1], answer = /name="SAMLResponse" value="([^"]+)"/.exec(form)[1];
  const { page: victim } = await newUser(browser); await victim.goto(idp.base + "/tile"); await victim.setContent(`<form method="post" action="${BASE}/api/auth/saml/acs"><input name="SAMLResponse" value="${answer}"><input name="RelayState" value="${state}"><button>Approve</button></form>`); await ok(victim); await victim.getByText(/didn't start in this browser/).waitFor();
  await thief.goto(`${BASE}/api/auth/sso/callback?state=${state}&ticket=guess`); await thief.getByText(/took too long or was already used/).waitFor(); await thief.goto(BASE + "/tasks"); await thief.waitForURL(/signin/);
});
await step("an answer works once", async () => {
  const p = await go(emma), form = await p.content(); await ok(p); await home(p); const { page: again } = await newUser(browser); await again.goto(idp.base + "/tile"); await again.setContent(form); await ok(again); await again.getByText(/took too long or was already used/).waitFor();
});
await step("the provider can't vouch for addresses outside the proven domain, and strangers need an invitation", async () => {
  let p = await go("boss@elsewhere.example", emma); await ok(p); await p.getByText(/can't sign in this way/).waitFor(); p = await go(`new@${D}`); await ok(p); await p.getByText(/not a member of this company yet/).waitFor();
});
await step("opening the app from the provider's own page starts a normal sign-in", async () => {
  idp.ctl.who = emma; const { page } = await newUser(browser); await page.goto(idp.base + "/tile"); await ok(page); await page.getByRole("heading", { name: "Corporate sign-in" }).waitFor(); await ok(page); await home(page);
});
await step("required: passwords stop for staff, the owner keeps one, and two-factor is still asked for", async () => {
  await owner.goto(BASE + "/people/sso"); await owner.getByLabel("Single sign-on is").selectOption("required"); await owner.getByRole("button", { name: "Save policy" }).click(); await owner.getByText("Sign-in policy saved.").waitFor();
  const { page: a } = await newUser(browser); await signIn(a, emma); await a.getByText(/requires single sign-on/).waitFor(); const { page: b } = await newUser(browser); await signIn(b, boss); await home(b);
  await q("update identity.users set totp_enabled = true, totp_secret = 'JBSWY3DPEHPK3PXP' where email = $1", [emma]); const p = await go(emma); await ok(p); await p.waitForURL(/\/2fa/);
}, owner);
await step("no browser errors", async () => expect(errors.length === 0, errors.join(" | ")));
dns.close(); idp.close(); await browser.close(); process.exit(summary() ? 1 : 0);
