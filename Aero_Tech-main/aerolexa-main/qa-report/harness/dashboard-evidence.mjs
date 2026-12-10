#!/usr/bin/env node
/**
 * Dashboard redesign — visual + layout evidence capture.
 *
 * The verification report listed "browser rendering at 320/375/768/1024/1440px"
 * as a gap. This script produces that evidence against the production build:
 * one full-page screenshot per width, plus measured overflow, the desktop
 * tablist / mobile accordion switch at 768px, the KPI text at rest, and the
 * reduced-motion override check. It writes into qa-report/ui/evidence/dashboard-redesign/.
 *
 * Run against a server on http://localhost:3000:
 *   ALLOW_INSECURE_PROD_TRANSPORTS=true npm run start
 *   node qa-report/harness/dashboard-evidence.mjs
 */
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const BASE = process.env.QA_BASE ?? "http://localhost:3000";
const OUT = new URL("../ui/evidence/dashboard-redesign/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const VIEWPORTS = [320, 375, 768, 1024, 1440];

async function signUpAndReachUpload(page) {
  const email = `dash-evidence-${Date.now()}@example.dev`;
  await page.goto(`${BASE}/signup`);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(600);
  await page.getByLabel("Full name").fill("Dashboard Evidence");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill("Testpass123");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/\/onboarding/);
  await page.getByRole("heading", { name: "What do you do?" }).waitFor();
  await page.getByRole("button", { name: "Data Analyst" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("heading", { name: "What are you trying to accomplish?" }).waitFor();
  await page.getByRole("button", { name: "Analyze business data" }).click();
  await page.getByRole("button", { name: "Create workspace" }).click();
  await page.getByRole("heading", { name: "Upload your dataset" }).waitFor({ timeout: 30_000 });
}

const browser = await chromium.launch({ args: ["--disable-dev-shm-usage"] });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await context.addInitScript(() => {
  try {
    localStorage.setItem("pwa-install-dismissed", "1");
  } catch {
    /* about:blank */
  }
});
const page = await context.newPage();

await signUpAndReachUpload(page);

const widths = [];
for (const width of VIEWPORTS) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`${BASE}/dashboard`);
  await page.locator("main").waitFor({ timeout: 25_000 });
  await page.waitForTimeout(1200); // entrance animations at rest

  const file = join(OUT, `dashboard-${width}.png`);
  await page.screenshot({ path: file, fullPage: true });

  const facts = await page.evaluate(() => {
    const style = (sel) => {
      const el = document.querySelector(sel);
      return el ? window.getComputedStyle(el) : null;
    };
    const hint = document.querySelector(".text-muted.text-xs");
    const card = hint?.closest(".card, a");
    return {
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      themeClass: document.documentElement.className,
      tablistDisplay: style('[role="tablist"]')?.display ?? null,
      summaryDisplay: style("details summary")?.display ?? null,
      kpiLinks: [...document.querySelectorAll('main a[href="/books"], main a[href="/ca-sources"]')].map((a) =>
        a.textContent?.replace(/\s+/g, " ").trim(),
      ),
      hintColor: hint ? window.getComputedStyle(hint).color : null,
      hintBackground: card ? window.getComputedStyle(card).backgroundColor : null,
    };
  });

  widths.push({ width, screenshot: file, ...facts });
  console.log(`${width}px  overflow=${facts.overflowX}  theme=${facts.themeClass || "default"}  tablist=${facts.tablistDisplay ?? "absent"}`);
}

// Reduced motion: OS preference must suppress the decorative scene even when
// the URL asks for a specific tier.
await page.setViewportSize({ width: 1440, height: 900 });
await page.emulateMedia({ reducedMotion: "reduce" });
await page.goto(`${BASE}/dashboard?scene-tier=studio`);
await page.locator("main").waitFor({ timeout: 25_000 });
await page.waitForTimeout(600);
const reducedMotion = {
  sceneRoots: await page.locator('[data-testid="scene-root"]').count(),
  screenshot: join(OUT, "dashboard-1440-reduced-motion.png"),
  kpiText: await page.getByRole("link", { name: /open exceptions/i }).textContent(),
};
await page.screenshot({ path: reducedMotion.screenshot, fullPage: true });

const summary = {
  generatedAt: new Date().toISOString(),
  base: BASE,
  widths,
  reducedMotion,
};
writeFileSync(join(OUT, "dashboard-evidence.json"), JSON.stringify(summary, null, 2));
console.log("reduced motion scene roots:", reducedMotion.sceneRoots);
console.log("evidence written to", OUT);

await browser.close();
