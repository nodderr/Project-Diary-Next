import { chromium } from 'playwright';
import path from 'path';

const BASE = 'http://localhost:3000';
const OUT = 'C:/Files/Projects/Personal/project-diary-next/screenshots';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
await page.setViewportSize({ width: 1400, height: 900 });

// Helper
async function shot(url, name) {
  await page.goto(url, { waitUntil: 'networkidle', timeout: 15000 });
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
  console.log('✓', name, page.url());
}

// 1. Login page
await shot(`${BASE}/login`, '1-login');

// 2. Sign in with credentials
await page.fill('input[type="email"]', 'admin@spspices.com');
await page.fill('input[type="password"]', 'admin123');
await page.click('button[type="submit"]');
await page.waitForTimeout(3000);
await page.screenshot({ path: `${OUT}/2-after-login.png`, fullPage: true });
console.log('✓ after-login', page.url());

// 3. Dashboard (may have redirected)
if (!page.url().includes('/app/dashboard')) {
  await page.goto(`${BASE}/app/dashboard`, { waitUntil: 'networkidle' });
}
await page.screenshot({ path: `${OUT}/3-dashboard.png`, fullPage: true });
console.log('✓ dashboard', page.url());

// 4. Customer Payments
await shot(`${BASE}/app/customer-payments`, '4-customer-payments');

// 5. Vendor Payments
await shot(`${BASE}/app/vendor-payments`, '5-vendor-payments');

// 6. Stock Register
await shot(`${BASE}/app/stock-register`, '6-stock-register');

// 7. Passbook
await shot(`${BASE}/app/passbook`, '7-passbook');

await browser.close();
console.log('Done');
