import { readFileSync } from "node:fs";
import { BASE, expect, newUser, open, q, signIn, signUpAndIn, step, uniq, summary } from "./helpers.mjs";

console.log("Language: the whole app in Spanish");
const { browser, page, errors } = await open();
await step("sign-in is in English by default and offers Spanish", async () => {
  await page.goto(BASE + "/signin"); await page.getByRole("button", { name: "Sign in" }).waitFor(); expect(await page.locator("html").getAttribute("lang") === "en", "lang is not en");
});
await step("choosing Español translates the sign-in page and sets the page language", async () => {
  await page.getByRole("button", { name: "Español" }).click(); await page.getByRole("button", { name: "Iniciar sesión" }).waitFor(); await page.getByLabel("Contraseña").waitFor();
  expect(await page.locator("html").getAttribute("lang") === "es", "lang is not es");
});
await step("the choice survives a reload", async () => { await page.reload(); await page.getByRole("button", { name: "Iniciar sesión" }).waitFor(); });
await step("after sign-in the menu and command centre are in Spanish", async () => {
  await page.getByRole("button", { name: "English" }).click(); await page.getByRole("button", { name: "Sign in" }).waitFor();   // the helper signs up using English labels
  await signUpAndIn(page, uniq("langowner"), "Lia Owner"); await page.waitForURL(/onboarding/); await page.context().addCookies([{ name: "nm_lang", value: "es", url: BASE }]); await page.reload();
  await page.getByLabel("Nombre de la empresa").fill(`Lang Co ${Date.now()}`); await page.getByRole("button", { name: "Crear espacio de trabajo" }).click(); await page.waitForURL((u) => u.pathname === "/");
  await page.getByRole("button", { name: "Español" }).first().click(); await page.waitForLoadState("networkidle");
  await page.goto(BASE + "/"); await page.getByRole("heading", { name: "Centro de mando" }).waitFor();
  const nav = page.getByRole("navigation", { name: "Principal" }); await nav.getByRole("link", { name: "Sucursales" }).waitFor(); await nav.getByRole("link", { name: "Aprobaciones" }).waitFor(); await nav.getByText("Operaciones").waitFor();
});
await step("every page reads in Spanish, with no English left over", async () => {
  const words = {}; for (const f of ["i18n-es", "i18n-es-messages", "i18n-es-client"]) for (const m of readFileSync(new URL(`../../lib/${f}.ts`, import.meta.url), "utf8").matchAll(/("(?:[^"\\]|\\.)*"): ("(?:[^"\\]|\\.)*")/g)) words[JSON.parse(m[1])] = JSON.parse(m[2]);
  const spanish = new Set(Object.values(words)), bad = [], seen = new Set(), queue = ["/", "/offline", "/account", "/workspaces", "/notifications", "/onboarding", "/tasks/new", "/no-such-page"];
  while (queue.length && seen.size < 110) {
    const u = queue.shift(); if (seen.has(u)) continue; seen.add(u); await page.goto(BASE + u, { waitUntil: "domcontentloaded" }); await page.locator("main").first().waitFor();
    const { texts, links } = await page.evaluate(() => {
      const t = new Set([document.title.split(" · ")[0]]), w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) if (!w.currentNode.parentElement.closest("script,style,code,textarea,[lang=en]:not(html)")) t.add(w.currentNode.data.trim());
      for (const e of document.querySelectorAll("[aria-label],[placeholder],[title]")) for (const a of ["aria-label", "placeholder", "title"]) t.add((e.getAttribute(a) ?? "").trim());
      return { texts: [...t], links: [...document.querySelectorAll("a[href^='/']")].map((a) => a.getAttribute("href").split("#")[0]).filter((h) => !h.startsWith("/api")) };
    });
    for (const s of texts) if (!spanish.has(s) && ((words[s] && words[s] !== s) || /\b(the|and|your|you|with|this|are|is|of|has|have|yet|not)\b/i.test(s))) bad.push(`${u}: ${s.slice(0, 80)}`);
    for (const l of links) if (!/week=|month=|sort=/.test(l)) queue.push(l);
  }
  expect(seen.size > 60, `only ${seen.size} pages were reached`); expect(bad.length === 0, `${bad.length} English texts:\n   ${bad.slice(0, 400).join("\n   ")}`);
});
await step("starter checklists, inspection and rules are written in the owner's language", async () => {
  await page.goto(BASE + "/inspections?tab=templates"); await page.getByText("Inspección general de sucursal").waitFor(); await page.goto(BASE + "/approvals?tab=rules"); await page.getByText("Compras grandes (más de 5.000)").waitFor();
});
await step("results and refusals are in Spanish", async () => {
  await page.goto(BASE + "/branches/new"); await page.getByLabel("Nombre de la sucursal").fill("Centro"); await page.getByLabel("Código").fill("C1"); await page.getByRole("button", { name: "Añadir sucursal" }).click(); await page.getByText("Sucursal añadida.").waitFor();
  await page.goto(BASE + "/branches/new"); await page.getByLabel("Nombre de la sucursal").fill("Otra"); await page.getByLabel("Código").fill("C1"); await page.getByRole("button", { name: "Añadir sucursal" }).click(); await page.getByText("Eso ya existe.").waitFor(); await page.getByText("No se ha guardado nada.").waitFor();
});
await step("dates are written the Spanish way", async () => { await page.goto(BASE + "/billing"); expect(/\d{1,2} (ene|feb|mar|abr|may|jun|jul|ago|sept|oct|nov|dic)\b/.test(await page.locator("main").innerText()), "no Spanish date on the billing page"); });
await step("emails use the language the person chose, whoever sends them", async () => {
  const [me] = await q("select p.email, p.locale from profiles p where p.display_name = 'Lia Owner' order by p.created_at desc limit 1"); expect(me.locale === "es", `saved language is ${me.locale}`);
  const { ctx, page: other } = await newUser(browser); await other.goto(BASE + "/forgot"); await other.getByLabel("Email").fill(me.email); await other.getByRole("button", { name: "Send reset link" }).click(); await other.getByText(/we've sent a reset link/).waitFor(); await ctx.close();
  const [m] = await q("select subject, body from identity.outbox where to_email = $1 order by id desc limit 1", [me.email]); expect(m.subject === "Restablece tu contraseña" && m.body.includes("Elige una contraseña nueva: http"), `${m.subject}: ${m.body.slice(0, 60)}`);
});
await step("a new device starts in the person's language", async () => {
  const [me] = await q("select p.email from profiles p where p.display_name = 'Lia Owner' order by p.created_at desc limit 1"); const { ctx, page: other } = await newUser(browser); await signIn(other, me.email); await other.getByRole("heading", { name: "Centro de mando" }).waitFor(); await ctx.close();
});
await step("switching back restores English everywhere", async () => {
  await page.getByRole("button", { name: "English" }).first().click(); await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Branches" }).waitFor(); expect(await page.locator("html").getAttribute("lang") === "en", "lang not en");
});
await step("a made-up language value is ignored", async () => {
  await page.context().addCookies([{ name: "nm_lang", value: "xx", url: BASE }]); await page.goto(BASE + "/signin"); expect(await page.locator("html").getAttribute("lang") === "en", "bad cookie accepted");
});
await step("no browser errors", async () => expect(errors.length === 0, errors.join(" | ")));
await browser.close(); process.exit(summary() ? 1 : 0);
