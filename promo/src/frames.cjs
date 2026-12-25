// Frame server: reads times (one per line) on stdin, answers with a length-prefixed screenshot on stdout.
// Usage: node frames.cjs <work folder> [scale]
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const WORK = path.resolve(process.argv[2]);
const SCALE = Number(process.argv[3] || 1);
const ROOT = path.resolve(__dirname, '../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2' };

const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  const file = url.startsWith('/work/') ? path.join(WORK, url.slice(6)) : url.startsWith('/src/') ? path.join(__dirname, url.slice(5)) : path.join(ROOT, url);
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

server.listen(0, '127.0.0.1', async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1080, height: 1080 }, deviceScaleFactor: SCALE });
  page.on('pageerror', (e) => console.error('page error:', e.message));
  page.on('requestfailed', (r) => console.error('failed:', r.url()));
  await page.goto(`http://127.0.0.1:${server.address().port}/src/stage.html`);
  await page.evaluate(() => window.ready);
  const cdp = await page.context().newCDPSession(page);
  for await (const line of readline.createInterface({ input: process.stdin })) {
    const t = Number(line);
    let error = null;
    await page.evaluate((x) => window.seek(x), t).catch((e) => { error = e; });
    if (error) console.error('seek', t, error.message);
    const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 97 });
    const data = Buffer.from(shot.data, 'base64');
    const head = Buffer.alloc(4);
    head.writeUInt32LE(data.length);
    process.stdout.write(Buffer.concat([head, data]));
  }
  await browser.close();
  server.close();
});
