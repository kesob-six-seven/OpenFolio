import { PDFDocument, StandardFonts, rgb, degrees, LineCapStyle } from 'pdf-lib';
import JSZip from 'jszip';
import type { PdfAnnotation, PdfPageSpec } from '../types';
import { hexToRgbNorm } from './format';
import { loadPdfDocument, renderPdfPageToCanvas } from './pdfEngine';

export interface ImagePdfItem {
  id: string;
  name: string;
  dataUrl: string;
  width: number;
  height: number;
  rotation: number; // 0, 90, 180, 270
  size: number;
}

export type PageSizeKey = 'fit' | 'a4' | 'letter' | 'legal' | 'a5';
export type OrientationKey = 'auto' | 'portrait' | 'landscape';
export type FitModeKey = 'contain' | 'cover';

export interface ImagesToPdfOptions {
  pageSize: PageSizeKey;
  orientation: OrientationKey;
  marginPt: number;
  fitMode: FitModeKey;
  quality: number; // 0.3..1
  title?: string;
}

const PAGE_DIMS: Record<Exclude<PageSizeKey, 'fit'>, [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
  legal: [612, 1008],
  a5: [419.53, 595.28],
};

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = src;
  });
}

function canvasToBytes(canvas: HTMLCanvasElement, mime: 'image/jpeg' | 'image/png', quality?: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode canvas image'));
          return;
        }
        blob.arrayBuffer().then((buf) => resolve(new Uint8Array(buf)), reject);
      },
      mime,
      mime === 'image/jpeg' ? quality : undefined,
    );
  });
}

export async function imagesToPdf(
  items: ImagePdfItem[],
  options: ImagesToPdfOptions,
  onProgress?: (current: number, total: number) => void,
): Promise<Uint8Array> {
  if (items.length === 0) throw new Error('Add at least one image first.');

  const pdf = await PDFDocument.create();
  if (options.title) pdf.setTitle(options.title);
  pdf.setCreator('OpenFolio');
  pdf.setProducer('OpenFolio (pdf-lib)');

  for (let i = 0; i < items.length; i++) {
    onProgress?.(i + 1, items.length);
    const item = items[i];
    const img = await loadHtmlImage(item.dataUrl);

    const rot = ((item.rotation % 360) + 360) % 360;
    const swap = rot === 90 || rot === 270;
    const natW = Math.max(1, img.naturalWidth || item.width);
    const natH = Math.max(1, img.naturalHeight || item.height);

    // Draw rotated image on a clean white canvas (handles WebP/GIF/BMP/SVG/transparency reliably)
    const canvas = document.createElement('canvas');
    // Cap huge dimensions only if extremely large to keep browser memory safe
    const maxDim = 3200;
    const scaleFactor = Math.min(1, maxDim / Math.max(natW, natH));
    const drawW = Math.max(1, Math.round(natW * scaleFactor));
    const drawH = Math.max(1, Math.round(natH * scaleFactor));

    canvas.width = swap ? drawH : drawW;
    canvas.height = swap ? drawW : drawH;

    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');

    const isLossless = options.quality >= 0.99;
    if (!isLossless) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((rot * Math.PI) / 180);
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();

    const imgBytes = await canvasToBytes(
      canvas,
      isLossless ? 'image/png' : 'image/jpeg',
      options.quality,
    );
    const embedded = isLossless ? await pdf.embedPng(imgBytes) : await pdf.embedJpg(imgBytes);

    let pageW: number;
    let pageH: number;
    if (options.pageSize === 'fit') {
      // Map pixel dims at 96dpi -> 72pt/inch (0.75 pt/px) with sensible clamp
      const ptW = Math.max(72, canvas.width * 0.75);
      const ptH = Math.max(72, canvas.height * 0.75);
      pageW = ptW + options.marginPt * 2;
      pageH = ptH + options.marginPt * 2;
    } else {
      const [baseW, baseH] = PAGE_DIMS[options.pageSize];
      const imgLandscape = canvas.width > canvas.height;
      const useLandscape =
        options.orientation === 'landscape' ||
        (options.orientation === 'auto' && imgLandscape);
      pageW = useLandscape ? Math.max(baseW, baseH) : Math.min(baseW, baseH);
      pageH = useLandscape ? Math.min(baseW, baseH) : Math.max(baseW, baseH);
    }

    const page = pdf.addPage([pageW, pageH]);
    const availW = Math.max(10, pageW - options.marginPt * 2);
    const availH = Math.max(10, pageH - options.marginPt * 2);

    const imgAspect = canvas.width / canvas.height;
    const boxAspect = availW / availH;

    let renderW = availW;
    let renderH = availH;
    if (options.fitMode === 'contain') {
      if (imgAspect > boxAspect) {
        renderW = availW;
        renderH = availW / imgAspect;
      } else {
        renderH = availH;
        renderW = availH * imgAspect;
      }
    } else {
      // cover (clips to page margin via simple centered oversized draw)
      if (imgAspect > boxAspect) {
        renderH = availH;
        renderW = availH * imgAspect;
      } else {
        renderW = availW;
        renderH = availW / imgAspect;
      }
    }

    page.drawImage(embedded, {
      x: (pageW - renderW) / 2,
      y: (pageH - renderH) / 2,
      width: renderW,
      height: renderH,
    });
  }

  return pdf.save({ useObjectStreams: true });
}

