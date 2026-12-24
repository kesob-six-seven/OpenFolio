import { PDFDocument, StandardFonts, rgb, degrees, PDFName, PDFStream, PDFDict } from 'pdf-lib';
import { encryptPDF } from '@pdfsmaller/pdf-encrypt-lite';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import * as pdfjsLib from 'pdfjs-dist';
import { loadPdfDocument, renderPdfPageToCanvas } from './pdfEngine';
import { parsePageRange } from './pdfTools';
import { hexToRgbNorm } from './format';
import { buildEpubFromPages, buildPptxFromImages, encodeCanvasesToMultiPageTiff } from './cryptoAndDiff';
import { exportHtmlToDocx } from './officeEngine';

function safeWinAnsi(text: string): string {
  const map: Record<string, string> = {
    '→': '->', '←': '<-', '↔': '<->', '↑': '^', '↓': 'v',
    '✓': '[x]', '✔': '[x]', '✗': '[ ]', '≥': '>=', '≤': '<=',
    '≠': '!=', '×': 'x', '÷': '/', '₹': 'Rs.', '\t': '    ',
  };
  let out = '';
  for (const ch of text) {
    if (map[ch]) {
      out += map[ch];
      continue;
    }
    const code = ch.codePointAt(0) ?? 32;
    if (code === 10 || code === 13 || (code >= 32 && code <= 255) || [0x2013, 0x2014, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2026].includes(code)) {
      out += ch;
    } else {
      out += ' ';
    }
  }
  return out;
}

function canvasToJpegBytes(canvas: HTMLCanvasElement, quality = 0.88): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? b.arrayBuffer().then((ab) => resolve(new Uint8Array(ab)), reject) : reject(new Error('Encode failed'))),
      'image/jpeg',
      quality,
    );
  });
}

function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? b.arrayBuffer().then((ab) => resolve(new Uint8Array(ab)), reject) : reject(new Error('Encode failed'))),
      'image/png',
    );
  });
}

/* ===================== 1. Space Breakdown Analyzer ("Why Is My PDF So Big?") ===================== */

export interface PdfSpaceReport {
  totalBytes: number;
  pageCount: number;
  imageCount: number;
  estimatedImageBytes: number;
  fontCount: number;
  estimatedFontBytes: number;
  otherStreamBytes: number;
  metadataBytes: number;
  hasEmbeddedFiles: boolean;
  recommendations: string[];
}

export async function analyzePdfSpace(bytes: Uint8Array): Promise<PdfSpaceReport> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  let imageCount = 0;
  let estimatedImageBytes = 0;
  let fontCount = 0;
  let estimatedFontBytes = 0;
  let otherStreamBytes = 0;

  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFStream) {
      const len = obj.getContentsSize();
      const sub = obj.dict.get(PDFName.of('Subtype'))?.toString() || '';
      const type = obj.dict.get(PDFName.of('Type'))?.toString() || '';
      if (sub === '/Image') {
        imageCount++;
        estimatedImageBytes += len;
      } else if (type === '/FontDescriptor' || obj.dict.has(PDFName.of('Length1'))) {
        estimatedFontBytes += len;
      } else {
        otherStreamBytes += len;
      }
    } else if (obj instanceof PDFDict) {
      if (obj.get(PDFName.of('Type'))?.toString() === '/Font') fontCount++;
    }
  }

  const metaStr = [
    doc.getTitle(), doc.getAuthor(), doc.getSubject(), doc.getKeywords(), doc.getCreator(), doc.getProducer(),
  ].filter(Boolean).join(' ');
  const hasEmbeddedFiles = doc.catalog.has(PDFName.of('Names'));

  const recommendations: string[] = [];
  if (estimatedImageBytes > bytes.byteLength * 0.45) {
    recommendations.push('Images dominate this file. Use Compress PDF (Balanced or Maximum JPEG) for the largest reduction.');
  }
  if (estimatedFontBytes > 300_000) {
    recommendations.push('Embedded fonts add noticeable size. Re-saving structurally or rasterizing scanned documents will trim unused assets.');
  }
  if (hasEmbeddedFiles) {
    recommendations.push('Contains embedded attachments or name dictionaries. Check Privacy Risk Scanner or Flatten PDF.');
  }
  if (doc.getPageCount() > 20 && bytes.byteLength > 2 * 1024 * 1024) {
    recommendations.push('Consider Split PDF by Size or Split by Bookmarks to meet portal upload limits.');
  }
  if (recommendations.length === 0) {
    recommendations.push('This PDF looks reasonably balanced! Try Lossless Structural optimization to strip unused objects.');
  }

  return {
    totalBytes: bytes.byteLength,
    pageCount: doc.getPageCount(),
    imageCount,
    estimatedImageBytes,
    fontCount,
    estimatedFontBytes,
    otherStreamBytes,
    metadataBytes: metaStr.length * 2,
    hasEmbeddedFiles,
    recommendations,
  };
}

/* ===================== 2. Alternate & Mix PDFs ===================== */

export async function alternateMixPdfs(files: Uint8Array[], reverseSecond = false): Promise<Uint8Array> {
  if (files.length < 2) throw new Error('Upload at least 2 PDFs to alternate and mix.');
  const docs = await Promise.all(files.map((b) => PDFDocument.load(b, { ignoreEncryption: true })));
  const maxLen = Math.max(...docs.map((d) => d.getPageCount()));
  const out = await PDFDocument.create();
  for (let i = 0; i < maxLen; i++) {
    for (let di = 0; di < docs.length; di++) {
      const d = docs[di];
      const count = d.getPageCount();
      if (i >= count) continue;
      const idx = reverseSecond && di === 1 ? count - 1 - i : i;
      const [page] = await out.copyPages(d, [idx]);
      out.addPage(page);
    }
  }
  return out.save({ useObjectStreams: true });
}

/* ===================== 3. Splitting Suite ===================== */

export async function splitPdfToIndividualZip(bytes: Uint8Array, baseName: string, rangeStr?: string): Promise<Blob> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const total = src.getPageCount();
  const pageNums = rangeStr?.trim()
    ? parsePageRange(rangeStr, total)
    : Array.from({ length: total }, (_, i) => i + 1);
  if (pageNums.length === 0) throw new Error(`No valid pages in range (1-${total}).`);

  const zip = new JSZip();
  for (const pn of pageNums) {
    const single = await PDFDocument.create();
    const [copied] = await single.copyPages(src, [pn - 1]);
    single.addPage(copied);
    const out = await single.save({ useObjectStreams: true });
    zip.file(`${baseName}_page_${String(pn).padStart(3, '0')}.pdf`, out);
  }
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

