// Turns the fictional prop documents into real PDFs, which the real app then opens.
// Usage: node make-pdfs.cjs <output folder>
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

(async () => {
  const out = process.argv[2];
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const [src, name] of [['statement', 'bank-statement'], ['contract', 'agreement']]) {
    await page.goto('file://' + path.join(__dirname, 'props', src + '.html'));
    await page.evaluate(() => document.fonts.ready);
    await page.pdf({ path: path.join(out, name + '.pdf'), width: '612px', height: '792px', printBackground: true, pageRanges: '1' });
  }
  await browser.close();
})();
