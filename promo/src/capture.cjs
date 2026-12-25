// Drives the real OpenFolio app and saves every step as a still, so the edit can retime it freely.
// Usage: node capture.cjs <work folder> [shot ...]   (needs `npm run build && npx vite preview --port 4173`)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const WORK = path.resolve(process.argv[2]);
const ONLY = process.argv.slice(3);
const CAP = path.join(WORK, 'footage');
const PDF = path.join(WORK, 'pdf');
const APP = process.env.APP_URL || 'http://localhost:4173/';
const SIZE = 1000;
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

// A hand-drawn style signature: pen strokes in a 440 x 160 box
const SIGNATURE = [
  [[62, 118], [78, 92], [98, 54], [112, 32], [117, 34], [114, 70], [112, 104], [116, 118], [126, 106]],
  [[70, 90], [92, 82], [124, 78], [140, 84], [138, 104], [142, 114], [150, 100], [160, 60], [165, 36], [158, 38], [154, 74], [156, 106], [164, 114],
    [176, 100], [186, 88], [182, 80], [172, 92], [174, 112], [188, 112], [200, 96], [208, 84], [214, 100], [222, 114], [236, 94], [226, 86], [214, 114], [236, 108],
    [252, 70], [262, 44], [266, 60], [266, 112], [280, 74], [292, 48], [294, 78], [298, 112], [312, 96], [320, 88], [314, 108], [328, 110], [338, 92], [342, 108], [356, 100], [384, 88], [404, 76]],
  [[84, 136], [160, 128], [260, 126], [372, 132], [330, 140], [250, 142]],
];

function spline(pts, per) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let s = 0; s < per; s++) {
      const t = s / per, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t3)));
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