export async function splitPdfByText(bytes: Uint8Array, baseName: string, phrase: string): Promise<{ blob: Blob; partCount: number }> {
  if (!phrase.trim()) throw new Error('Enter a phrase to split on.');
  const pdf = await loadPdfDocument(bytes);
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const needle = phrase.trim().toLowerCase();
  const groups: number[][] = [];
  let current: number[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    const txt = tc.items.map((it) => ('str' in it ? it.str : '')).join(' ').toLowerCase();
    if (txt.includes(needle) && current.length > 0) {
      groups.push(current);
      current = [p - 1];
    } else {
      current.push(p - 1);
    }
  }
  if (current.length) groups.push(current);
  await pdf.destroy();

  const zip = new JSZip();
  for (let g = 0; g < groups.length; g++) {
    const part = await PDFDocument.create();
    const copied = await part.copyPages(src, groups[g]);
    copied.forEach((p) => part.addPage(p));
    zip.file(`${baseName}_part_${String(g + 1).padStart(2, '0')}.pdf`, await part.save({ useObjectStreams: true }));
  }
  return { blob: await zip.generateAsync({ type: 'blob' }), partCount: groups.length };
}

export async function splitPdfByBookmarks(bytes: Uint8Array, baseName: string): Promise<{ blob: Blob; chapters: string[] }> {
  const pdf = await loadPdfDocument(bytes);
  const outline = await pdf.getOutline();
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const total = src.getPageCount();

  const starts: { title: string; pageIndex: number }[] = [];
  if (outline && outline.length > 0) {
    for (const item of outline) {
      if (!item.dest) continue;
      try {
        const dest = typeof item.dest === 'string' ? await pdf.getDestination(item.dest) : item.dest;
        if (dest && dest[0]) {
          const idx = await pdf.getPageIndex(dest[0] as Parameters<typeof pdf.getPageIndex>[0]);
          starts.push({ title: item.title || `Chapter ${starts.length + 1}`, pageIndex: idx });
        }
      } catch {
        // skip unresolved destination
      }
    }
  }
  await pdf.destroy();

  if (starts.length === 0) {
    throw new Error('This PDF has no embedded bookmarks/outline. Try Split PDF by Text or Split PDF ranges instead.');
  }

  starts.sort((a, b) => a.pageIndex - b.pageIndex);
  const zip = new JSZip();
  const chapters: string[] = [];
  for (let i = 0; i < starts.length; i++) {
    const from = starts[i].pageIndex;
    const to = i < starts.length - 1 ? Math.max(from + 1, starts[i + 1].pageIndex) : total;
    const idxs = Array.from({ length: to - from }, (_, k) => from + k).filter((x) => x < total);
    if (idxs.length === 0) continue;
    const part = await PDFDocument.create();
    const copied = await part.copyPages(src, idxs);
    copied.forEach((p) => part.addPage(p));
    const safeTitle = starts[i].title.replace(/[^\w\- ]+/g, '').trim().slice(0, 40) || `section_${i + 1}`;
    chapters.push(`${safeTitle} (p.${from + 1}-${to})`);
    zip.file(`${String(i + 1).padStart(2, '0')}_${safeTitle}.pdf`, await part.save({ useObjectStreams: true }));
  }
  return { blob: await zip.generateAsync({ type: 'blob' }), chapters };
}

export async function splitPdfInHalf(
  bytes: Uint8Array,
  baseName: string,
  mode: 'pages' | 'slice-vertical' | 'slice-horizontal',
): Promise<Blob | Uint8Array> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const total = src.getPageCount();

  if (mode === 'pages') {
    const mid = Math.ceil(total / 2);
    const p1 = await PDFDocument.create();
    const p2 = await PDFDocument.create();
    const c1 = await p1.copyPages(src, Array.from({ length: mid }, (_, i) => i));
    c1.forEach((p) => p1.addPage(p));
    const c2 = await p2.copyPages(src, Array.from({ length: Math.max(0, total - mid) }, (_, i) => mid + i));
    c2.forEach((p) => p2.addPage(p));
    const zip = new JSZip();
    zip.file(`${baseName}_first_half.pdf`, await p1.save({ useObjectStreams: true }));
    if (c2.length > 0) zip.file(`${baseName}_second_half.pdf`, await p2.save({ useObjectStreams: true }));
    return zip.generateAsync({ type: 'blob' });
  }

  // Slice each page cleanly in half (vertical for book scans, horizontal for stacked scans)
  const pdf = await loadPdfDocument(bytes);
  const out = await PDFDocument.create();
  for (let i = 1; i <= total; i++) {
    const { canvas, baseWidth, baseHeight } = await renderPdfPageToCanvas(pdf, i, { scale: 2, background: '#ffffff' });
    const halves = mode === 'slice-vertical'
      ? [
          { sx: 0, sy: 0, sw: Math.floor(canvas.width / 2), sh: canvas.height, pw: baseWidth / 2, ph: baseHeight },
          { sx: Math.floor(canvas.width / 2), sy: 0, sw: Math.ceil(canvas.width / 2), sh: canvas.height, pw: baseWidth / 2, ph: baseHeight },
        ]
      : [
          { sx: 0, sy: 0, sw: canvas.width, sh: Math.floor(canvas.height / 2), pw: baseWidth, ph: baseHeight / 2 },
          { sx: 0, sy: Math.floor(canvas.height / 2), sw: canvas.width, sh: Math.ceil(canvas.height / 2), pw: baseWidth, ph: baseHeight / 2 },
        ];
    for (const h of halves) {
      const c = document.createElement('canvas');
      c.width = Math.max(1, h.sw);
      c.height = Math.max(1, h.sh);
      c.getContext('2d')!.drawImage(canvas, h.sx, h.sy, h.sw, h.sh, 0, 0, h.sw, h.sh);
      const emb = await out.embedJpg(await canvasToJpegBytes(c, 0.9));
      const pg = out.addPage([h.pw, h.ph]);
      pg.drawImage(emb, { x: 0, y: 0, width: h.pw, height: h.ph });
    }
  }
  await pdf.destroy();
  return out.save({ useObjectStreams: true });
}

export async function splitPdfBySize(bytes: Uint8Array, baseName: string, maxBytes: number): Promise<{ blob: Blob; partCount: number }> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const total = src.getPageCount();
  const zip = new JSZip();
  let curPages: number[] = [];
  let partNum = 1;

  for (let i = 0; i < total; i++) {
    const testPages = [...curPages, i];
    const tmp = await PDFDocument.create();
    const copied = await tmp.copyPages(src, testPages);
    copied.forEach((p) => tmp.addPage(p));
    const size = (await tmp.save({ useObjectStreams: true })).byteLength;

    if (size > maxBytes && curPages.length > 0) {
      const flush = await PDFDocument.create();
      const fc = await flush.copyPages(src, curPages);
      fc.forEach((p) => flush.addPage(p));
      zip.file(`${baseName}_part_${String(partNum++).padStart(2, '0')}.pdf`, await flush.save({ useObjectStreams: true }));
      curPages = [i];
    } else {
      curPages = testPages;
    }
  }
  if (curPages.length > 0) {
    const flush = await PDFDocument.create();
    const fc = await flush.copyPages(src, curPages);
    fc.forEach((p) => flush.addPage(p));
    zip.file(`${baseName}_part_${String(partNum).padStart(2, '0')}.pdf`, await flush.save({ useObjectStreams: true }));
  }
  return { blob: await zip.generateAsync({ type: 'blob' }), partCount: partNum };
}

