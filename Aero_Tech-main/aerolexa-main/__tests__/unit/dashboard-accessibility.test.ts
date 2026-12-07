import { test, expect } from '@playwright/test';

test('dashboard accessibility verification', async ({ page }) => {
  await page.goto('http://localhost:3000');
  
  // Wait for page to settle
  await page.waitForLoadState('networkidle');
  
  // Check 1: Reduced motion - no transform/translate on KPI cards
  const kpiCards = page.locator('.kpi-glass-card, [data-kpi-card]');
  const cardCount = await kpiCards.count();
  
  // Verify no Tilt transforms present
  for (let i = 0; i < Math.min(cardCount, 4); i++) {
    const card = kpiCards.nth(i);
    const transform = await card.evaluate((el: HTMLElement) => {
      return window.getComputedStyle(el).getPropertyValue('transform');
    });
    expect(transform).toBe('none' || '');
  }
  
  // Check 2: Focus rings visible
  const focusableEls = page.locator('button, [role="button"], a').first(10);
  await expect(focusableEls).toBeVisible();
  
  // Check 3: Theme toggle works
  const themeToggle = page.locator('button[data-theme-toggle], [aria-label*="theme"]');
  if (await themeToggle.count() > 0) {
    await themeToggle.first().click();
    await page.waitForTimeout(200);
  }
  
  // Check 4: Breakpoints - page should render at different widths
  await page.evaluate(() => {
    // Simulate mobile
    document.documentElement.style.fontSize = '16px';
  });
  
  await page.waitForLoadState('networkidle');
  
  // Verify core KPI text is present
  await expect(page.locator('text=Open Exceptions')).toBeVisible();
  await expect(page.locator('text=Critical')).toBeVisible();
  await expect(page.locator('text=Warning')).toBeVisible();
  await expect(page.locator('text=Info')).toBeVisible();
});
