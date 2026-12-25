import {
  PDFDocument,
  PDFFont,
  PDFHexString,
  PDFImage,
  PDFName,
  PDFPage,
  PDFRef,
  PDFString,
  StandardFonts,
  TextRenderingMode,
  beginText,
  concatTransformationMatrix,
  degrees,
  endText,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  setCharacterSqueeze,
  setFontAndSize,
  setTextMatrix,
  setTextRenderingMode,
  showText,
  type RGB,
} from 'pdf-lib';

/* ===================== Page geometry: draw in the coordinates the reader sees ===================== */

export type Matrix = [number, number, number, number, number, number];

export interface VisualFrame {
  /** Displayed page size after the crop box and rotation are applied */
  width: number;
  height: number;
  rotation: 0 | 90 | 180 | 270;
  /** Visible area in PDF user space */
  box: { x: number; y: number; width: number; height: number };
  /** Displayed coordinates (origin bottom-left) -> PDF user space */
  toPdf: Matrix;
  /** PDF user space -> displayed coordinates */
  fromPdf: Matrix;
}

export function getVisualFrame(page: PDFPage): VisualFrame {
  const m = page.getMediaBox();
  const c = page.getCropBox();
  let x = Math.max(m.x, c.x);
  let y = Math.max(m.y, c.y);
  let w = Math.min(m.x + m.width, c.x + c.width) - x;
  let h = Math.min(m.y + m.height, c.y + c.height) - y;
  if (w <= 0 || h <= 0) ({ x, y, width: w, height: h } = m);
  const rotation = ((((Math.round(page.getRotation().angle / 90) * 90) % 360) + 360) % 360) as VisualFrame['rotation'];
  const box = { x, y, width: w, height: h };
  if (rotation === 90) {
    return { width: h, height: w, rotation, box, toPdf: [0, 1, -1, 0, x + w, y], fromPdf: [0, -1, 1, 0, -y, x + w] };
  }
  if (rotation === 180) {
    return { width: w, height: h, rotation, box, toPdf: [-1, 0, 0, -1, x + w, y + h], fromPdf: [-1, 0, 0, -1, x + w, y + h] };
  }
  if (rotation === 270) {
    return { width: h, height: w, rotation, box, toPdf: [0, -1, 1, 0, x, y + h], fromPdf: [0, 1, -1, 0, y + h, -x] };
  }
  return { width: w, height: h, rotation, box, toPdf: [1, 0, 0, 1, x, y], fromPdf: [1, 0, 0, 1, -x, -y] };
}

export function applyMatrix(m: Matrix, x: number, y: number): { x: number; y: number } {
  return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] };
}

/** Runs `draw` with the page set up so that (0,0) is the displayed bottom-left corner and text is upright. */
export async function drawUpright(page: PDFPage, draw: (frame: VisualFrame) => void | Promise<void>): Promise<void> {
  const frame = getVisualFrame(page);
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...frame.toPdf));
  await draw(frame);
  page.pushOperators(popGraphicsState());
}

/* ===================== Invisible, selectable text in any script ===================== */

const invisibleFonts = new WeakMap<PDFDocument, PDFRef>();
const INVISIBLE_FONT = PDFName.of('OpenFolioInvisible');

/** A font without glyphs whose character codes are UTF-16 units. Only used with invisible text. */
function getInvisibleFont(doc: PDFDocument): PDFRef {
  const known = invisibleFonts.get(doc);
  if (known) return known;
  const { context } = doc;
  const cmap = `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<0000> <FFFF>
endcodespacerange
1 beginbfrange
<0000> <FFFF> <0000>
endbfrange
endcmap
CMapName currentdict /CMap defineresource pop
end
end`;
  const descriptor = context.register(
    context.obj({
      Type: 'FontDescriptor', FontName: 'OpenFolioInvisible', Flags: 4, FontBBox: [0, -200, 500, 800],
      ItalicAngle: 0, Ascent: 800, Descent: -200, CapHeight: 800, StemV: 80,
    }),
  );
  const cidFont = context.register(
    context.obj({
      Type: 'Font', Subtype: 'CIDFontType2', BaseFont: 'OpenFolioInvisible',
      CIDSystemInfo: { Registry: PDFString.of('Adobe'), Ordering: PDFString.of('Identity'), Supplement: 0 },
      FontDescriptor: descriptor, DW: 500, CIDToGIDMap: 'Identity',
    }),
  );
  const ref = context.register(
    context.obj({
      Type: 'Font', Subtype: 'Type0', BaseFont: 'OpenFolioInvisible', Encoding: 'Identity-H',
      DescendantFonts: [cidFont], ToUnicode: context.register(context.flateStream(cmap)),
    }),
  );
  invisibleFonts.set(doc, ref);
  return ref;
}