/* ===================== 4. Page Transforms (Blank Detect, Rotate, Flip, N-up, Crop/Resize, ZIP) ===================== */

export async function detectBlankPages(bytes: Uint8Array): Promise<number[]> {
  const pdf = await loadPdfDocument(bytes);
  const blanks: number[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const { canvas } = await renderPdfPageToCanvas(pdf, i, { scale: 0.25, background: '#ffffff' });
    const d = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    let nonWhite = 0;
    const totalPixels = d.length / 4;
    for (let j = 0; j < d.length; j += 4) {
      if (d[j] < 245 || d[j + 1] < 245 || d[j + 2] < 245) nonWhite++;
    }
    if (nonWhite / totalPixels < 0.002) blanks.push(i);
  }
  await pdf.destroy();
  return blanks;
}

export async function deleteOrExtractPages(bytes: Uint8Array, rangeStr: string, mode: 'delete' | 'extract'): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const total = src.getPageCount();
  const picked = new Set(parsePageRange(rangeStr, total));
  const keepIndices = Array.from({ length: total }, (_, i) => i).filter((idx) =>
    mode === 'extract' ? picked.has(idx + 1) : !picked.has(idx + 1),
  );
  if (keepIndices.length === 0) throw new Error('At least 1 page must remain in the output PDF.');
  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, keepIndices);
  copied.forEach((p) => out.addPage(p));
  return out.save({ useObjectStreams: true });
}

export async function rotatePdfAll(bytes: Uint8Array, angleDeg: number, rangeStr?: string): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const total = doc.getPageCount();
  const target = rangeStr?.trim()
    ? new Set(parsePageRange(rangeStr, total).map((n) => n - 1))
    : new Set(Array.from({ length: total }, (_, i) => i));
  doc.getPages().forEach((page, i) => {
    if (target.has(i)) {
      page.setRotation(degrees((page.getRotation().angle + angleDeg) % 360));
    }
  });
  return doc.save({ useObjectStreams: true });
}

export async function flipPdfPages(bytes: Uint8Array, horizontal: boolean, vertical: boolean): Promise<Uint8Array> {
  if (!horizontal && !vertical) throw new Error('Select horizontal and/or vertical flip.');
  const pdf = await loadPdfDocument(bytes);
  const out = await PDFDocument.create();
  for (let i = 1; i <= pdf.numPages; i++) {
    const { canvas, baseWidth, baseHeight } = await renderPdfPageToCanvas(pdf, i, { scale: 1.75, background: '#ffffff' });
    const flipped = document.createElement('canvas');
    flipped.width = canvas.width;
    flipped.height = canvas.height;
    const ctx = flipped.getContext('2d')!;
    ctx.translate(horizontal ? flipped.width : 0, vertical ? flipped.height : 0);
    ctx.scale(horizontal ? -1 : 1, vertical ? -1 : 1);
    ctx.drawImage(canvas, 0, 0);
    const emb = await out.embedJpg(await canvasToJpegBytes(flipped, 0.9));
    out.addPage([baseWidth, baseHeight]).drawImage(emb, { x: 0, y: 0, width: baseWidth, height: baseHeight });
  }
  await pdf.destroy();
  return out.save({ useObjectStreams: true });
}

export async function createNUpPdf(bytes: Uint8Array, perSheet: 2 | 4 | 6 | 9 | 16, landscape = true): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const total = src.getPageCount();
  const out = await PDFDocument.create();
  const [cols, rows] = perSheet === 2 ? [2, 1] : perSheet === 4 ? [2, 2] : perSheet === 6 ? [3, 2] : perSheet === 9 ? [3, 3] : [4, 4];
  const sheetW = landscape ? 841.89 : 595.28;
  const sheetH = landscape ? 595.28 : 841.89;
  const margin = 18;
  const gap = 10;
  const cellW = (sheetW - margin * 2 - gap * (cols - 1)) / cols;
  const cellH = (sheetH - margin * 2 - gap * (rows - 1)) / rows;

  const embeddedPages = await out.embedPages(src.getPages());
  for (let i = 0; i < total; i += perSheet) {
    const sheet = out.addPage([sheetW, sheetH]);
    for (let slot = 0; slot < perSheet && i + slot < total; slot++) {
      const emb = embeddedPages[i + slot];
      const r = Math.floor(slot / cols);
      const c = slot % cols;
      const scale = Math.min(cellW / emb.width, cellH / emb.height);
      const dw = emb.width * scale;
      const dh = emb.height * scale;
      const x = margin + c * (cellW + gap) + (cellW - dw) / 2;
      const y = sheetH - margin - (r + 1) * cellH - r * gap + (cellH - dh) / 2;
      sheet.drawPage(emb, { x, y, width: dw, height: dh });
      sheet.drawRectangle({ x, y, width: dw, height: dh, borderColor: rgb(0.85, 0.85, 0.85), borderWidth: 0.5 });
    }
  }
  return out.save({ useObjectStreams: true });
}

export async function cropAndResizePdf(
  bytes: Uint8Array,
  margins: { top: number; right: number; bottom: number; left: number },
  targetSize: 'keep' | 'a4' | 'letter' | 'legal' | 'a5',
): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const sizes: Record<string, [number, number]> = {
    a4: [595.28, 841.89],
    letter: [612, 792],
    legal: [612, 1008],
    a5: [419.53, 595.28],
  };

  const embedded = await out.embedPages(src.getPages());
  src.getPages().forEach((orig, idx) => {
    const { width, height } = orig.getSize();
    const cw = Math.max(40, width - margins.left - margins.right);
    const ch = Math.max(40, height - margins.top - margins.bottom);
    if (targetSize === 'keep') {
      orig.setCropBox(margins.left, margins.bottom, cw, ch);
      orig.setMediaBox(margins.left, margins.bottom, cw, ch);
      const page = out.addPage([cw, ch]);
      page.drawPage(embedded[idx], { x: -margins.left, y: -margins.bottom, width, height });
    } else {
      const [tw, th] = sizes[targetSize];
      const scale = Math.min(tw / cw, th / ch);
      const page = out.addPage([tw, th]);
      const ox = (tw - cw * scale) / 2 - margins.left * scale;
      const oy = (th - ch * scale) / 2 - margins.bottom * scale;
      page.drawPage(embedded[idx], { x: ox, y: oy, width: width * scale, height: height * scale });
    }
  });
  return out.save({ useObjectStreams: true });
}