export interface RenderedImageResult {
  pageNumber: number;
  filename: string;
  mimeType: string;
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
}

export async function pdfToImages(
  bytes: Uint8Array,
  baseName: string,
  options: {
    pageNumbers: number[]; // 1-based
    format: 'image/png' | 'image/jpeg' | 'image/webp';
    scale: number;
    quality: number;
  },
  onProgress?: (current: number, total: number) => void,
): Promise<RenderedImageResult[]> {
  const pdf = await loadPdfDocument(bytes);
  const ext = options.format === 'image/png' ? 'png' : options.format === 'image/webp' ? 'webp' : 'jpg';
  const results: RenderedImageResult[] = [];

  for (let i = 0; i < options.pageNumbers.length; i++) {
    const pageNumber = options.pageNumbers[i];
    onProgress?.(i + 1, options.pageNumbers.length);
    const { canvas, width, height } = await renderPdfPageToCanvas(pdf, pageNumber, {
      scale: options.scale,
      background: '#ffffff',
    });
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to encode image'))),
        options.format,
        options.format === 'image/png' ? undefined : options.quality,
      );
    });
    const dataUrl = canvas.toDataURL(
      options.format,
      options.format === 'image/png' ? undefined : options.quality,
    );
    results.push({
      pageNumber,
      filename: `${baseName}_page_${String(pageNumber).padStart(3, '0')}.${ext}`,
      mimeType: options.format,
      blob,
      dataUrl,
      width,
      height,
    });
  }

  await pdf.destroy();
  return results;
}

export async function packImagesToZip(images: RenderedImageResult[]): Promise<Blob> {
  const zip = new JSZip();
  for (const img of images) {
    zip.file(img.filename, img.blob);
  }
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}

export type CompressionMode = 'raster' | 'structural';

export interface CompressPdfOptions {
  mode: CompressionMode;
  scale: number; // for raster mode (e.g. 1.0 = 72dpi, 1.35 ~ 97dpi, 1.75 ~ 126dpi, 2.0 = 144dpi)
  quality: number; // 0.2..0.95 JPEG quality
  grayscale: boolean;
  stripMetadata: boolean;
}

export interface CompressPdfResult {
  bytes: Uint8Array;
  pageCount: number;
  modeUsed: CompressionMode;
  previewBeforeUrl?: string;
  previewAfterUrl?: string;
}