/** Places selectable but invisible text so that it spans exactly `width` from the baseline point (x, y). */
export function drawInvisibleText(
  page: PDFPage,
  text: string,
  at: { x: number; y: number; width: number; size: number; angle?: number },
): void {
  if (!text || at.width <= 0 || at.size <= 0) return;
  page.node.setFontDictionary(INVISIBLE_FONT, getInvisibleFont(page.doc));
  let hex = '';
  for (let i = 0; i < text.length; i++) hex += text.charCodeAt(i).toString(16).padStart(4, '0');
  const rad = ((at.angle ?? 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  page.pushOperators(
    pushGraphicsState(),
    beginText(),
    setTextRenderingMode(TextRenderingMode.Invisible),
    setFontAndSize(INVISIBLE_FONT, at.size),
    setCharacterSqueeze((at.width / (text.length * 0.5 * at.size)) * 100),
    setTextMatrix(cos, sin, -sin, cos, at.x, at.y),
    showText(PDFHexString.of(hex)),
    endText(),
    popGraphicsState(),
  );
}

/* ===================== Visible text in any script ===================== */

const UNICODE_FONT_STACK =
  '"Inter", "Helvetica Neue", Arial, "Noto Sans", "Noto Sans Devanagari", "Nirmala UI", "Kohinoor Devanagari", "Mangal", sans-serif';

function cleanLine(text: string): string {
  return text.replace(/\t/g, '    ').replace(/[\u0000-\u001f\u007f-\u009f]/g, '');
}

function canEncode(font: PDFFont, text: string): boolean {
  try {
    font.encodeText(text);
    return true;
  } catch {
    return false;
  }
}

const textImages = new WeakMap<PDFDocument, Map<string, { image: PDFImage; pad: number; descent: number; scale: number }>>();

let measureCtx: CanvasRenderingContext2D | null = null;
function canvasContext(): CanvasRenderingContext2D {
  measureCtx ??= document.createElement('canvas').getContext('2d')!;
  return measureCtx;
}

function isBold(font: PDFFont): boolean {
  return /bold/i.test(font.name);
}

export function measureText(font: PDFFont, text: string, size: number): number {
  const line = cleanLine(text);
  if (canEncode(font, line)) return font.widthOfTextAtSize(line, size);
  const ctx = canvasContext();
  ctx.font = `${isBold(font) ? 700 : 400} 100px ${UNICODE_FONT_STACK}`;
  return (ctx.measureText(line).width * size) / 100;
}

export interface DrawTextOptions {
  x: number;
  y: number;
  size: number;
  font: PDFFont;
  color?: RGB;
  opacity?: number;
  /** Counter-clockwise degrees */
  angle?: number;
}

/**
 * Draws one line of text. Characters outside the built-in PDF fonts (Hindi, ₹, emoji, CJK…) are
 * shaped by the browser and embedded as a crisp transparent image with selectable text on top.
 */
export async function drawTextLine(page: PDFPage, text: string, opts: DrawTextOptions): Promise<void> {
  const line = cleanLine(text);
  if (!line.trim()) return;
  const color = opts.color ?? rgb(0, 0, 0);
  const angle = opts.angle ?? 0;
  if (canEncode(opts.font, line)) {
    page.drawText(line, { x: opts.x, y: opts.y, size: opts.size, font: opts.font, color, opacity: opts.opacity, rotate: degrees(angle) });
    return;
  }

  const width = measureText(opts.font, line, opts.size);
  // The same watermark or header is often repeated on every page: embed it once
  const cache = textImages.get(page.doc) ?? new Map<string, { image: PDFImage; pad: number; descent: number; scale: number }>();
  textImages.set(page.doc, cache);
  const key = JSON.stringify([line, opts.size, opts.font.name, color]);
  let entry = cache.get(key);
  if (!entry) {
    const px = Math.min(Math.max(48, opts.size * 4), (12000 / width) * opts.size);
    const canvas = document.createElement('canvas');
    const css = `${isBold(opts.font) ? 700 : 400} ${px}px ${UNICODE_FONT_STACK}`;
    const pad = Math.ceil(px * 0.15);
    let ctx = canvas.getContext('2d')!;
    ctx.font = css;
    const m = ctx.measureText(line);
    const ascent = Math.ceil(m.actualBoundingBoxAscent) + pad;
    const descent = Math.ceil(m.actualBoundingBoxDescent) + pad;
    canvas.width = Math.ceil(m.width) + pad * 2;
    canvas.height = Math.max(1, ascent + descent);
    ctx = canvas.getContext('2d')!;
    ctx.font = css;
    ctx.fillStyle = `rgb(${[color.red, color.green, color.blue].map((v) => Math.round(v * 255)).join(',')})`;
    ctx.fillText(line, pad, ascent);
    const image = await page.doc.embedPng(await canvasBytes(canvas, 'image/png'));
    entry = { image, pad, descent, scale: px / opts.size };
    cache.set(key, entry);
  }
  const { image, pad, descent, scale } = entry;
  const rad = (angle * Math.PI) / 180;
  const dx = -pad / scale;
  const dy = -descent / scale;
  page.drawImage(image, {
    x: opts.x + dx * Math.cos(rad) - dy * Math.sin(rad),
    y: opts.y + dx * Math.sin(rad) + dy * Math.cos(rad),
    width: image.width / scale,
    height: image.height / scale,
    opacity: opts.opacity,
    rotate: degrees(angle),
  });
  drawInvisibleText(page, line, { x: opts.x, y: opts.y, width, size: opts.size, angle });
}

export function canvasBytes(canvas: HTMLCanvasElement, mime: 'image/png' | 'image/jpeg', quality?: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? b.arrayBuffer().then((ab) => resolve(new Uint8Array(ab)), reject) : reject(new Error('Could not encode image'))),
      mime,
      quality,
    );
  });
}