export async function bundleFilesToZip(files: { name: string; bytes: Uint8Array }[]): Promise<Blob> {
  const zip = new JSZip();
  for (const f of files) zip.file(f.name, f.bytes);
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 9 } });
}

/* ===================== 5. Watermark, Page Numbers, Bates, Headers/Footers, Flatten, Invert ===================== */

export async function addWatermarkToPdf(
  bytes: Uint8Array,
  opts: { text: string; opacity: number; angle: number; fontSize: number; color: string; tile?: boolean },
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const col = hexToRgbNorm(opts.color);
  const label = safeWinAnsi(opts.text || 'CONFIDENTIAL');

  for (const page of doc.getPages()) {
    const { width, height } = page.getSize();
    const tw = font.widthOfTextAtSize(label, opts.fontSize);
    if (opts.tile) {
      for (let y = 60; y < height; y += 170) {
        for (let x = 20; x < width; x += Math.max(180, tw + 80)) {
          page.drawText(label, {
            x,
            y,
            size: opts.fontSize,
            font,
            color: rgb(col.r, col.g, col.b),
            opacity: opts.opacity,
            rotate: degrees(opts.angle),
          });
        }
      }
    } else {
      page.drawText(label, {
        x: Math.max(10, (width - tw * Math.cos((opts.angle * Math.PI) / 180)) / 2),
        y: height / 2,
        size: opts.fontSize,
        font,
        color: rgb(col.r, col.g, col.b),
        opacity: opts.opacity,
        rotate: degrees(opts.angle),
      });
    }
  }
  return doc.save({ useObjectStreams: true });
}

export async function addPageNumbersToPdf(
  bytes: Uint8Array,
  opts: { format: 'n' | 'n-of-t' | 'dash'; position: 'bottom-center' | 'bottom-right' | 'bottom-left' | 'top-right' | 'top-center'; startAt: number; fontSize: number; skipFirst?: boolean },
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const total = pages.length;

  pages.forEach((page, i) => {
    if (opts.skipFirst && i === 0) return;
    const n = opts.startAt + i;
    const text = opts.format === 'n-of-t' ? `Page ${n} of ${opts.startAt + total - 1}` : opts.format === 'dash' ? `- ${n} -` : String(n);
    const { width, height } = page.getSize();
    const tw = font.widthOfTextAtSize(text, opts.fontSize);
    const x = opts.position.includes('left') ? 32 : opts.position.includes('right') ? width - tw - 32 : (width - tw) / 2;
    const y = opts.position.startsWith('top') ? height - 28 : 22;
    page.drawText(text, { x, y, size: opts.fontSize, font, color: rgb(0.25, 0.25, 0.28) });
  });
  return doc.save({ useObjectStreams: true });
}

export async function batesNumberPdfs(
  files: { name: string; bytes: Uint8Array }[],
  opts: { prefix: string; suffix: string; startNum: number; digits: number; position: 'bottom-right' | 'bottom-left' | 'top-right' },
): Promise<Blob> {
  const zip = new JSZip();
  let counter = opts.startNum;
  for (const file of files) {
    const doc = await PDFDocument.load(file.bytes, { ignoreEncryption: true });
    const font = await doc.embedFont(StandardFonts.CourierBold);
    for (const page of doc.getPages()) {
      const label = safeWinAnsi(`${opts.prefix}${String(counter++).padStart(opts.digits, '0')}${opts.suffix}`);
      const { width, height } = page.getSize();
      const tw = font.widthOfTextAtSize(label, 10);
      const x = opts.position === 'bottom-left' ? 28 : width - tw - 28;
      const y = opts.position === 'top-right' ? height - 24 : 20;
      page.drawText(label, { x, y, size: 10, font, color: rgb(0.1, 0.1, 0.12) });
    }
    zip.file(file.name.replace(/\.pdf$/i, '') + '_bates.pdf', await doc.save({ useObjectStreams: true }));
  }
  return zip.generateAsync({ type: 'blob' });
}

export async function addHeadersFootersToPdf(
  bytes: Uint8Array,
  filename: string,
  opts: { hLeft: string; hCenter: string; hRight: string; fLeft: string; fCenter: string; fRight: string; fontSize: number },
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const dateStr = new Date().toLocaleDateString();

  const fill = (tpl: string, p: number) =>
    safeWinAnsi(tpl.replace(/\{page\}/gi, String(p)).replace(/\{total\}/gi, String(pages.length)).replace(/\{date\}/gi, dateStr).replace(/\{filename\}/gi, filename));

  pages.forEach((page, i) => {
    const { width, height } = page.getSize();
    const s = opts.fontSize;
    const draw = (txt: string, align: 'l' | 'c' | 'r', y: number) => {
      if (!txt) return;
      const t = fill(txt, i + 1);
      const tw = font.widthOfTextAtSize(t, s);
      const x = align === 'l' ? 30 : align === 'r' ? width - tw - 30 : (width - tw) / 2;
      page.drawText(t, { x, y, size: s, font, color: rgb(0.32, 0.32, 0.36) });
    };
    draw(opts.hLeft, 'l', height - 26);
    draw(opts.hCenter, 'c', height - 26);
    draw(opts.hRight, 'r', height - 26);
    draw(opts.fLeft, 'l', 18);
    draw(opts.fCenter, 'c', 18);
    draw(opts.fRight, 'r', 18);
  });
  return doc.save({ useObjectStreams: true });
}

export async function flattenPdfDoc(bytes: Uint8Array, rasterize = false): Promise<Uint8Array> {
  if (!rasterize) {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    try {
      doc.getForm().flatten();
    } catch {
      // No form fields present
    }
    return doc.save({ useObjectStreams: true });
  }
  const pdf = await loadPdfDocument(bytes);
  const out = await PDFDocument.create();
  for (let i = 1; i <= pdf.numPages; i++) {
    const { canvas, baseWidth, baseHeight } = await renderPdfPageToCanvas(pdf, i, { scale: 1.75, background: '#ffffff' });
    const emb = await out.embedJpg(await canvasToJpegBytes(canvas, 0.9));
    out.addPage([baseWidth, baseHeight]).drawImage(emb, { x: 0, y: 0, width: baseWidth, height: baseHeight });
  }
  await pdf.destroy();
  return out.save({ useObjectStreams: true });
}