export async function compressPdf(
  inputBytes: Uint8Array,
  options: CompressPdfOptions,
  onProgress?: (current: number, total: number) => void,
): Promise<CompressPdfResult> {
  if (options.mode === 'structural') {
    const srcDoc = await PDFDocument.load(inputBytes, { ignoreEncryption: true });
    const pageCount = srcDoc.getPageCount();
    onProgress?.(1, 2);

    // Copy pages into a brand new document to drop orphan/deleted objects & old revisions
    const cleanDoc = await PDFDocument.create();
    const indices = srcDoc.getPageIndices();
    const copied = await cleanDoc.copyPages(srcDoc, indices);
    for (const p of copied) cleanDoc.addPage(p);

    if (options.stripMetadata) {
      cleanDoc.setTitle('');
      cleanDoc.setAuthor('');
      cleanDoc.setSubject('');
      cleanDoc.setKeywords([]);
      cleanDoc.setProducer('OpenFolio');
      cleanDoc.setCreator('OpenFolio');
    } else {
      const title = srcDoc.getTitle();
      if (title) cleanDoc.setTitle(title);
    }

    onProgress?.(2, 2);
    const bytes = await cleanDoc.save({ useObjectStreams: true, addDefaultPage: false });
    return { bytes, pageCount, modeUsed: 'structural' };
  }

  // Raster re-encoding mode: great for scanned / photo-heavy / bloated PDFs
  const pdf = await loadPdfDocument(inputBytes);
  const pageCount = pdf.numPages;
  const outDoc = await PDFDocument.create();
  if (!options.stripMetadata) {
    try {
      const meta = await pdf.getMetadata();
      const info = meta?.info as Record<string, unknown> | undefined;
      if (info && typeof info.Title === 'string') outDoc.setTitle(info.Title);
    } catch {
      // Ignore metadata read errors
    }
  } else {
    outDoc.setProducer('OpenFolio');
    outDoc.setCreator('OpenFolio');
  }

  let previewBeforeUrl: string | undefined;
  let previewAfterUrl: string | undefined;

  for (let i = 1; i <= pageCount; i++) {
    onProgress?.(i, pageCount);
    const { canvas, baseWidth, baseHeight } = await renderPdfPageToCanvas(pdf, i, {
      scale: options.scale,
      grayscale: options.grayscale,
      background: '#ffffff',
    });

    if (i === 1) {
      previewAfterUrl = canvas.toDataURL('image/jpeg', options.quality);
      const beforeRender = await renderPdfPageToCanvas(pdf, 1, {
        scale: Math.min(1.5, options.scale + 0.35),
        background: '#ffffff',
      });
      previewBeforeUrl = beforeRender.canvas.toDataURL('image/png');
    }

    const jpgBytes = await canvasToBytes(canvas, 'image/jpeg', options.quality);
    const embedded = await outDoc.embedJpg(jpgBytes);
    const page = outDoc.addPage([baseWidth, baseHeight]);
    page.drawImage(embedded, {
      x: 0,
      y: 0,
      width: baseWidth,
      height: baseHeight,
    });
  }

  await pdf.destroy();
  const bytes = await outDoc.save({ useObjectStreams: true });
  return { bytes, pageCount, modeUsed: 'raster', previewBeforeUrl, previewAfterUrl };
}

