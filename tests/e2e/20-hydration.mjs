import { BASE, expect, newUser, open, ownerWithCompany, step, summary, uniq } from "./helpers.mjs";

console.log("Pages start cleanly under load: the browser never disagrees with the server's HTML");
const { browser, page } = await open(); const state = [];
await step("80 page loads across four tabs produce no hydration errors", async () => {
  await ownerWithCompany(page, uniq("hyd"), "Hy Owner", `Hyd ${Date.now()}`); const cookies = await page.context().cookies();
  const loads = await Promise.all([1, 2, 3, 4].map(async () => { const { ctx, page: p } = await newUser(browser); await ctx.addCookies(cookies.map((c) => ({ ...c, secure: false }))).catch(() => {}); p.on("pageerror", (e) => state.push(String(e).slice(0, 160)));
    let n = 0; for (let i = 0; i < 5; i++) for (const u of ["/tasks", "/people", "/studio", "/"]) { await p.goto(BASE + u); await p.waitForTimeout(100); n++; } if (/signin/.test(p.url())) throw new Error("not signed in"); return n; }));
  expect(loads.reduce((a, b) => a + b) === 80 && state.length === 0, `${state.length} errors: ${state[0]}`);
});
await browser.close(); process.exit(summary() ? 1 : 0);