export async function transformPdfColours(
  bytes: Uint8Array,
  preset: 'invert' | 'sepia' | 'grayscale' | 'high-contrast',
): Promise<Uint8Array> {
  const pdf = await loadPdfDocument(bytes);
  const out = await PDFDocument.create();
  for (let i = 1; i <= pdf.numPages; i++) {
    const { canvas, baseWidth, baseHeight } = await renderPdfPageToCanvas(pdf, i, { scale: 1.6, background: '#ffffff' });
    const ctx = canvas.getContext('2d')!;
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = imgData.data;
    for (let j = 0; j < d.length; j += 4) {
      const r = d[j], g = d[j + 1], b = d[j + 2];
      if (preset === 'invert') {
        d[j] = 255 - r; d[j + 1] = 255 - g; d[j + 2] = 255 - b;
      } else if (preset === 'grayscale') {
        const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
        d[j] = d[j + 1] = d[j + 2] = lum;
      } else if (preset === 'sepia') {
        d[j] = Math.min(255, 0.393 * r + 0.769 * g + 0.189 * b);
        d[j + 1] = Math.min(255, 0.349 * r + 0.686 * g + 0.168 * b);
        d[j + 2] = Math.min(255, 0.272 * r + 0.534 * g + 0.131 * b);
      } else {
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const v = lum > 145 ? 255 : 0;
        d[j] = d[j + 1] = d[j + 2] = v;
      }
    }
    ctx.putImageData(imgData, 0, 0);
    const emb = await out.embedJpg(await canvasToJpegBytes(canvas, 0.88));
    out.addPage([baseWidth, baseHeight]).drawImage(emb, { x: 0, y: 0, width: baseWidth, height: baseHeight });
  }
  await pdf.destroy();
  return out.save({ useObjectStreams: true });
}

/* ===================== 6. AcroForm Read / Fill & Metadata Read / Edit ===================== */

export interface PdfFormFieldInfo {
  name: string;
  type: 'text' | 'checkbox' | 'dropdown' | 'other';
  value: string | boolean;
  options?: string[];
}

export async function readPdfFormFields(bytes: Uint8Array): Promise<PdfFormFieldInfo[]> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const form = doc.getForm();
  return form.getFields().map((field) => {
    const name = field.getName();
    const ctor = field.constructor.name;
    if (ctor.includes('TextField')) {
      return { name, type: 'text', value: (field as ReturnType<typeof form.getTextField>).getText() || '' };
    }
    if (ctor.includes('CheckBox')) {
      return { name, type: 'checkbox', value: (field as ReturnType<typeof form.getCheckBox>).isChecked() };
    }
    if (ctor.includes('Dropdown')) {
      const dd = field as ReturnType<typeof form.getDropdown>;
      return { name, type: 'dropdown', value: dd.getSelected()[0] || '', options: dd.getOptions() };
    }
    return { name, type: 'other', value: '' };
  });
}

export async function fillPdfFormFields(bytes: Uint8Array, values: Record<string, string | boolean>, flatten = true): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const form = doc.getForm();
  for (const field of form.getFields()) {
    const name = field.getName();
    if (!(name in values)) continue;
    const val = values[name];
    try {
      if (field.constructor.name.includes('TextField')) {
        (field as ReturnType<typeof form.getTextField>).setText(String(val));
      } else if (field.constructor.name.includes('CheckBox')) {
        const cb = field as ReturnType<typeof form.getCheckBox>;
        if (val) cb.check(); else cb.uncheck();
      } else if (field.constructor.name.includes('Dropdown')) {
        (field as ReturnType<typeof form.getDropdown>).select(String(val));
      }
    } catch {
      // skip readonly field
    }
  }
  if (flatten) form.flatten();
  return doc.save({ useObjectStreams: true });
}

export interface PdfMetadataInfo {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
}

export async function readPdfMetadata(bytes: Uint8Array): Promise<PdfMetadataInfo> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  return {
    title: doc.getTitle() || '',
    author: doc.getAuthor() || '',
    subject: doc.getSubject() || '',
    keywords: doc.getKeywords() || '',
    creator: doc.getCreator() || '',
    producer: doc.getProducer() || '',
  };
}

export async function writePdfMetadata(bytes: Uint8Array, meta: PdfMetadataInfo): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  doc.setTitle(meta.title);
  doc.setAuthor(meta.author);
  doc.setSubject(meta.subject);
  doc.setKeywords(meta.keywords.split(',').map((s) => s.trim()).filter(Boolean));
  doc.setCreator(meta.creator);
  doc.setProducer(meta.producer);
  return doc.save({ useObjectStreams: true });
}

/* ===================== 7. Converters (PDF -> Word, Excel, PPTX, HTML, TIFF, EPUB, CSV, Text, Images) ===================== */

export async function extractFullPdfText(bytes: Uint8Array): Promise<{ pages: { pageNumber: number; text: string }[]; fullText: string }> {
  const pdf = await loadPdfDocument(bytes);
  const pages: { pageNumber: number; text: string }[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const tc = await page.getTextContent();
    // Group items roughly by Y line
    const lines = new Map<number, { x: number; s: string }[]>();
    for (const item of tc.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const y = Math.round(item.transform[5] / 4) * 4;
      const arr = lines.get(y) ?? [];
      arr.push({ x: item.transform[4], s: item.str });
      lines.set(y, arr);
    }
    const text = Array.from(lines.entries())
      .sort((a, b) => b[0] - a[0])
      .map(([, items]) => items.sort((a, b) => a.x - b.x).map((it) => it.s).join(' '))
      .join('\n');
    pages.push({ pageNumber: i, text });
  }
  await pdf.destroy();
  return {
    pages,
    fullText: pages.map((p) => `--- Page ${p.pageNumber} ---\n${p.text}`).join('\n\n'),
  };
}

export async function extractPdfTableRows(bytes: Uint8Array): Promise<string[][][]> {
  const pdf = await loadPdfDocument(bytes);
  const allSheets: string[][][] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const tc = await page.getTextContent();
    const lines = new Map<number, { x: number; s: string }[]>();
    for (const item of tc.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const y = Math.round(item.transform[5] / 5) * 5;
      const arr = lines.get(y) ?? [];
      arr.push({ x: item.transform[4], s: item.str.trim() });
      lines.set(y, arr);
    }
    const rows = Array.from(lines.entries())
      .sort((a, b) => b[0] - a[0])
      .map(([, items]) => items.sort((a, b) => a.x - b.x).map((it) => it.s));
    allSheets.push(rows);
  }
  await pdf.destroy();
  return allSheets;
}

export async function pdfToWordDocx(bytes: Uint8Array, title: string): Promise<Uint8Array> {
  const { pages } = await extractFullPdfText(bytes);
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = pages
    .map((p) => {
      const paras = p.text
        .split('\n')
        .filter((l) => l.trim())
        .map((l) => `<p>${esc(l)}</p>`)
        .join('');
      return `<h2>Page ${p.pageNumber}</h2>${paras || '<p></p>'}`;
    })
    .join('<hr/>');
  return exportHtmlToDocx(html, title);
}

