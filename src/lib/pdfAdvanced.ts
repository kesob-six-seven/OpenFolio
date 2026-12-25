import {
  PDFCheckBox,
  PDFDict,
  PDFDocument,
  PDFDropdown,
  PDFField,
  PDFName,
  PDFOptionList,
  PDFRadioGroup,
  PDFRef,
  PDFStream,
  PDFTextField,
  StandardFonts,
  TextAlignment,
  degrees,
  rgb,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib';
import { encryptPDF } from '@pdfsmaller/pdf-encrypt-lite';
import JSZip from 'jszip';
import * as pdfjsLib from 'pdfjs-dist';
import { loadPdfDocument, renderPdfPageToCanvas } from './pdfEngine';
import { parsePageRange } from './pdfTools';
import { hexToRgbNorm, uniqueName } from './format';
import { TiffWriter, buildEpubFromPages, buildPptxFromImages } from './cryptoAndDiff';
import { exportHtmlToDocx, tableRowsToXlsx, toCsv } from './officeEngine';
import { decryptPdf, isPdfEncrypted, openPdf } from './pdfLoad';
import { getTextLines } from './pdfLines';
import { findPiiInPdf, type PiiFinding } from './pii';
import { addTextPages, drawTextLine, drawUpright, getVisualFrame, measureText, wrapText, applyMatrix } from './pdfText';

export { findPiiInPdf, type PiiFinding } from './pii';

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

function hasAttachments(doc: PDFDocument): boolean {
  const names = doc.catalog.lookup(PDFName.of('Names'));
  return names instanceof PDFDict && names.has(PDFName.of('EmbeddedFiles'));
}

/** Page list for tools where a blank range means "all pages" */
function pagesOrAll(rangeStr: string | undefined, total: number): number[] {
  return rangeStr?.trim() ? parsePageRange(rangeStr, total) : Array.from({ length: total }, (_, i) => i + 1);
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
  const doc = await openPdf(bytes);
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
  const hasEmbeddedFiles = hasAttachments(doc);

  const recommendations: string[] = [];
  if (estimatedImageBytes > bytes.byteLength * 0.45) {
    recommendations.push('Images dominate this file. Use Compress PDF (Balanced or Maximum JPEG) for the largest reduction.');
  }
  if (estimatedFontBytes > 300_000) {
    recommendations.push('Embedded fonts add noticeable size. Re-saving structurally or rasterizing scanned documents will trim unused assets.');
  }
  if (hasEmbeddedFiles) {
    recommendations.push('Contains embedded attachments, which are stored inside the PDF and add to its size.');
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
  const docs = await Promise.all(files.map((b) => openPdf(b)));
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
  const src = await openPdf(bytes);
  const total = src.getPageCount();
  const pageNums = pagesOrAll(rangeStr, total);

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
  const src = await openPdf(bytes);
  const needle = phrase.trim().replace(/\s+/g, ' ').toLowerCase();
  const groups: number[][] = [];
  let current: number[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const txt = (await getTextLines(page)).map((l) => l.text).join(' ').replace(/\s+/g, ' ').toLowerCase();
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
  const src = await openPdf(bytes);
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
  // Pages before the first bookmark (cover, contents…) must not get lost
  if (starts[0].pageIndex > 0) starts.unshift({ title: 'Front matter', pageIndex: 0 });
  // Bookmarks that point at the same page belong to the same part
  for (let i = starts.length - 1; i > 0; i--) {
    if (starts[i].pageIndex === starts[i - 1].pageIndex) starts.splice(i, 1);
  }
  const zip = new JSZip();
  const chapters: string[] = [];
  for (let i = 0; i < starts.length; i++) {
    const from = starts[i].pageIndex;
    const to = i < starts.length - 1 ? starts[i + 1].pageIndex : total;
    const idxs = Array.from({ length: to - from }, (_, k) => from + k).filter((x) => x < total);
    if (idxs.length === 0) continue;
    const part = await PDFDocument.create();
    const copied = await part.copyPages(src, idxs);
    copied.forEach((p) => part.addPage(p));
    const safeTitle = starts[i].title.replace(/[^\p{L}\p{M}\p{N}_\- ]+/gu, '').trim().slice(0, 40) || `section_${i + 1}`;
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
  const src = await openPdf(bytes);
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
  const src = await openPdf(bytes);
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
  const src = await openPdf(bytes);
  const total = src.getPageCount();
  if (!rangeStr.trim()) throw new Error(`Enter the pages to ${mode}, e.g. 1-3, 5.`);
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
  const doc = await openPdf(bytes);
  const total = doc.getPageCount();
  const target = new Set(pagesOrAll(rangeStr, total).map((n) => n - 1));
  doc.getPages().forEach((page, i) => {
    if (target.has(i)) {
      page.setRotation(degrees((((page.getRotation().angle + angleDeg) % 360) + 360) % 360));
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

interface CropMargins { top: number; right: number; bottom: number; left: number }

/**
 * Embeds pages as the reader sees them (page rotation and crop box applied), optionally trimmed.
 * Pages without any content have `emb: null`.
 */
async function embedDisplayedPages(out: PDFDocument, src: PDFDocument, crop: CropMargins = { top: 0, right: 0, bottom: 0, left: 0 }) {
  bakeFormFields(src);
  const items = src.getPages().map((page) => {
    const frame = getVisualFrame(page);
    const width = frame.width - crop.left - crop.right;
    const height = frame.height - crop.top - crop.bottom;
    if (width < 10 || height < 10) throw new Error('The crop margins are larger than the page.');
    const [a, b, c, d, e, f] = frame.fromPdf;
    return {
      page, width, height,
      box: visualRectToPdf(page, crop.left, crop.bottom, width, height),
      matrix: [a, b, c, d, e - crop.left, f - crop.bottom] as [number, number, number, number, number, number],
    };
  });
  const filled = items.filter((it) => it.page.node.Contents());
  const embedded = filled.length
    ? await out.embedPages(
        filled.map((it) => it.page),
        filled.map(({ box }) => ({ left: box.x, bottom: box.y, right: box.x + box.width, top: box.y + box.height })),
        filled.map((it) => it.matrix),
      )
    : [];
  return items.map((it) => ({ width: it.width, height: it.height, emb: embedded[filled.indexOf(it)] ?? null }));
}

function visualRectToPdf(page: PDFPage, x: number, y: number, width: number, height: number) {
  const { toPdf } = getVisualFrame(page);
  const p1 = applyMatrix(toPdf, x, y);
  const p2 = applyMatrix(toPdf, x + width, y + height);
  return { x: Math.min(p1.x, p2.x), y: Math.min(p1.y, p2.y), width: Math.abs(p2.x - p1.x), height: Math.abs(p2.y - p1.y) };
}

/** Form answers live in annotations, which are lost when a page is embedded, so draw them into the page. */
/** Draws form answers into the pages and removes the fields */
function flattenForm(doc: PDFDocument): void {
  doc.getForm().flatten();
  // pdf-lib leaves references to the removed fields behind, which strict readers report as damage
  for (const page of doc.getPages()) {
    const annots = page.node.Annots();
    if (!annots) continue;
    for (let i = annots.size() - 1; i >= 0; i--) {
      if (!doc.context.lookup(annots.get(i))) annots.remove(i);
    }
  }
}

function bakeFormFields(doc: PDFDocument): boolean {
  if (!doc.catalog.AcroForm()) return true;
  try {
    flattenForm(doc);
    return true;
  } catch {
    return false;
  }
}

export async function createNUpPdf(bytes: Uint8Array, perSheet: 2 | 4 | 6 | 9 | 16, landscape = true): Promise<Uint8Array> {
  const src = await openPdf(bytes);
  const total = src.getPageCount();
  const out = await PDFDocument.create();
  const [cols, rows] = perSheet === 2 ? [2, 1] : perSheet === 4 ? [2, 2] : perSheet === 6 ? [3, 2] : perSheet === 9 ? [3, 3] : [4, 4];
  const sheetW = landscape ? 841.89 : 595.28;
  const sheetH = landscape ? 595.28 : 841.89;
  const margin = 18;
  const gap = 10;
  const cellW = (sheetW - margin * 2 - gap * (cols - 1)) / cols;
  const cellH = (sheetH - margin * 2 - gap * (rows - 1)) / rows;

  const embeddedPages = await embedDisplayedPages(out, src);
  for (let i = 0; i < total; i += perSheet) {
    const sheet = out.addPage([sheetW, sheetH]);
    for (let slot = 0; slot < perSheet && i + slot < total; slot++) {
      const { emb, width, height } = embeddedPages[i + slot];
      const r = Math.floor(slot / cols);
      const c = slot % cols;
      const scale = Math.min(cellW / width, cellH / height);
      const dw = width * scale;
      const dh = height * scale;
      const x = margin + c * (cellW + gap) + (cellW - dw) / 2;
      const y = sheetH - margin - (r + 1) * cellH - r * gap + (cellH - dh) / 2;
      if (emb) sheet.drawPage(emb, { x, y, xScale: scale, yScale: scale });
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
  const src = await openPdf(bytes);
  if (targetSize === 'keep') {
    for (const page of src.getPages()) {
      const { width, height } = getVisualFrame(page);
      const cw = width - margins.left - margins.right;
      const ch = height - margins.top - margins.bottom;
      if (cw < 10 || ch < 10) throw new Error('The crop margins are larger than the page.');
      const box = visualRectToPdf(page, margins.left, margins.bottom, cw, ch);
      for (const key of ['TrimBox', 'BleedBox', 'ArtBox']) page.node.delete(PDFName.of(key));
      page.setMediaBox(box.x, box.y, box.width, box.height);
      page.setCropBox(box.x, box.y, box.width, box.height);
    }
    return src.save({ useObjectStreams: true });
  }

  const sizes: Record<string, [number, number]> = {
    a4: [595.28, 841.89],
    letter: [612, 792],
    legal: [612, 1008],
    a5: [419.53, 595.28],
  };
  const out = await PDFDocument.create();
  for (const { emb, width, height } of await embedDisplayedPages(out, src, margins)) {
    const [short, long] = sizes[targetSize];
    const [tw, th] = width > height ? [long, short] : [short, long];
    const scale = Math.min(tw / width, th / height);
    const page = out.addPage([tw, th]);
    if (emb) page.drawPage(emb, { x: (tw - width * scale) / 2, y: (th - height * scale) / 2, xScale: scale, yScale: scale });
  }
  return out.save({ useObjectStreams: true });
}

export async function bundleFilesToZip(files: { name: string; bytes: Uint8Array }[]): Promise<Blob> {
  const zip = new JSZip();
  const used = new Set<string>();
  for (const f of files) zip.file(uniqueName(used, f.name), f.bytes);
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 9 } });
}

/* ===================== 5. Watermark, Page Numbers, Bates, Headers/Footers, Flatten, Invert ===================== */

export async function addWatermarkToPdf(
  bytes: Uint8Array,
  opts: { text: string; opacity: number; angle: number; fontSize: number; color: string; tile?: boolean },
): Promise<Uint8Array> {
  const doc = await openPdf(bytes);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const col = hexToRgbNorm(opts.color);
  const label = opts.text.trim() || 'CONFIDENTIAL';
  const rad = (opts.angle * Math.PI) / 180;
  const style = { font, color: rgb(col.r, col.g, col.b), opacity: opts.opacity, angle: opts.angle };

  for (const page of doc.getPages()) {
    await drawUpright(page, async ({ width, height }) => {
      let size = opts.fontSize;
      let tw = measureText(font, label, size);
      if (opts.tile) {
        for (let y = 60; y < height; y += 170) {
          for (let x = 20; x < width; x += Math.max(180, tw + 80)) await drawTextLine(page, label, { ...style, size, x, y });
        }
        return;
      }
      // Long text is scaled down so that it is never cut off at the page edge
      const room = 0.95 * Math.min(width / Math.max(0.001, Math.abs(Math.cos(rad))), height / Math.max(0.001, Math.abs(Math.sin(rad))));
      if (tw > room) {
        size *= room / tw;
        tw = room;
      }
      const up = size * 0.35;
      await drawTextLine(page, label, {
        ...style,
        size,
        x: width / 2 - (tw / 2) * Math.cos(rad) + up * Math.sin(rad),
        y: height / 2 - (tw / 2) * Math.sin(rad) - up * Math.cos(rad),
      });
    });
  }
  return doc.save({ useObjectStreams: true });
}

export async function addPageNumbersToPdf(
  bytes: Uint8Array,
  opts: { format: 'n' | 'n-of-t' | 'dash'; position: 'bottom-center' | 'bottom-right' | 'bottom-left' | 'top-right' | 'top-center'; startAt: number; fontSize: number; skipFirst?: boolean },
): Promise<Uint8Array> {
  const doc = await openPdf(bytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const total = pages.length;

  for (const [i, page] of pages.entries()) {
    if (opts.skipFirst && i === 0) continue;
    const n = opts.startAt + i;
    const text = opts.format === 'n-of-t' ? `Page ${n} of ${opts.startAt + total - 1}` : opts.format === 'dash' ? `- ${n} -` : String(n);
    await drawUpright(page, ({ width, height }) => {
      const tw = font.widthOfTextAtSize(text, opts.fontSize);
      const x = opts.position.includes('left') ? 32 : opts.position.includes('right') ? width - tw - 32 : (width - tw) / 2;
      const y = opts.position.startsWith('top') ? height - 28 : 22;
      return drawTextLine(page, text, { x, y, size: opts.fontSize, font, color: rgb(0.25, 0.25, 0.28) });
    });
  }
  return doc.save({ useObjectStreams: true });
}

export async function batesNumberPdfs(
  files: { name: string; bytes: Uint8Array }[],
  opts: { prefix: string; suffix: string; startNum: number; digits: number; position: 'bottom-right' | 'bottom-left' | 'top-right' },
): Promise<Blob> {
  const zip = new JSZip();
  const used = new Set<string>();
  let counter = opts.startNum;
  for (const file of files) {
    const doc = await openPdf(file.bytes);
    const font = await doc.embedFont(StandardFonts.CourierBold);
    for (const page of doc.getPages()) {
      const label = `${opts.prefix}${String(counter++).padStart(opts.digits, '0')}${opts.suffix}`;
      await drawUpright(page, ({ width, height }) => {
        const tw = measureText(font, label, 10);
        const x = opts.position === 'bottom-left' ? 28 : width - tw - 28;
        const y = opts.position === 'top-right' ? height - 24 : 20;
        return drawTextLine(page, label, { x, y, size: 10, font, color: rgb(0.1, 0.1, 0.12) });
      });
    }
    zip.file(uniqueName(used, `${file.name.replace(/\.pdf$/i, '')}_bates.pdf`), await doc.save({ useObjectStreams: true }));
  }
  return zip.generateAsync({ type: 'blob' });
}

export async function addHeadersFootersToPdf(
  bytes: Uint8Array,
  filename: string,
  opts: { hLeft: string; hCenter: string; hRight: string; fLeft: string; fCenter: string; fRight: string; fontSize: number },
): Promise<Uint8Array> {
  const doc = await openPdf(bytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const dateStr = new Date().toLocaleDateString();

  const fill = (tpl: string, p: number) =>
    tpl.replace(/\{page\}/gi, String(p)).replace(/\{total\}/gi, String(pages.length)).replace(/\{date\}/gi, dateStr).replace(/\{filename\}/gi, () => filename);

  for (const [i, page] of pages.entries()) {
    await drawUpright(page, async ({ width, height }) => {
      const s = opts.fontSize;
      const draw = async (txt: string, align: 'l' | 'c' | 'r', y: number) => {
        if (!txt) return;
        const t = fill(txt, i + 1);
        const tw = measureText(font, t, s);
        const x = align === 'l' ? 30 : align === 'r' ? width - tw - 30 : (width - tw) / 2;
        await drawTextLine(page, t, { x, y, size: s, font, color: rgb(0.32, 0.32, 0.36) });
      };
      await draw(opts.hLeft, 'l', height - 26);
      await draw(opts.hCenter, 'c', height - 26);
      await draw(opts.hRight, 'r', height - 26);
      await draw(opts.fLeft, 'l', 18);
      await draw(opts.fCenter, 'c', 18);
      await draw(opts.fRight, 'r', 18);
    });
  }
  return doc.save({ useObjectStreams: true });
}

export async function flattenPdfDoc(bytes: Uint8Array, rasterize = false): Promise<Uint8Array> {
  if (!rasterize) {
    const doc = await openPdf(bytes);
    if (!bakeFormFields(doc)) {
      throw new Error('The form in this PDF could not be flattened. Turn on "Full raster flatten" and try again.');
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
  type: 'text' | 'multiline' | 'checkbox' | 'dropdown';
  value: string | boolean;
  options?: string[];
}

function describeField(field: PDFField): PdfFormFieldInfo | null {
  const name = field.getName();
  if (field instanceof PDFTextField) {
    return { name, type: field.isMultiline() ? 'multiline' : 'text', value: field.getText() ?? '' };
  }
  if (field instanceof PDFCheckBox) return { name, type: 'checkbox', value: field.isChecked() };
  if (field instanceof PDFDropdown || field instanceof PDFOptionList) {
    return { name, type: 'dropdown', value: field.getSelected()[0] ?? '', options: field.getOptions() };
  }
  if (field instanceof PDFRadioGroup) {
    return { name, type: 'dropdown', value: field.getSelected() ?? '', options: field.getOptions() };
  }
  // Push buttons and signature fields cannot be filled in
  return null;
}

export async function readPdfFormFields(bytes: Uint8Array): Promise<PdfFormFieldInfo[]> {
  const doc = await openPdf(bytes);
  if (!doc.catalog.AcroForm()) return [];
  return doc.getForm().getFields().flatMap((field) => {
    try {
      return describeField(field) ?? [];
    } catch {
      return [];
    }
  });
}

function fitsFont(font: PDFFont, text: string): boolean {
  try {
    font.encodeText(text.replace(/[\r\n]/g, ''));
    return true;
  } catch {
    return false;
  }
}

/**
 * Prepares drawing an answer the built-in PDF fonts cannot show (e.g. Hindi) at the field's position.
 * Call the result after flattening: the flattened field box would cover the text otherwise.
 */
function prepareFieldText(doc: PDFDocument, field: PDFField, text: string, font: PDFFont): () => Promise<void> {
  const multiline = field instanceof PDFTextField && field.isMultiline();
  const align = field instanceof PDFTextField ? field.getAlignment() : TextAlignment.Left;
  const spots = field.acroField.getWidgets().flatMap((widget) => {
    const page =
      doc.getPages().find((p) => p.ref === widget.P()) ??
      doc.getPages().find((p) => p.node.Annots()?.asArray().some((ref) => doc.context.lookup(ref) === widget.dict));
    return page ? [{ page, rect: widget.getRectangle() }] : [];
  });
  return async () => {
    for (const { page, rect } of spots) await drawTextInBox(page, rect, text, font, multiline, align);
  };
}

async function drawTextInBox(
  page: PDFPage,
  { x, y, width, height }: { x: number; y: number; width: number; height: number },
  text: string,
  font: PDFFont,
  multiline: boolean,
  align: TextAlignment,
): Promise<void> {
  let size = multiline ? 11 : Math.min(12, height * 0.7);
  let lines = multiline ? wrapText(text, font, size, width - 6) : [text.replace(/\s*\n\s*/g, ' ')];
  if (multiline) {
    while (size > 5 && lines.length * size * 1.3 > height - 4) {
      size -= 0.5;
      lines = wrapText(text, font, size, width - 6);
    }
  } else {
    size = Math.min(size, (size * (width - 6)) / Math.max(1, measureText(font, lines[0], size)));
  }
  for (const [i, line] of lines.entries()) {
    const free = width - 6 - measureText(font, line, size);
    const dx = align === TextAlignment.Right ? free : align === TextAlignment.Center ? free / 2 : 0;
    await drawTextLine(page, line, {
      x: x + 3 + dx,
      y: multiline ? y + height - 3 - size - i * size * 1.3 : y + (height - size * 0.7) / 2,
      size,
      font,
    });
  }
}

/** Fills the form. `failed` lists fields that could not be changed. */
export async function fillPdfFormFields(
  bytes: Uint8Array,
  values: Record<string, string | boolean>,
  flatten = true,
): Promise<{ bytes: Uint8Array; failed: string[] }> {
  const doc = await openPdf(bytes);
  const form = doc.getForm();
  // An XFA copy of the form would be shown instead of our answers in some readers
  form.deleteXFA();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const failed: string[] = [];
  const unicode: { field: PDFField; text: string }[] = [];

  for (const field of form.getFields()) {
    const name = field.getName();
    if (!(name in values)) continue;
    const val = values[name];
    try {
      // Leave untouched answers exactly as they were
      if (describeField(field)?.value === val) continue;
      if (field instanceof PDFCheckBox) {
        if (val) field.check();
        else field.uncheck();
        continue;
      }
      const text = String(val);
      if (field instanceof PDFTextField) {
        if (fitsFont(font, text)) {
          field.setText(text);
        } else if (flatten) {
          field.setText('');
          unicode.push({ field, text });
        } else {
          failed.push(`${name} (this script needs "Flatten" turned on)`);
        }
      } else if (field instanceof PDFDropdown || field instanceof PDFOptionList || field instanceof PDFRadioGroup) {
        if (!text) field.clear();
        else {
          field.select(text);
          if (flatten && !(field instanceof PDFRadioGroup) && !fitsFont(font, text)) {
            field.clear();
            unicode.push({ field, text });
          }
        }
      }
    } catch {
      failed.push(name);
    }
  }

  if (flatten) {
    const pending = unicode.map(({ field, text }) => prepareFieldText(doc, field, text, font));
    try {
      flattenForm(doc);
    } catch {
      throw new Error('This form could not be flattened. Turn off "Flatten" and save again.');
    }
    for (const draw of pending) await draw();
  }
  return { bytes: await doc.save({ useObjectStreams: true }), failed };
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
  const doc = await openPdf(bytes);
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
  const doc = await openPdf(bytes);
  doc.setTitle(meta.title);
  doc.setAuthor(meta.author);
  doc.setSubject(meta.subject);
  doc.setKeywords(meta.keywords.split(',').map((s) => s.trim()).filter(Boolean));
  doc.setCreator(meta.creator);
  doc.setProducer(meta.producer);
  // The XML copy of the metadata would keep showing the old values
  const xmp = doc.catalog.get(PDFName.of('Metadata'));
  doc.catalog.delete(PDFName.of('Metadata'));
  if (xmp instanceof PDFRef) doc.context.delete(xmp);
  return doc.save({ useObjectStreams: true });
}

/* ===================== 7. Converters (PDF -> Word, Excel, PPTX, HTML, TIFF, EPUB, CSV, Text, Images) ===================== */

export async function extractFullPdfText(bytes: Uint8Array): Promise<{ pages: { pageNumber: number; text: string }[]; fullText: string }> {
  const pdf = await loadPdfDocument(bytes);
  const pages: { pageNumber: number; text: string }[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const text = (await getTextLines(page)).map((l) => l.text.trimEnd()).join('\n');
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
    const rows = (await getTextLines(page)).map((l) => l.text.trim().split(/\s{3,}/));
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
  return tableRowsToXlsx(await extractPdfTableRows(bytes));
}

export async function pdfToCsvString(bytes: Uint8Array): Promise<string> {
  const sheets = await extractPdfTableRows(bytes);
  const merged = sheets.flatMap((rows, idx) => (idx === 0 ? rows : [[`--- Page ${idx + 1} ---`], ...rows]));
  return toCsv(merged);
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
  const tiff = new TiffWriter(Math.round(scale * 72));
  for (let i = 1; i <= pdf.numPages; i++) {
    const { canvas } = await renderPdfPageToCanvas(pdf, i, { scale, background: '#ffffff' });
    tiff.addPage(canvas);
  }
  await pdf.destroy();
  return tiff.finish();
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
  await addTextPages(doc, text, fontSize);
  return doc.save({ useObjectStreams: true });
}

/** Resolves a path inside an EPUB relative to the file that mentions it. */
function resolveZipPath(fromFile: string, href: string): string {
  const parts = fromFile.split('/').slice(0, -1);
  let clean = href.split('#')[0].split('?')[0];
  try {
    clean = decodeURIComponent(clean);
  } catch {
    // Not percent-encoded
  }
  for (const seg of clean.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg && seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}

const IMAGE_MIME: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };

export async function epubBytesToHtml(bytes: Uint8Array): Promise<string> {
  const zip = await JSZip.loadAsync(bytes);
  const parser = new DOMParser();
  const readXml = async (path: string) => parser.parseFromString(await zip.file(path)!.async('string'), 'application/xml');
  const byTag = (root: Document, tag: string) => Array.from(root.getElementsByTagNameNS('*', tag));

  // Chapters in the order the book defines (the "spine")
  let chapterPaths: string[] = [];
  try {
    const rootfile = zip.file('META-INF/container.xml')
      ? byTag(await readXml('META-INF/container.xml'), 'rootfile')[0]?.getAttribute('full-path')
      : null;
    const opfPath = rootfile && zip.file(rootfile) ? rootfile : Object.keys(zip.files).find((p) => /\.opf$/i.test(p));
    if (opfPath) {
      const opf = await readXml(opfPath);
      const items = new Map(byTag(opf, 'item').map((it) => [it.getAttribute('id'), it]));
      chapterPaths = byTag(opf, 'itemref')
        .map((ref) => items.get(ref.getAttribute('idref')))
        .filter((it) => it && !(it.getAttribute('properties') ?? '').split(/\s+/).includes('nav'))
        .map((it) => resolveZipPath(opfPath, it!.getAttribute('href') ?? ''))
        .filter((p) => zip.file(p));
    }
  } catch {
    // Damaged package file: fall back to file names below
  }
  if (chapterPaths.length === 0) {
    chapterPaths = Object.keys(zip.files)
      .filter((p) => /\.(xhtml|html|htm)$/i.test(p) && !/(^|\/)(nav|toc)\.[^/]+$/i.test(p))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }
  if (chapterPaths.length === 0) throw new Error('No chapter HTML/XHTML files found in EPUB.');

  const sections: string[] = [];
  for (const path of chapterPaths) {
    // Read as HTML: many books are not well-formed XML. Self-closing <title/> and <script/> would swallow the body.
    const raw = (await zip.file(path)!.async('string')).replace(/<(title|script|style|a|div|p|span)(\s[^<>]*)?\/>/gi, '<$1$2></$1>');
    const doc = parser.parseFromString(raw, 'text/html');
    for (const img of Array.from(doc.querySelectorAll('img, image'))) {
      const attr = ['src', 'xlink:href', 'href'].find((a) => img.hasAttribute(a));
      const href = attr ? img.getAttribute(attr)! : '';
      if (!attr || href.startsWith('data:')) continue;
      const target = resolveZipPath(path, href);
      const file = zip.file(target);
      const mime = IMAGE_MIME[target.split('.').pop()?.toLowerCase() ?? ''];
      if (!file || !mime) {
        img.remove();
        continue;
      }
      const src = `data:${mime};base64,${await file.async('base64')}`;
      if (img.tagName.toLowerCase() === 'img') {
        img.setAttribute('src', src);
      } else {
        // Covers are often <svg><image/></svg>
        const plain = doc.createElement('img');
        plain.src = src;
        (img.closest('svg') ?? img).replaceWith(plain);
      }
    }
    sections.push(`<section style="margin-bottom:28px;">${doc.body?.innerHTML || ''}</section>`);
  }
  return sections.join('\n');
}

/* ===================== 9. Security & Privacy (Encrypt, Unlock, PII Auto-Redact, Fake Redaction Check, Privacy Scan, Repair) ===================== */

export async function encryptPdfWithPassword(bytes: Uint8Array, userPassword: string, ownerPassword?: string): Promise<Uint8Array> {
  if (!userPassword) throw new Error('Enter a password to protect this PDF.');
  // Files that are only restricted are opened first; encrypting twice would destroy the content
  const doc = await openPdf(bytes);
  const plain = (await isPdfEncrypted(bytes)) ? await doc.save({ useObjectStreams: false }) : bytes;
  return encryptPDF(plain, userPassword, ownerPassword || userPassword);
}

export async function removePasswordFromPdf(bytes: Uint8Array, password: string): Promise<Uint8Array> {
  let encrypted = true;
  try {
    encrypted = await isPdfEncrypted(bytes);
    if (encrypted) return await decryptPdf(bytes, password);
  } catch (e) {
    if (/password/i.test((e as Error).message)) throw e;
    // Unusual encryption: fall through to rebuilding the pages from pdf.js
  }
  if (!encrypted) throw new Error('This PDF is not password-protected or restricted, so there is nothing to remove.');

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
  pagesWithoutText: number[];
  metadata: PdfMetadataInfo;
  hasJavaScript: boolean;
  hasEmbeddedFiles: boolean;
  riskLevel: 'Low' | 'Medium' | 'High';
}

export async function scanPrivacyRisks(bytes: Uint8Array): Promise<PrivacyScanReport> {
  const [{ findings: piiFindings, pagesWithoutText }, metadata] = await Promise.all([findPiiInPdf(bytes), readPdfMetadata(bytes)]);
  const doc = await openPdf(bytes);
  let hasJavaScript = false;
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFDict && (obj.has(PDFName.of('JS')) || obj.get(PDFName.of('S'))?.toString() === '/JavaScript')) {
      hasJavaScript = true;
      break;
    }
  }
  const hasEmbeddedFiles = hasAttachments(doc);
  const riskScore = piiFindings.length * 2 + (hasJavaScript ? 4 : 0) + (metadata.author ? 1 : 0) + (hasEmbeddedFiles ? 2 : 0);
  return {
    piiFindings,
    pagesWithoutText,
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
    let src = await PDFDocument.load(sliced, { ignoreEncryption: true, throwOnInvalidObject: false });
    if (src.isEncrypted) src = await openPdf(sliced);
    if (src.getPageCount() === 0) throw new Error('No pages found');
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