export async function mergeAndOrganizePdf(
  sources: Map<string, Uint8Array>,
  specs: PdfPageSpec[],
  onProgress?: (current: number, total: number) => void,
): Promise<Uint8Array> {
  const activeSpecs = specs.filter((s) => !s.deleted);
  if (activeSpecs.length === 0) {
    throw new Error('At least one page must remain in the PDF.');
  }

  const loaded = new Map<string, PDFDocument>();
  for (const [id, bytes] of sources.entries()) {
    loaded.set(id, await PDFDocument.load(bytes, { ignoreEncryption: true }));
  }

  const out = await PDFDocument.create();
  out.setCreator('OpenFolio');
  out.setProducer('OpenFolio');

  for (let i = 0; i < activeSpecs.length; i++) {
    onProgress?.(i + 1, activeSpecs.length);
    const spec = activeSpecs[i];
    const src = loaded.get(spec.sourceDocId);
    if (!src) continue;
    const [copied] = await out.copyPages(src, [spec.sourcePageIndex]);
    if (spec.rotation) {
      const current = copied.getRotation().angle;
      copied.setRotation(degrees((current + spec.rotation) % 360));
    }
    out.addPage(copied);
  }

  return out.save({ useObjectStreams: true });
}

export function parsePageRange(input: string, maxPages: number): number[] {
  const result = new Set<number>();
  const parts = input.split(',').map((s) => s.trim()).filter(Boolean);
  for (const part of parts) {
    if (part.includes('-')) {
      const [aStr, bStr] = part.split('-').map((s) => s.trim());
      const a = Math.max(1, parseInt(aStr, 10));
      const b = Math.min(maxPages, parseInt(bStr, 10));
      if (!Number.isNaN(a) && !Number.isNaN(b) && a <= b) {
        for (let i = a; i <= b; i++) result.add(i);
      }
    } else {
      const n = parseInt(part, 10);
      if (!Number.isNaN(n) && n >= 1 && n <= maxPages) result.add(n);
    }
  }
  return Array.from(result).sort((a, b) => a - b);
}

/** Replace characters unsupported by pdf-lib's built-in WinAnsi standard fonts */
function toWinAnsiSafe(text: string): string {
  const map: Record<string, string> = {
    '→': '->',
    '←': '<-',
    '↔': '<->',
    '↑': '^',
    '↓': 'v',
    '✓': '[x]',
    '✔': '[x]',
    '✗': '[ ]',
    '✘': '[ ]',
    '≥': '>=',
    '≤': '<=',
    '≠': '!=',
    '×': 'x',
    '÷': '/',
    '\t': '    ',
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
      out += '?';
    }
  }
  return out;
}

/**
 * Exports an edited PDF with rotated/deleted/reordered pages and flattened annotations.
 */