export async function pdfToExcelXlsx(bytes: Uint8Array): Promise<Uint8Array> {
  const sheets = await extractPdfTableRows(bytes);
  const wb = XLSX.utils.book_new();
  sheets.forEach((rows, idx) => {
    const ws = XLSX.utils.aoa_to_sheet(rows.length ? rows : [['']]);
    XLSX.utils.book_append_sheet(wb, ws, `Page ${idx + 1}`);
  });
  return new Uint8Array(XLSX.write(wb, { bookType: 'xlsx', type: 'array' }));
}

export async function pdfToCsvString(bytes: Uint8Array): Promise<string> {
  const sheets = await extractPdfTableRows(bytes);
  const merged = sheets.flatMap((rows, idx) => (idx === 0 ? rows : [[`--- Page ${idx + 1} ---`], ...rows]));
  const ws = XLSX.utils.aoa_to_sheet(merged);
  return XLSX.utils.sheet_to_csv(ws);
}

export async function pdfToPptxBytes(bytes: Uint8Array): Promise<Uint8Array> {
  const pdf = await loadPdfDocument(bytes);
  const slides: { jpegBytes: Uint8Array; widthPx: number; heightPx: number }[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const { canvas, width, height } = await renderPdfPageToCanvas(pdf, i, { scale: 1.75, background: '#ffffff' });
    slides.push({ jpegBytes: await canvasToJpegBytes(canvas, 0.88), widthPx: width, heightPx: height });
  }
  await pdf.destroy();
  return buildPptxFromImages(slides);
}

export async function pdfToHtmlDocument(bytes: Uint8Array, title: string, mode: 'semantic' | 'exact'): Promise<string> {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  if (mode === 'semantic') {
    const { pages } = await extractFullPdfText(bytes);
    const body = pages
      .map((p) => `<section style="margin-bottom:32px;"><h2 style="color:#0f766e;">Page ${p.pageNumber}</h2>${p.text.split('\n').map((l) => `<p>${esc(l)}</p>`).join('')}</section>`)
      .join('');
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{max-width:820px;margin:40px auto;padding:0 24px;font-family:system-ui,sans-serif;line-height:1.6;}</style></head><body>${body}</body></html>`;
  }
  const pdf = await loadPdfDocument(bytes);
  const imgs: string[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const { canvas } = await renderPdfPageToCanvas(pdf, i, { scale: 1.5, background: '#ffffff' });
    imgs.push(`<img src="${canvas.toDataURL('image/jpeg', 0.86)}" alt="Page ${i}" style="display:block;max-width:100%;margin:0 auto 24px;box-shadow:0 4px 16px rgba(0,0,0,.1);border-radius:4px;"/>`);
  }
  await pdf.destroy();
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{background:#f4f4f5;padding:32px 16px;}</style></head><body>${imgs.join('')}</body></html>`;
}

export async function pdfToTiffBytes(bytes: Uint8Array, scale = 1.5): Promise<Uint8Array> {
  const pdf = await loadPdfDocument(bytes);
  const canvases: HTMLCanvasElement[] = [];
  for (let i = 1; i <= Math.min(pdf.numPages, 20); i++) {
    const { canvas } = await renderPdfPageToCanvas(pdf, i, { scale, background: '#ffffff' });
    canvases.push(canvas);
  }
  await pdf.destroy();
  return encodeCanvasesToMultiPageTiff(canvases, Math.round(scale * 72));
}

export async function pdfToEpubBytes(bytes: Uint8Array, title: string): Promise<Uint8Array> {
  const { pages } = await extractFullPdfText(bytes);
  return buildEpubFromPages(
    title,
    pages.map((p) => ({ heading: `Page ${p.pageNumber}`, text: p.text })),
  );
}

export async function extractEmbeddedImagesFromPdf(bytes: Uint8Array): Promise<{ filename: string; blob: Blob; dataUrl: string }[]> {
  const pdf = await loadPdfDocument(bytes);
  const results: { filename: string; blob: Blob; dataUrl: string }[] = [];
  const seen = new Set<string>();

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const ops = await page.getOperatorList();
    for (let i = 0; i < ops.fnArray.length; i++) {
      const fn = ops.fnArray[i];
      if (fn === pdfjsLib.OPS.paintImageXObject || fn === pdfjsLib.OPS.paintInlineImageXObject) {
        try {
          const arg = ops.argsArray[i][0];
          const obj = typeof arg === 'string'
            ? await new Promise<unknown>((res) => page.objs.get(arg, (v: unknown) => res(v)))
            : arg;
          const imgObj = obj as { width?: number; height?: number; data?: Uint8ClampedArray; bitmap?: ImageBitmap; kind?: number } | null;
          if (!imgObj || !imgObj.width || !imgObj.height) continue;
          const key = `${p}-${imgObj.width}x${imgObj.height}-${i}`;
          if (seen.has(key)) continue;
          seen.add(key);

          const canvas = document.createElement('canvas');
          canvas.width = imgObj.width;
          canvas.height = imgObj.height;
          const ctx = canvas.getContext('2d')!;
          if (imgObj.bitmap) {
            ctx.drawImage(imgObj.bitmap, 0, 0);
          } else if (imgObj.data) {
            const len = imgObj.width * imgObj.height;
            const out = new Uint8ClampedArray(len * 4);
            if (imgObj.data.length === len * 4) {
              out.set(imgObj.data);
            } else if (imgObj.data.length === len * 3) {
              for (let k = 0, m = 0; k < len; k++, m += 3) {
                out[k * 4] = imgObj.data[m];
                out[k * 4 + 1] = imgObj.data[m + 1];
                out[k * 4 + 2] = imgObj.data[m + 2];
                out[k * 4 + 3] = 255;
              }
            } else {
              continue;
            }
            ctx.putImageData(new ImageData(out, imgObj.width, imgObj.height), 0, 0);
          } else {
            continue;
          }
          const blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), 'image/png'));
          results.push({
            filename: `page${p}_img${results.length + 1}.png`,
            blob,
            dataUrl: canvas.toDataURL('image/png'),
          });
        } catch {
          // skip unsupported encoded XObject
        }
      }
    }
  }
  await pdf.destroy();
  return results;
}

/* ===================== 8. Plain Text / CSV / EPUB -> PDF ===================== */

export async function plainTextToPdf(text: string, title = 'Document', fontSize = 11): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pageW = 595.28;
  const pageH = 841.89;
  const margin = 52;
  const maxW = pageW - margin * 2;
  const lineH = fontSize * 1.48;

  const lines: string[] = [];
  for (const para of safeWinAnsi(text).split(/\r?\n/)) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    let cur = '';
    for (const word of para.split(/\s+/)) {
      const test = cur ? `${cur} ${word}` : word;
      if (font.widthOfTextAtSize(test, fontSize) > maxW && cur) {
        lines.push(cur);
        cur = word;
      } else {
        cur = test;
      }
    }
    if (cur) lines.push(cur);
  }

  let page = doc.addPage([pageW, pageH]);
  let y = pageH - margin;
  for (const line of lines) {
    if (y < margin) {
      page = doc.addPage([pageW, pageH]);
      y = pageH - margin;
    }
    if (line) page.drawText(line, { x: margin, y, size: fontSize, font, color: rgb(0.12, 0.12, 0.14) });
    y -= lineH;
  }
  return doc.save({ useObjectStreams: true });
}

