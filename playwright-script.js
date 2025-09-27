const { chromium } = require('playwright');
const UserAgent = require('user-agents');

(async () => {
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext({
    userAgent: new UserAgent().toString()
  });
  const page = await context.newPage();
// Buka halaman: await page.goto('https://pindown.io/');
  await page.goto('https://pindown.io/');
  // Browser tidak ditutup otomatis, tutup manual jika sudah selesai
})();
