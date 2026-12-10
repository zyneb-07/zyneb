/**
 * Dashboard accessibility — Playwright end-to-end verification.
 *
 * This test authenticates. It signs up, completes onboarding and screens
 * `/dashboard` itself; the site root is the public marketing page and proves
 * nothing about the authenticated app. (The previous version navigated to
 * `http://localhost:3000` with no session, so every dashboard assertion ran
 * against the wrong page.)
 *
 * Coverage:
 *  - KPI values are real DOM text at 320 / 375 / 768 / 1024 / 1440 px (not
 *    canvas-only), with no horizontal overflow at any width
 *  - keyboard traversal produces a visible focus ring
 *  - `prefers-reduced-motion: reduce` suppresses the WebGL skyline, and an
 *    explicit `?scene-tier=studio` cannot override that preference
 *  - axe-core (WCAG A/AA) reports no critical or serious violations
 *
 * The skyline has no positive assertion here on purpose: `KpiSlabRow` only
 * mounts the canvas when at least one KPI is greater than zero, and a freshly
 * created workspace has none. Asserting "the scene renders" would fail for a
 * reason unrelated to accessibility.
 *
 * Run with: npx playwright test __tests__/e2e/dashboard-accessibility.test.ts
 */

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const VIEWPORTS = [320, 375, 768, 1024, 1440] as const;

/** Sign up, finish onboarding, and land on the dashboard. */
async function signUpAndOpenDashboard(page: Page): Promise<void> {
  const email = `dash-a11y-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.dev`;

  await page.goto("/signup");
  // React hydration replaces the uncontrolled SSR inputs and resets anything
  // typed before it finishes. Wait, then re-fill until the value sticks.
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(600);
  const fullName = page.getByLabel("Full name");
  await expect(fullName).toBeVisible();
  await fullName.fill("Dashboard Auditor");
  await expect(fullName).toHaveValue("Dashboard Auditor");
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

  // Landing on the upload step proves onboarding completed; the file itself is
  // not needed for an accessibility scan of the dashboard.
  await page.getByRole("heading", { name: "Upload your dataset" }).waitFor({ timeout: 30_000 });

  await page.goto("/dashboard");
  await page.locator("main").waitFor({ timeout: 25_000 });
}

/** True when the currently focused element shows a ring (outline or focus-visible shadow). */
async function hasVisibleFocusRing(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return false;
    const style = window.getComputedStyle(el);
    const hasShadow = style.boxShadow !== "none" && style.boxShadow.trim() !== "";
    const hasOutline = style.outlineStyle !== "none" && style.outlineWidth !== "0px";
    return hasShadow || hasOutline;
  });
}

test.describe("Dashboard accessibility", () => {
  // Five viewports × axe + a full onboarding flow need more than the config's
  // 180 s default.
  test.setTimeout(360_000);

  test("authenticated dashboard is keyboard-accessible and axe-clean at every viewport", async ({ page }) => {
    await signUpAndOpenDashboard(page);

    for (const width of VIEWPORTS) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/dashboard");
      await page.locator("main").waitFor({ timeout: 25_000 });

      // 1. The KPI figures are DOM text, so they survive a device with no WebGL.
      const exceptions = page.getByRole("link", { name: /open exceptions/i });
      await expect(exceptions).toBeVisible();
      await expect(page.getByRole("link", { name: /^clients/i })).toBeVisible();
      await expect(exceptions).toContainText(/\d/);

      // 1b. No horizontal scrollbar: a wide KPI grid or header action must
      //     wrap, not push the page sideways on a phone.
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(1);

      // 2. Keyboard traversal must land on a control with a visible ring.
      let ringSeen = false;
      for (let i = 0; i < 10 && !ringSeen; i++) {
        await page.keyboard.press("Tab");
        ringSeen = await hasVisibleFocusRing(page);
      }
      expect(ringSeen, `no visible focus ring after tabbing at ${width}px`).toBe(true);

      // 3. Automated WCAG A/AA scan. Critical/serious violations break assistive
      //    technology and fail the run; lesser findings are reported for triage.
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      if (results.violations.length > 0) {
        console.log(`[axe] dashboard at ${width}px — ${results.violations.length} violation(s)`);
        for (const violation of results.violations) {
          console.log(`  - [${violation.impact}] ${violation.id}: ${violation.help}`);
        }
      }
      const blocking = results.violations.filter(
        (violation) => violation.impact === "critical" || violation.impact === "serious",
      );
      const colorContrast = results.violations.filter(
        (violation) => violation.id === "color-contrast",
      );
      expect(blocking, `critical/serious axe violations at ${width}px`).toEqual([]);
      expect(colorContrast, `color-contrast violations at ${width}px`).toEqual([]);
    }

    // 4. Theme switching lives in Settings → Appearance (there is no dashboard
    //    theme button). Both themes must apply at the document level and leave
    //    the dashboard intact.
    await page.goto("/settings?tab=appearance");
    await page.getByRole("button", { name: /light mode/i }).click();
    await expect(page.locator("html")).toHaveClass(/light/);
    await page.getByRole("button", { name: /dark mode/i }).click();
    await expect(page.locator("html")).not.toHaveClass(/light/);
    await page.goto("/dashboard");
    await page.locator("main").waitFor({ timeout: 25_000 });
    await expect(page.getByRole("link", { name: /open exceptions/i })).toBeVisible();

    // 5. Reduced motion outranks every explicit tier override.
    await page.setViewportSize({ width: 1440, height: 800 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/dashboard?scene-tier=studio");
    await page.locator("main").waitFor({ timeout: 25_000 });

    await expect(page.locator('[data-testid="scene-root"]')).toHaveCount(0);
    // The numbers are still there — reduced motion removes decoration, not data.
    await expect(page.getByRole("link", { name: /open exceptions/i })).toContainText(/\d/);
  });
});