export async function epubBytesToHtml(bytes: Uint8Array): Promise<string> {
  const zip = await JSZip.loadAsync(bytes);
  const htmlFiles = Object.keys(zip.files)
    .filter((p) => /\.(xhtml|html|htm)$/i.test(p) && !p.toLowerCase().includes('nav.'))
    .sort();
  if (htmlFiles.length === 0) throw new Error('No chapter HTML/XHTML files found in EPUB.');
  const parser = new DOMParser();
  const sections: string[] = [];
  for (const path of htmlFiles) {
    const raw = await zip.file(path)!.async('string');
    const doc = parser.parseFromString(raw, 'text/html');
    sections.push(`<section style="margin-bottom:28px;">${doc.body?.innerHTML || ''}</section>`);
  }
  return sections.join('\n');
}

/* ===================== 9. Security & Privacy (Encrypt, Unlock, PII Auto-Redact, Fake Redaction Check, Privacy Scan, Repair) ===================== */

export async function encryptPdfWithPassword(bytes: Uint8Array, userPassword: string, ownerPassword?: string): Promise<Uint8Array> {
  if (!userPassword) throw new Error('Enter a password to protect this PDF.');
  return encryptPDF(bytes, userPassword, ownerPassword || userPassword);
}

export async function removePasswordFromPdf(bytes: Uint8Array, password: string): Promise<Uint8Array> {
  // Decrypt safely via pdf.js with supplied password and rebuild clean unencrypted PDF
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const pdf = await pdfjsLib.getDocument({ data: copy, password, isEvalSupported: false }).promise;
  const out = await PDFDocument.create();
  for (let i = 1; i <= pdf.numPages; i++) {
    const { canvas, baseWidth, baseHeight } = await renderPdfPageToCanvas(pdf, i, { scale: 2, background: '#ffffff' });
    const emb = await out.embedJpg(await canvasToJpegBytes(canvas, 0.92));
    out.addPage([baseWidth, baseHeight]).drawImage(emb, { x: 0, y: 0, width: baseWidth, height: baseHeight });
  }
  await pdf.destroy();
  return out.save({ useObjectStreams: true });
}

export interface PiiFinding {
  id: string;
  kind: 'Aadhaar' | 'PAN' | 'Email' | 'Phone' | 'Card' | 'SSN';
  match: string;
  pageNumber: number;
  // Normalized rect on displayed page
  rect?: { x: number; y: number; w: number; h: number };
}

const PII_REGEXES: { kind: PiiFinding['kind']; regex: RegExp }[] = [
  { kind: 'Aadhaar', regex: /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g },
  { kind: 'PAN', regex: /\b[A-Z]{5}\d{4}[A-Z]\b/g },
  { kind: 'Email', regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
  { kind: 'SSN', regex: /\b\d{3}-\d{2}-\d{4}\b/g },
  { kind: 'Card', regex: /\b(?:\d{4}[\s-]?){3}\d{4}\b/g },
  { kind: 'Phone', regex: /(?:\+91[\s-]?)?[6-9]\d{9}\b|\b\+?\d{1,3}[\s-]?\(?\d{3}\)?[\s-]?\d{3}[\s-]?\d{4}\b/g },
];

export async function findPiiInPdf(bytes: Uint8Array): Promise<PiiFinding[]> {
  const pdf = await loadPdfDocument(bytes);
  const findings: PiiFinding[] = [];
  let seq = 0;
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    for (const item of tc.items) {
      if (!('str' in item) || !item.str) continue;
      for (const { kind, regex } of PII_REGEXES) {
        regex.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = regex.exec(item.str)) !== null) {
          const x = item.transform[4] / vp.width;
          const h = Math.max(0.015, (item.height || 10) / vp.height);
          const y = 1 - item.transform[5] / vp.height - h * 0.9;
          const w = Math.max(0.04, (item.width || 40) / vp.width);
          findings.push({
            id: `pii_${seq++}`,
            kind,
            match: m[0],
            pageNumber: p,
            rect: { x: Math.max(0, x - 0.004), y: Math.max(0, y - 0.003), w: Math.min(1, w + 0.008), h: Math.min(1, h + 0.006) },
          });
        }
      }
    }
  }
  await pdf.destroy();
  return findings;
}

export async function permanentlyRedactBoxes(
  bytes: Uint8Array,
  boxesByPage: Map<number, { x: number; y: number; w: number; h: number }[]>,
): Promise<Uint8Array> {
  const pdf = await loadPdfDocument(bytes);
  const out = await PDFDocument.create();
  for (let p = 1; p <= pdf.numPages; p++) {
    const boxes = boxesByPage.get(p) ?? [];
    const { canvas, baseWidth, baseHeight } = await renderPdfPageToCanvas(pdf, p, { scale: 2, background: '#ffffff' });
    if (boxes.length > 0) {
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#000000';
      for (const b of boxes) {
        ctx.fillRect(b.x * canvas.width, b.y * canvas.height, b.w * canvas.width, b.h * canvas.height);
      }
    }
    const emb = await out.embedPng(await canvasToPngBytes(canvas));
    out.addPage([baseWidth, baseHeight]).drawImage(emb, { x: 0, y: 0, width: baseWidth, height: baseHeight });
  }
  await pdf.destroy();
  return out.save({ useObjectStreams: true });
}

export async function checkFakeRedactions(bytes: Uint8Array): Promise<{ pageCount: number; suspiciousPages: { page: number; darkRects: number; textCount: number }[]; note: string }> {
  const pdf = await loadPdfDocument(bytes);
  const suspicious: { page: number; darkRects: number; textCount: number }[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    const textCount = tc.items.filter((i) => 'str' in i && i.str.trim().length > 0).length;
    const ops = await page.getOperatorList();
    let darkRects = 0;
    let fillIsBlack = false;
    for (let i = 0; i < ops.fnArray.length; i++) {
      const fn = ops.fnArray[i];
      if (fn === pdfjsLib.OPS.setFillRGBColor) {
        const args = ops.argsArray[i];
        const r = Number(args[0]), g = Number(args[1]), b = Number(args[2]);
        fillIsBlack = (r < 0.15 && g < 0.15 && b < 0.15) || (String(args[0]).startsWith('#0'));
      } else if (fn === pdfjsLib.OPS.fill && fillIsBlack) {
        darkRects++;
      }
    }
    if (darkRects > 0 && textCount > 0) suspicious.push({ page: p, darkRects, textCount });
  }
  await pdf.destroy();

  return {
    pageCount: pdf.numPages,
    suspiciousPages: suspicious,
    note:
      suspicious.length > 0
        ? 'Warning: These pages contain dark vector fills alongside selectable text. Re-redact and flatten with Redact PDF to burn them out permanently.'
        : 'No obvious dark-overlay rectangles sitting over selectable text were found.',
  };
}

