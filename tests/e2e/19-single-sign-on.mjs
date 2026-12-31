import { BASE, PW, expect, inviteAndJoin, newUser, open, ownerWithCompany, q, signIn, step, summary, uniq } from "./helpers.mjs";
import { startFakeDns } from "./fakes/dns.mjs";
import { startFakeIdp } from "./fakes/idp.mjs";

console.log("Single sign-on: connect a provider, prove a domain, sign in, enforce (OpenID Connect stand-in)");
const dns = await startFakeDns(), idp = await startFakeIdp({ redirectUri: BASE + "/api/auth/sso/callback" });
const { browser, page: owner, errors } = await open(); const n = Date.now(), CO = `Sso Co ${n}`, D = `corp${n}.example`, ownerEmail = `boss@${D}`;
const go = async (email) => { const { page } = await newUser(browser); await page.goto(BASE + "/signin"); await page.getByRole("link", { name: "Use single sign-on" }).click(); await page.getByLabel("Work email").fill(email); await page.getByRole("button", { name: "Continue" }).click(); return page; };
const approve = async (email) => { const p = await go(email); await p.getByRole("link", { name: "Approve" }).click(); return p; };
const policy = async (mode, role) => { await owner.goto(BASE + "/people/sso"); await owner.getByLabel("Single sign-on is").selectOption(mode); if (role !== undefined) await owner.getByLabel("When someone new signs in").selectOption(role ? { label: role } : ""); await owner.getByRole("button", { name: "Save policy" }).click(); };
const member = async (email) => (await q("select r.name from memberships m join identity.users u on u.id = m.user_id join companies c on c.id = m.company_id join membership_roles mr on mr.membership_id = m.id join roles r on r.id = mr.role_id where c.name = $1 and u.email = $2", [CO, email]))[0]?.name;
let emp;

