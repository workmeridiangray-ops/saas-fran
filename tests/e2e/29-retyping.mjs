import { BASE, addBranch, expect, open, ownerWithCompany, q, step, summary, uniq, until } from "./helpers.mjs";

console.log("Correcting a form after an error, on a slow device: what you type last is what counts");
const { browser, page: p, errors } = await open(); const co = `Retype Co ${Date.now()}`;
const slow = async (rate) => (await p.context().newCDPSession(p)).send("Emulation.setCPUThrottlingRate", { rate });
await step("a company with one branch", async () => { await ownerWithCompany(p, uniq("retype"), "Rita Owner", co); await addBranch(p, "Main", "MN1"); });
// The page shows the error, then React clears the form, then the typed values are put back. Someone can already be typing in between.
await step("a correction typed the moment the error appears is kept, and so are the other fields", async () => {
  await slow(6);
  for (let i = 0; i < 6; i++) {
    await p.goto(BASE + "/branches/new"); await p.getByLabel("Branch name").fill(`Kiosk ${i}`); await p.locator('input[name="code"]').fill("MN1"); await p.getByRole("button", { name: "Add branch" }).click();
    await p.waitForURL(/err=/); await p.locator('input[name="code"]').fill(`K${i}`, { noWaitAfter: true });
    await p.waitForTimeout(700); const code = await p.locator('input[name="code"]').inputValue(), name = await p.locator('input[name="name"]').inputValue();
    expect(code === `K${i}`, `try ${i}: the code went back to "${code}"`); expect(name === `Kiosk ${i}`, `try ${i}: the name became "${name}"`);
  }
  await p.getByRole("button", { name: "Add branch" }).click(); await p.waitForURL((u) => !u.pathname.endsWith("/new")); await slow(1);
  expect((await q("select b.name from branches b join companies c on c.id = b.company_id where c.name = $1 and b.code = 'K5'", [co]))[0]?.name === "Kiosk 5", "the corrected branch wasn't saved");
}, p);
await step("the form for one row doesn't fill in the others", async () => {
  await p.goto(BASE + "/industry/printers"); for (const n of ["Left", "Right"]) { await p.getByLabel("Name").fill(n); await p.getByRole("button", { name: "Add printer" }).click(); await p.getByText("Printer added.").waitFor(); await p.goto(BASE + "/industry/printers"); }
  const box = (n) => p.getByLabel(`Message about ${n}`); await box("Left").evaluate((e) => { e.maxLength = 9999; }); await box("Left").fill("x".repeat(301)); await p.getByRole("button", { name: "Save Left" }).click(); await p.waitForURL(/err=|ok=/);
  if (/err=/.test(p.url())) await until(async () => (await box("Left").inputValue()).length === 301, "the failed row lost its text"); expect(await box("Right").inputValue() === "", "another row was filled in");
}, p);
await step("no browser errors", async () => expect(errors.length === 0, errors.join(" | ")));
await browser.close(); process.exit(summary() ? 1 : 0);