export interface PrivacyScanReport {
  piiFindings: PiiFinding[];
  metadata: PdfMetadataInfo;
  hasJavaScript: boolean;
  hasEmbeddedFiles: boolean;
  riskLevel: 'Low' | 'Medium' | 'High';
}

export async function scanPrivacyRisks(bytes: Uint8Array): Promise<PrivacyScanReport> {
  const [piiFindings, metadata] = await Promise.all([findPiiInPdf(bytes), readPdfMetadata(bytes)]);
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  let hasJavaScript = false;
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFDict && (obj.has(PDFName.of('JS')) || obj.get(PDFName.of('S'))?.toString() === '/JavaScript')) {
      hasJavaScript = true;
      break;
    }
  }
  const hasEmbeddedFiles = doc.catalog.has(PDFName.of('Names'));
  const riskScore = piiFindings.length * 2 + (hasJavaScript ? 4 : 0) + (metadata.author ? 1 : 0) + (hasEmbeddedFiles ? 2 : 0);
  return {
    piiFindings,
    metadata,
    hasJavaScript,
    hasEmbeddedFiles,
    riskLevel: riskScore >= 5 ? 'High' : riskScore >= 2 ? 'Medium' : 'Low',
  };
}

export async function repairPdfBytes(bytes: Uint8Array): Promise<{ bytes: Uint8Array; method: string }> {
  // Step 1: locate %PDF- header if junk bytes precede it
  let start = 0;
  for (let i = 0; i < Math.min(bytes.length - 5, 2048); i++) {
    if (bytes[i] === 0x25 && bytes[i + 1] === 0x50 && bytes[i + 2] === 0x44 && bytes[i + 3] === 0x46) {
      start = i;
      break;
    }
  }
  const sliced = start > 0 ? bytes.subarray(start) : bytes;

  // Step 2: try lenient pdf-lib rebuild
  try {
    const src = await PDFDocument.load(sliced, { ignoreEncryption: true, throwOnInvalidObject: false });
    const out = await PDFDocument.create();
    const copied = await out.copyPages(src, src.getPageIndices());
    copied.forEach((p) => out.addPage(p));
    return {
      bytes: await out.save({ useObjectStreams: true }),
      method: start > 0 ? `Stripped ${start} corrupt header bytes & rebuilt cross-reference table` : 'Rebuilt PDF structure & cross-reference table via pdf-lib',
    };
  } catch {
    // Step 3: fallback via pdf.js raster recovery
    const pdf = await loadPdfDocument(sliced);
    const out = await PDFDocument.create();
    for (let i = 1; i <= pdf.numPages; i++) {
      const { canvas, baseWidth, baseHeight } = await renderPdfPageToCanvas(pdf, i, { scale: 1.75, background: '#ffffff' });
      const emb = await out.embedJpg(await canvasToJpegBytes(canvas, 0.9));
      out.addPage([baseWidth, baseHeight]).drawImage(emb, { x: 0, y: 0, width: baseWidth, height: baseHeight });
    }
    await pdf.destroy();
    return { bytes: await out.save({ useObjectStreams: true }), method: 'Recovered rendered pages via pdf.js fallback engine' };
  }
}

/* ===================== 10. Local AI Summarizer & Q&A Citation Engine ===================== */

const STOPWORDS = new Set(['the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her', 'was', 'one', 'our', 'out', 'has', 'have', 'been', 'this', 'that', 'with', 'from', 'they', 'will', 'would', 'there', 'their', 'what', 'about', 'which', 'when', 'make', 'like', 'time', 'just', 'know', 'take', 'into', 'your', 'some', 'could', 'them', 'other', 'than', 'then', 'only', 'also', 'more', 'very', 'page', 'pdf']);

export function summarizeTextExtractive(text: string, sentenceCount = 5): { summary: string; bullets: string[]; keywords: string[]; wordCount: number; readMins: number } {
  const words = text.toLowerCase().match(/[a-z]{3,}/g) ?? [];
  const freq = new Map<string, number>();
  for (const w of words) {
    if (!STOPWORDS.has(w)) freq.set(w, (freq.get(w) ?? 0) + 1);
  }
  const keywords = Array.from(freq.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([w]) => w);

  const sentences = text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 28 && s.length < 340);

  const scored = sentences.map((s, idx) => {
    const sw = s.toLowerCase().match(/[a-z]{3,}/g) ?? [];
    const score = sw.reduce((sum, w) => sum + (freq.get(w) ?? 0), 0) / Math.max(4, sw.length) + (idx < 3 ? 0.6 : 0);
    return { s, idx, score };
  });

  const top = scored
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.min(sentenceCount, sentences.length))
    .sort((a, b) => a.idx - b.idx)
    .map((x) => x.s);

  return {
    summary: top.join(' ') || text.slice(0, 400),
    bullets: top,
    keywords,
    wordCount: words.length,
    readMins: Math.max(1, Math.round(words.length / 220)),
  };
}

export function answerQuestionLocal(pages: { pageNumber: number; text: string }[], question: string): { answer: string; citations: { page: number; snippet: string }[] } {
  const qWords = (question.toLowerCase().match(/[a-z0-9]{2,}/g) ?? []).filter((w) => !STOPWORDS.has(w));
  if (qWords.length === 0) {
    return { answer: 'Try asking a specific question with keywords from your document.', citations: [] };
  }

  const hits: { page: number; snippet: string; score: number }[] = [];
  for (const p of pages) {
    const chunks = p.text.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/).filter((s) => s.trim().length > 12);
    for (const ch of chunks) {
      const lower = ch.toLowerCase();
      let score = 0;
      for (const qw of qWords) {
        if (lower.includes(qw)) score += lower.split(qw).length - 1;
      }
      if (score > 0) hits.push({ page: p.pageNumber, snippet: ch.trim(), score });
    }
  }

  hits.sort((a, b) => b.score - a.score);
  const top = hits.slice(0, 4);
  if (top.length === 0) {
    return {
      answer: `I couldn't find an exact local match for "${question}" in the selectable text. If this PDF is scanned, run Searchable PDF (OCR) first!`,
      citations: [],
    };
  }
  return {
    answer: top.map((h) => h.snippet).join(' '),
    citations: top.map((h) => ({ page: h.page, snippet: h.snippet })),
  };
}