await step("the owner connects a provider; a wrong address is refused", async () => {
  await ownerWithCompany(owner, ownerEmail, "Olga Boss", CO); ({ page: emp } = await inviteAndJoin(owner, browser, `emma@${D}`, "Emma Employee", "Employee"));
  await owner.goto(BASE + "/people/sso"); await owner.getByLabel("Issuer address").fill(idp.issuer + "/nope"); await owner.getByLabel("Client ID").fill("nm-app"); await owner.getByLabel("Client secret").fill("idp-secret"); await owner.getByRole("button", { name: "Connect", exact: true }).click(); await owner.getByText(/couldn't read that provider/).waitFor();
  await owner.getByLabel("Issuer address").fill(idp.issuer); await owner.getByLabel("Client secret").fill("idp-secret"); await owner.getByRole("button", { name: "Connect", exact: true }).click(); await owner.getByText("Connection saved.").waitFor();
  expect(!(await owner.content()).includes("idp-secret"), "the client secret is shown on the page");
}, owner);
await step("it can't be turned on, or used, until the company proves it controls the domain", async () => {
  await policy("optional"); await owner.getByText(/Verify at least one domain/).waitFor();
  await owner.locator("input[name=domain]").fill(D); await owner.getByRole("button", { name: "Add domain" }).click(); await owner.getByText("Domain added.").waitFor();
  await owner.getByRole("button", { name: "Check record" }).click(); await owner.getByText(/didn't find the record/).waitFor();
  const p = await go(`emma@${D}`); await p.getByText(/hasn't set up single sign-on/).waitFor();
  dns.txt.set(D, ["v=spf1 -all", (await q("select token from identity.sso_domains where domain = $1", [D]))[0].token]);
  await owner.getByRole("button", { name: "Check record" }).click(); await owner.getByText("Domain verified.").waitFor(); await policy("optional"); await owner.getByText("Sign-in policy saved.").waitFor();
}, owner);
await step("an existing member signs in through the provider", async () => {
  const p = await approve(`emma@${D}`); await p.getByRole("navigation", { name: "Main" }).waitFor(); await p.getByText(CO).first().waitFor(); expect(idp.ctl.last.scope.includes("openid") && idp.ctl.last.code_challenge, "no PKCE");
});
await step("a stranger is refused, or added with the chosen role, never with full access", async () => {
  const p = await approve(`newbie@${D}`); await p.getByText(/not a member of this company yet/).waitFor(); expect(!(await member(`newbie@${D}`)), "added without permission");
  await owner.goto(BASE + "/people/sso"); expect(!(await owner.getByLabel("When someone new signs in").innerText()).includes("Company owner"), "full access can be granted automatically");
  await policy("optional", "Add them as Employee"); await owner.getByText("Sign-in policy saved.").waitFor();
  const p2 = await approve(`newbie@${D}`); await p2.getByRole("navigation", { name: "Main" }).waitFor(); expect(await member(`newbie@${D}`) === "Employee", "wrong role");
}, owner);
await step("the provider can't vouch for addresses outside the proven domain, or unverified ones", async () => {
  idp.people[`evil@${D}`] = { email: ownerEmail.replace(D, "elsewhere.example") }; await (await approve(`evil@${D}`)).getByText(/can't sign in this way/).waitFor();
  idp.people[`unv@${D}`] = { email_verified: false }; await (await approve(`unv@${D}`)).getByText(/didn't confirm an email/).waitFor();
});
await step("forged, stale and mismatched tokens are refused", async () => {
  for (const t of ["key", "nonce", "expired"]) { idp.ctl.tamper = t; await (await approve(`emma@${D}`)).getByText(/couldn't confirm that sign-in/).waitFor(); } idp.ctl.tamper = null;
});
await step("a callback can't be replayed or finished in another browser", async () => {
  const p = await go(`emma@${D}`), href = await p.getByRole("link", { name: "Approve" }).getAttribute("href");
  const { page: thief } = await newUser(browser); await thief.goto(href); await thief.getByText(/didn't start in this browser/).waitFor();
  await p.goto(href); await p.getByRole("navigation", { name: "Main" }).waitFor(); await p.goto(href); await p.getByText(/didn't start in this browser/).waitFor();
});
await step("refusing at the provider signs nobody in", async () => { const p = await go(`emma@${D}`); await p.getByRole("link", { name: "Refuse" }).click(); await p.getByText(/didn't sign you in/).waitFor(); });
await step("when required, passwords stop working for staff but still work for an owner", async () => {
  await policy("required"); await owner.getByText("Sign-in policy saved.").waitFor();
  const { page: a } = await newUser(browser); await signIn(a, `emma@${D}`); await a.getByText(/requires single sign-on/).waitFor();
  const { page: b } = await newUser(browser); await signIn(b, ownerEmail); await b.getByRole("navigation", { name: "Main" }).waitFor();
}, owner);
await step("someone suspended here can't come back through the provider", async () => {
  await q("update memberships set status = 'suspended' where user_id = (select id from identity.users where email = $1)", [`newbie@${D}`]); await (await approve(`newbie@${D}`)).getByText(/access to this company is suspended/).waitFor();
});
await step("two-factor is still asked for after single sign-on", async () => {
  await q("update identity.users set totp_enabled = true, totp_secret = 'JBSWY3DPEHPK3PXP' where email = $1", [`emma@${D}`]); const p = await approve(`emma@${D}`); await p.waitForURL(/\/2fa/);
});
await step("another company can't claim the same domain, and staff can't open the settings", async () => {
  await emp.goto(BASE + "/people/sso"); expect(await emp.getByLabel("Issuer address").count() === 0, "an employee can open SSO settings");
  const { page: o2 } = await newUser(browser); await ownerWithCompany(o2, uniq("rival"), "Rita Rival", `Rival ${n}`); await o2.goto(BASE + "/people/sso"); await o2.getByLabel("Issuer address").fill(idp.issuer); await o2.getByLabel("Client ID").fill("nm-app"); await o2.getByLabel("Client secret").fill("x"); await o2.getByRole("button", { name: "Connect", exact: true }).click(); await o2.getByText("Connection saved.").waitFor();
  await o2.locator("input[name=domain]").fill(D); await o2.getByRole("button", { name: "Add domain" }).click(); await o2.getByText("Domain added.").waitFor(); const [{ token }] = await q("select token from identity.sso_domains where domain = $1 and verified_at is null", [D]); dns.txt.get(D).push(token);
  await o2.getByRole("button", { name: "Check record" }).click(); await o2.getByText(/already verified that domain/).waitFor();
});
await step("no browser errors", async () => expect(errors.length === 0, errors.join(" | ")));
dns.close(); idp.close(); await browser.close(); process.exit(summary() ? 1 : 0);