(async () => {
  const browser = await chromium.launch();
  const meta = {};

  const open = async (scale = 2) => {
    const ctx = await browser.newContext({ viewport: { width: SIZE, height: SIZE }, deviceScaleFactor: scale, colorScheme: 'dark', acceptDownloads: true });
    const page = await ctx.newPage();
    await page.goto(APP);
    await page.waitForTimeout(800);
    return page;
  };
  const collapse = (page) => page.click('[title="Collapse sidebar"]', { timeout: 1500 }).catch(() => {});
  const openFile = async (page, file) => {
    await page.locator('input[type=file]').first().setInputFiles(file);
    await page.waitForTimeout(6500); // rendering, then the toast goes away
  };
  const recorder = (page, name) => {
    fs.mkdirSync(path.join(CAP, name), { recursive: true });
    const frames = [];
    return {
      frames,
      snap: async (x, y, tag) => {
        await page.waitForTimeout(30);
        await page.screenshot({ path: path.join(CAP, name, String(frames.length).padStart(3, '0') + '.jpg'), type: 'jpeg', quality: 93 });
        frames.push({ x, y, tag });
      },
      done: (extra = {}) => { meta[name] = { count: frames.length, frames, ...extra }; },
    };
  };

  const shots = {
    async edit() {
      const page = await open();
      await collapse(page);
      await openFile(page, path.join(PDF, 'bank-statement.pdf'));
      await page.click('[title="Toggle thumbnails"]');
      for (let i = 0; i < 3; i++) await page.click('[title="Zoom in"]');
      await page.waitForTimeout(1500);
      await page.click('[title="Highlight"]');
      await page.waitForTimeout(300); // a hint bar appears and moves the page down
      const canvas = await page.locator('canvas').first().boundingBox();
      const at = (x, y) => [canvas.x + (x / 612) * canvas.width, canvas.y + (y / 792) * canvas.height];
      const rec = recorder(page, 'edit');
      await page.click('[title^="Color"] >> nth=-1');
      const [x0, y0] = at(44, 537), [x1] = at(568, 537);
      await page.mouse.move(x0, y0);
      await rec.snap(x0, y0, 'hl0');
      await page.mouse.down();
      const N = 26;
      for (let i = 1; i <= N; i++) {
        const x = x0 + (x1 - x0) * ease(i / N), y = y0 + Math.sin(i * 0.5) * 1.2;
        await page.mouse.move(x, y);
        await rec.snap(x, y);
      }
      await page.mouse.up();
      await page.click('[title="Add Text"]');
      await page.selectOption('select', '28');
      await page.locator('[title^="Color"]').nth(2).click();
      const [tx, ty] = at(248, 542);
      await page.mouse.click(tx, ty);
      await page.waitForTimeout(200);
      const placed = await page.locator('textarea').count();
      if (!placed) await page.locator('text=Type here').dblclick();
      console.log('text box editable right after placing:', placed > 0);
      const area = page.locator('textarea').last();
      await area.fill('');
      await rec.snap(tx, ty, 'text0');
      for (const ch of 'cancel this!!') { await page.keyboard.type(ch); await rec.snap(tx, ty); }
      rec.done({ page: canvas, pageAfter: await page.locator('canvas').first().boundingBox() });
    },

    async sign() {
      const page = await open();
      await collapse(page);
      await openFile(page, path.join(PDF, 'agreement.pdf'));
      await page.click('[title="Toggle thumbnails"]');
      for (let i = 0; i < 3; i++) await page.click('[title="Zoom in"]');
      await page.waitForTimeout(1500);
      await page.click('[title="Add signature"]');
      await page.waitForTimeout(500);
      const pad = await page.locator('canvas.cursor-crosshair').boundingBox();
      const rec = recorder(page, 'sign');
      await rec.snap(pad.x + 30, pad.y + 100, 'pad0');
      for (const stroke of SIGNATURE) {
        const pts = spline(stroke, 5).map(([x, y]) => [pad.x + (x / 440) * pad.width, pad.y + (y / 160) * pad.height]);
        await page.mouse.move(...pts[0]);
        await page.mouse.down();
        for (let i = 1; i < pts.length; i++) {
          await page.mouse.move(...pts[i]);
          if (i % 6 === 0 || i === pts.length - 1) await rec.snap(...pts[i]);
        }
        await page.mouse.up();
      }
      const btn = await page.locator('text=Place Signature').boundingBox();
      await rec.snap(btn.x + btn.width / 2, btn.y + btn.height / 2, 'press');
      await page.click('text=Place Signature');
      await page.waitForTimeout(500);
      const sig = await page.locator('img[alt="Stamp"]').boundingBox();
      const sheet = await page.locator('canvas').first().boundingBox();
      const from = [sig.x + sig.width / 2, sig.y + sig.height / 2];
      const to = [sheet.x + (150 / 612) * sheet.width, sheet.y + (652 / 792) * sheet.height];
      await page.mouse.move(...from);
      await rec.snap(...from, 'placed');
      await page.mouse.down();
      const N = 22;
      for (let i = 1; i <= N; i++) {
        const e = ease(i / N);
        const p = [from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e];
        await page.mouse.move(...p);
        await rec.snap(...p);
      }
      await page.mouse.up();
      rec.done({ page: sheet, pad });
    },

    async redact() {
      const page = await open();
      await collapse(page);
      await page.keyboard.press('Control+k');
      await page.keyboard.type('auto-redact');
      await page.waitForTimeout(300);
      await page.keyboard.press('Enter');
      await page.waitForTimeout(1500);
      const inputs = page.locator('main input[type=file]');
      await inputs.first().setInputFiles(path.join(PDF, 'bank-statement.pdf'));
      await page.waitForTimeout(3000);
      const rec = recorder(page, 'redact');
      const scan = page.locator('main button', { hasText: /scan|detect|find/i }).first();
      if (await scan.count()) { await scan.click(); await page.waitForTimeout(2500); }
      await rec.snap(0, 0, 'list');
      const go = page.locator('main button', { hasText: /Permanently Redact/i }).first();
      const box = await go.boundingBox();
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), go.click()]);
      await dl.saveAs(path.join(PDF, 'redacted.pdf'));
      await page.waitForTimeout(700);
      await rec.snap(box.x + box.width / 2, box.y + box.height / 2, 'done');
      rec.done({ button: box });
    },

    async word() {
      const page = await open();
      await page.click('text=Sample DOCX');
      await page.waitForTimeout(1500);
      await collapse(page);
      await page.waitForTimeout(5500);
      const rec = recorder(page, 'word');
      const h1 = page.locator('.ProseMirror h1').first();
      await h1.click({ clickCount: 3 });
      await rec.snap(0, 0, 'selected');
      for (const ch of 'Our plan for 2027') { await page.keyboard.type(ch); await rec.snap(0, 0); }
      rec.done();
    },

    async excel() {
      const page = await open();
      await page.click('text=Sample XLSX');
      await page.waitForTimeout(1500);
      await collapse(page);
      await page.waitForTimeout(5500);
      const rec = recorder(page, 'excel');
      const cell = page.locator('table tr').nth(2).locator('td').nth(2);
      const box = await cell.boundingBox();
      await cell.dblclick();
      await page.waitForTimeout(200);
      await rec.snap(box.x + box.width / 2, box.y + box.height / 2, 'cell');
      await page.keyboard.press('Control+a');
      for (const ch of '9500') { await page.keyboard.type(ch); await rec.snap(0, 0); }
      await page.keyboard.press('Enter');
      await page.waitForTimeout(300);
      await rec.snap(0, 0, 'result');
      rec.done({ cell: box });
    },

    async cards() {
      const page = await open(2);
      await page.waitForTimeout(500);
      fs.mkdirSync(path.join(CAP, 'cards'), { recursive: true });
      const stars = page.locator('[title="Star tool"]');
      const n = await stars.count();
      for (let i = 0; i < n; i++) {
        const card = stars.nth(i).locator('xpath=ancestor::*[contains(@class,"rounded-xl") or contains(@class,"rounded-2xl")][1]');
        await card.screenshot({ path: path.join(CAP, 'cards', String(i).padStart(3, '0') + '.png') });
      }
      const box = await stars.first().locator('xpath=ancestor::*[contains(@class,"rounded-xl") or contains(@class,"rounded-2xl")][1]').boundingBox();
      meta.cards = { count: n, w: box.width, h: box.height };
    },

    // Real proof: the network is cut, the page is reloaded, and two PDFs are still merged.
    async offline() {
      const page = await open();
      await page.waitForTimeout(3500);
      await page.context().setOffline(true);
      await page.reload();
      await page.waitForTimeout(1200);
      await collapse(page);
      const rec = recorder(page, 'offline');
      await rec.snap(0, 0, 'home');
      await page.click('text=Merge PDFs');
      await page.waitForTimeout(1500);
      await rec.snap(0, 0, 'empty');
      await page.locator('main input[type=file]').first().setInputFiles([path.join(PDF, 'bank-statement.pdf'), path.join(PDF, 'agreement.pdf')]);
      await page.waitForTimeout(6500);
      const btn = await page.locator('text=Build & Download PDF').boundingBox();
      await rec.snap(btn.x + btn.width / 2, btn.y + btn.height / 2, 'loaded');
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('text=Build & Download PDF')]);
      await dl.saveAs(path.join(PDF, 'merged-offline.pdf'));
      await page.waitForTimeout(700);
      await rec.snap(btn.x + btn.width / 2, btn.y + btn.height / 2, 'merged');
      const toast = await page.locator('text=Saved organized PDF').locator('xpath=ancestor::*[contains(@class,"rounded")][1]').boundingBox();
      const online = await page.evaluate(() => navigator.onLine);
      if (online) throw new Error('expected to be offline');
      rec.done({ button: btn, toast, onLine: online });
    },
  };

  const names = ONLY.length ? ONLY : Object.keys(shots);
  await Promise.all(names.map((n) => shots[n]().then(() => console.log('ok', n), (e) => console.log('FAILED', n, String(e).slice(0, 400)))));
  for (const [k, v] of Object.entries(meta)) fs.writeFileSync(path.join(CAP, k + '.json'), JSON.stringify(v));
  await browser.close();
})();
