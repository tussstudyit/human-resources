import { chromium } from 'playwright';
import path from 'path';

const SCREENSHOT_DIR =
  '/home/tuss/.gemini/antigravity/brain/d5d5c65c-7e4d-4c4a-a132-08c7b7cef5e3/e2e_screenshots';
const BASE_URL = process.env.BASE_URL || 'https://cvresources.tech';

async function main() {
  const browser = await chromium.launch({ headless: true });
  const viewports = [
    { name: 'mobile_390', width: 390, height: 844 },
    { name: 'tablet_768', width: 768, height: 1024 },
    { name: 'desktop_1280', width: 1280, height: 800 },
  ];

  const publicPages = [
    { name: 'home', url: `${BASE_URL}/` },
    { name: 'careers', url: `${BASE_URL}/careers` },
    { name: 'theo_doi_ho_so', url: `${BASE_URL}/theo-doi-ho-so` },
    { name: 'knowledge_base', url: `${BASE_URL}/knowledge-base` },
  ];

  const hrPages = [
    { name: 'dashboard', url: `${BASE_URL}/dashboard` },
    { name: 'engagement', url: `${BASE_URL}/engagement` },
    { name: 'training', url: `${BASE_URL}/training` },
    { name: 'onboarding', url: `${BASE_URL}/onboarding` },
    { name: 'performance', url: `${BASE_URL}/performance` },
  ];

  let failures = 0;

  for (const vp of viewports) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();

    for (const p of publicPages) {
      await page.goto(p.url, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(1200);
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      const overflow = scrollWidth > clientWidth;
      if (overflow) failures += 1;
      console.log(
        `[${vp.name}] ${p.name}: clientWidth=${clientWidth}, scrollWidth=${scrollWidth}, overflow=${overflow ? 'FAIL' : 'PASS'}`,
      );
      if (vp.name === 'mobile_390') {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, `responsive_${vp.name}_${p.name}.png`),
          fullPage: false,
        });
      }
    }

    // Login as HR for authenticated pages
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(800);
    const emailInput = page.locator('input[type="email"]').first();
    if (await emailInput.isVisible().catch(() => false)) {
      await emailInput.fill('tunguyen2006.qt@gmail.com');
      await page.locator('input[type="password"]').first().fill('dang.2006');
      await page.locator('button[type="submit"]').first().click();
      await page.waitForTimeout(2500);
    }

    for (const p of hrPages) {
      await page.goto(p.url, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(1200);
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      const overflow = scrollWidth > clientWidth;
      if (overflow) failures += 1;
      console.log(
        `[${vp.name}] ${p.name}: clientWidth=${clientWidth}, scrollWidth=${scrollWidth}, overflow=${overflow ? 'FAIL' : 'PASS'}`,
      );
      if (vp.name === 'mobile_390') {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, `responsive_${vp.name}_${p.name}.png`),
          fullPage: false,
        });
      }
    }

    await context.close();
  }

  await browser.close();
  if (failures > 0) {
    console.error(`Responsive audit failed on ${failures} viewport(s).`);
    process.exit(1);
  }
  console.log('ALL responsive viewports PASSED with 0 horizontal overflow!');
}

main().catch((err) => {
  console.error('Error during responsive verification:', err);
  process.exit(1);
});