export async function exportAnnotatedPdf(
  sourceBytes: Uint8Array,
  pageOrder: { originalIndex: number; addedRotation: number }[],
  annotations: PdfAnnotation[],
): Promise<Uint8Array> {
  if (pageOrder.length === 0) throw new Error('Cannot save a PDF with zero pages.');

  const src = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  out.setCreator('OpenFolio');
  out.setProducer('OpenFolio');

  const fontRegular = await out.embedFont(StandardFonts.Helvetica);
  const fontBold = await out.embedFont(StandardFonts.HelveticaBold);

  // Copy and rotate pages
  for (let i = 0; i < pageOrder.length; i++) {
    const spec = pageOrder[i];
    const [page] = await out.copyPages(src, [spec.originalIndex]);
    const totalRot = (((page.getRotation().angle + spec.addedRotation) % 360) + 360) % 360;
    page.setRotation(degrees(totalRot));
    out.addPage(page);

    const pageAnns = annotations.filter((a) => a.pageIndex === i);
    if (pageAnns.length === 0) continue;

    // Map normalized screen coordinates (origin top-left on the rotated displayed page)
    // to PDF coordinates (origin bottom-left on unrotated mediaBox, taking rotation into account).
    const { width: rawW, height: rawH } = page.getSize();
    const isSwapped = totalRot === 90 || totalRot === 270;
    const dispW = isSwapped ? rawH : rawW;
    const dispH = isSwapped ? rawW : rawH;
    const scaleRef = dispW / 612;

    const toPdfPt = (nx: number, ny: number): { x: number; y: number } => {
      const dx = nx * dispW;
      const dy = ny * dispH;
      if (totalRot === 90) return { x: dy, y: dx };
      if (totalRot === 180) return { x: rawW - dx, y: dy };
      if (totalRot === 270) return { x: rawW - dy, y: rawH - dx };
      return { x: dx, y: rawH - dy };
    };

    for (const ann of pageAnns) {
      const c = hexToRgbNorm(ann.color);
      const color = rgb(c.r, c.g, c.b);

      if (ann.type === 'text') {
        const font = ann.bold ? fontBold : fontRegular;
        const fontSize = Math.max(6, ann.fontSize * scaleRef);
        const lines = toWinAnsiSafe(ann.text).split('\n');
        const lineHeight = fontSize * 1.25;
        if (ann.bgColor) {
          const maxLineW = Math.max(...lines.map((l) => font.widthOfTextAtSize(l || ' ', fontSize)));
          const bg = hexToRgbNorm(ann.bgColor);
          const tl = toPdfPt(ann.x, ann.y);
          const br = toPdfPt(
            ann.x + (maxLineW + 10) / dispW,
            ann.y + (lines.length * lineHeight + 6) / dispH,
          );
          page.drawRectangle({
            x: Math.min(tl.x, br.x) - 2,
            y: Math.min(tl.y, br.y) - 2,
            width: Math.abs(br.x - tl.x) + 4,
            height: Math.abs(br.y - tl.y) + 4,
            color: rgb(bg.r, bg.g, bg.b),
            opacity: 0.9,
          });
        }
        lines.forEach((line, li) => {
          const pos = toPdfPt(ann.x, ann.y + (fontSize + li * lineHeight) / dispH);
          page.drawText(line, {
            x: pos.x,
            y: pos.y,
            size: fontSize,
            font,
            color,
            opacity: ann.opacity,
            rotate: degrees(totalRot),
          });
        });
      } else if (ann.type === 'draw' || ann.type === 'highlight') {
        const thickness = Math.max(1, ann.strokeWidth * scaleRef);
        const opacity = ann.type === 'highlight' ? Math.min(0.4, ann.opacity) : ann.opacity;
        for (let p = 1; p < ann.points.length; p++) {
          const a = toPdfPt(ann.points[p - 1].x, ann.points[p - 1].y);
          const b = toPdfPt(ann.points[p].x, ann.points[p].y);
          page.drawLine({
            start: a,
            end: b,
            thickness,
            color,
            opacity,
            lineCap: LineCapStyle.Round,
          });
        }
      } else if (ann.type === 'rect') {
        const p1 = toPdfPt(ann.x, ann.y);
        const p2 = toPdfPt(ann.x + ann.w, ann.y + ann.h);
        const fill = ann.fillColor ? hexToRgbNorm(ann.fillColor) : undefined;
        page.drawRectangle({
          x: Math.min(p1.x, p2.x),
          y: Math.min(p1.y, p2.y),
          width: Math.abs(p2.x - p1.x),
          height: Math.abs(p2.y - p1.y),
          borderColor: color,
          borderWidth: Math.max(1, ann.strokeWidth * scaleRef),
          borderOpacity: ann.opacity,
          color: fill ? rgb(fill.r, fill.g, fill.b) : undefined,
          opacity: fill ? 0.18 : undefined,
        });
      } else if (ann.type === 'ellipse') {
        const center = toPdfPt(ann.x + ann.w / 2, ann.y + ann.h / 2);
        const fill = ann.fillColor ? hexToRgbNorm(ann.fillColor) : undefined;
        const rx = Math.abs(ann.w * dispW) / 2;
        const ry = Math.abs(ann.h * dispH) / 2;
        page.drawEllipse({
          x: center.x,
          y: center.y,
          xScale: isSwapped ? ry : rx,
          yScale: isSwapped ? rx : ry,
          borderColor: color,
          borderWidth: Math.max(1, ann.strokeWidth * scaleRef),
          borderOpacity: ann.opacity,
          color: fill ? rgb(fill.r, fill.g, fill.b) : undefined,
          opacity: fill ? 0.18 : undefined,
        });
      } else if (ann.type === 'arrow') {
        const start = toPdfPt(ann.x, ann.y);
        const end = toPdfPt(ann.x + ann.w, ann.y + ann.h);
        const thickness = Math.max(1, ann.strokeWidth * scaleRef);
        page.drawLine({
          start,
          end,
          thickness,
          color,
          opacity: ann.opacity,
          lineCap: LineCapStyle.Round,
        });
        const angle = Math.atan2(end.y - start.y, end.x - start.x);
        const headLen = Math.max(8, thickness * 4.2);
        const wing1 = {
          x: end.x - headLen * Math.cos(angle - Math.PI / 6),
          y: end.y - headLen * Math.sin(angle - Math.PI / 6),
        };
        const wing2 = {
          x: end.x - headLen * Math.cos(angle + Math.PI / 6),
          y: end.y - headLen * Math.sin(angle + Math.PI / 6),
        };
        page.drawLine({ start: end, end: wing1, thickness, color, opacity: ann.opacity });
        page.drawLine({ start: end, end: wing2, thickness, color, opacity: ann.opacity });
      } else if (ann.type === 'note') {
        // Draw sticky note badge with wrapped text
        const fontSize = Math.max(8, 10 * scaleRef);
        const pad = 6 * scaleRef;
        const boxW = Math.min(dispW * 0.32, 160 * scaleRef);
        const words = toWinAnsiSafe(ann.text).split(/\s+/);
        const lines: string[] = [];
        let cur = '';
        for (const w of words) {
          const test = cur ? `${cur} ${w}` : w;
          if (fontRegular.widthOfTextAtSize(test, fontSize) > boxW - pad * 2 && cur) {
            lines.push(cur);
            cur = w;
          } else {
            cur = test;
          }
        }
        if (cur) lines.push(cur);
        const boxH = Math.max(24 * scaleRef, lines.length * fontSize * 1.3 + pad * 2);
        const p1 = toPdfPt(ann.x, ann.y);
        const p2 = toPdfPt(ann.x + boxW / dispW, ann.y + boxH / dispH);
        page.drawRectangle({
          x: Math.min(p1.x, p2.x),
          y: Math.min(p1.y, p2.y),
          width: Math.abs(p2.x - p1.x),
          height: Math.abs(p2.y - p1.y),
          color: rgb(1, 0.96, 0.65),
          borderColor: rgb(0.85, 0.65, 0.08),
          borderWidth: 1,
          opacity: 0.96,
        });
        lines.forEach((line, li) => {
          const tp = toPdfPt(ann.x + pad / dispW, ann.y + (pad + fontSize + li * fontSize * 1.3) / dispH);
          page.drawText(line, {
            x: tp.x,
            y: tp.y,
            size: fontSize,
            font: fontRegular,
            color: rgb(0.18, 0.14, 0.04),
            rotate: degrees(totalRot),
          });
        });
      } else if (ann.type === 'image') {
        try {
          const isPng = ann.dataUrl.startsWith('data:image/png');
          const resp = await fetch(ann.dataUrl);
          const buf = new Uint8Array(await resp.arrayBuffer());
          const img = isPng ? await out.embedPng(buf) : await out.embedJpg(buf);
          const p1 = toPdfPt(ann.x, ann.y);
          const p2 = toPdfPt(ann.x + ann.w, ann.y + ann.h);
          page.drawImage(img, {
            x: Math.min(p1.x, p2.x),
            y: Math.min(p1.y, p2.y),
            width: Math.abs(p2.x - p1.x),
            height: Math.abs(p2.y - p1.y),
            opacity: ann.opacity,
          });
        } catch {
          // Skip invalid embedded image
        }
      }
    }
  }

  return out.save({ useObjectStreams: true });
}