/** Wraps text to a width, keeping indentation and breaking words that are too long for one line. */
export function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const raw of text.split(/\r\n|\r|\n/)) {
    const para = cleanLine(raw).replace(/\s+$/, '');
    if (!para) {
      lines.push('');
      continue;
    }
    if (measureText(font, para, size) <= maxWidth) {
      lines.push(para);
      continue;
    }
    let cur = para.match(/^\s*/)![0];
    let empty = true;
    for (let word of para.trim().split(/\s+/)) {
      const test = empty ? cur + word : `${cur} ${word}`;
      if (measureText(font, test, size) <= maxWidth) {
        cur = test;
        empty = false;
        continue;
      }
      if (!empty) lines.push(cur);
      while (measureText(font, word, size) > maxWidth) {
        const chars = Array.from(word);
        let lo = 1;
        let hi = chars.length;
        while (lo < hi) {
          const mid = Math.ceil((lo + hi) / 2);
          if (measureText(font, chars.slice(0, mid).join(''), size) <= maxWidth) lo = mid;
          else hi = mid - 1;
        }
        lines.push(chars.slice(0, lo).join(''));
        word = chars.slice(lo).join('');
        if (!word) break;
      }
      cur = word;
      empty = !word;
    }
    if (!empty) lines.push(cur);
  }
  return lines;
}

/** Adds as many A4 pages as needed to show `text`. */
export async function addTextPages(doc: PDFDocument, text: string, fontSize = 11): Promise<void> {
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const [pageW, pageH, margin] = [595.28, 841.89, 52];
  let page = doc.addPage([pageW, pageH]);
  let y = pageH - margin;
  for (const line of wrapText(text, font, fontSize, pageW - margin * 2)) {
    if (y < margin) {
      page = doc.addPage([pageW, pageH]);
      y = pageH - margin;
    }
    await drawTextLine(page, line, { x: margin, y, size: fontSize, font, color: rgb(0.12, 0.12, 0.14) });
    y -= fontSize * 1.48;
  }
}
