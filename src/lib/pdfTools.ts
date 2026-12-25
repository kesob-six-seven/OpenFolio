import { PDFDocument, StandardFonts, rgb, degrees, LineCapStyle, LineJoinStyle, popGraphicsState, pushGraphicsState, setLineJoin, type PDFImage } from 'pdf-lib';
import JSZip from 'jszip';
import type { PdfAnnotation, PdfPageSpec } from '../types';
import { hexToRgbNorm } from './format';
import { loadPdfDocument, renderPdfPageToCanvas } from './pdfEngine';
import { openPdf } from './pdfLoad';
import { drawTextLine, drawUpright, measureText, wrapText } from './pdfText';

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
    const srcDoc = await openPdf(inputBytes);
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
    loaded.set(id, await openPdf(bytes));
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

/**
 * Parses "1-3, 5, 8-" into sorted page numbers. Anything that does not make sense is reported,
 * because silently ignoring it would act on the wrong pages.
 */
export function parsePageRange(input: string, maxPages: number): number[] {
  const result = new Set<number>();
  const parts = input.split(/[,;]/).map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0) throw new Error('Enter at least one page number, e.g. 1-3, 5.');
  for (const part of parts) {
    const m = part.match(/^(\d+)(?:\s*([-–—])\s*(\d*))?$/);
    if (!m) throw new Error(`"${part}" is not a valid page or range. Use e.g. 1-3, 5.`);
    const a = parseInt(m[1], 10);
    const b = m[2] ? (m[3] ? parseInt(m[3], 10) : Math.max(a, maxPages)) : a;
    const [from, to] = [Math.min(a, b), Math.max(a, b)];
    if (from < 1 || to > maxPages) {
      throw new Error(`"${part}" is outside this document, which has ${maxPages} page${maxPages === 1 ? '' : 's'}.`);
    }
    for (let i = from; i <= to; i++) result.add(i);
  }
  return Array.from(result).sort((a, b) => a - b);
}

/** Embeds any picture the browser can show (PNG, JPEG, WebP, GIF, SVG…), honouring camera orientation. */
export async function embedAnyImage(doc: PDFDocument, dataUrl: string): Promise<PDFImage> {
  const img = await loadHtmlImage(dataUrl);
  const natW = img.naturalWidth || 300;
  const natH = img.naturalHeight || 150;
  const scale = Math.min(1, 3200 / Math.max(natW, natH));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(natW * scale));
  canvas.height = Math.max(1, Math.round(natH * scale));
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return dataUrl.startsWith('data:image/jpeg')
    ? doc.embedJpg(await canvasToBytes(canvas, 'image/jpeg', 0.92))
    : doc.embedPng(await canvasToBytes(canvas, 'image/png'));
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

  const src = await openPdf(sourceBytes);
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

    // Draw in displayed coordinates (origin bottom-left of the page as shown), so rotation and
    // crop boxes need no special handling below.
    await drawUpright(page, async ({ width: dispW, height: dispH }) => {
      const scaleRef = dispW / 612;
      const at = (nx: number, ny: number) => ({ x: nx * dispW, y: dispH - ny * dispH });
      const boxOf = (x: number, y: number, w: number, h: number) => ({
        x: Math.min(x, x + w) * dispW,
        y: dispH - Math.max(y, y + h) * dispH,
        width: Math.abs(w) * dispW,
        height: Math.abs(h) * dispH,
      });

      for (const ann of pageAnns) {
        const c = hexToRgbNorm(ann.color);
        const color = rgb(c.r, c.g, c.b);

        if (ann.type === 'text') {
          const font = ann.bold ? fontBold : fontRegular;
          const fontSize = Math.max(6, ann.fontSize * scaleRef);
          const lines = ann.text.split('\n');
          const lineHeight = fontSize * 1.25;
          const top = at(ann.x, ann.y);
          if (ann.bgColor) {
            const maxLineW = Math.max(...lines.map((l) => measureText(font, l || ' ', fontSize)));
            const bg = hexToRgbNorm(ann.bgColor);
            const h = lines.length * lineHeight + 6;
            page.drawRectangle({
              x: top.x - 2, y: top.y - h - 2, width: maxLineW + 14, height: h + 4,
              color: rgb(bg.r, bg.g, bg.b), opacity: 0.9,
            });
          }
          for (const [li, line] of lines.entries()) {
            await drawTextLine(page, line, {
              x: top.x, y: top.y - fontSize - li * lineHeight, size: fontSize, font, color, opacity: ann.opacity,
            });
          }
        } else if (ann.type === 'draw' || ann.type === 'highlight') {
          const thickness = Math.max(1, ann.strokeWidth * scaleRef);
          const opacity = ann.type === 'highlight' ? Math.min(0.4, ann.opacity) : ann.opacity;
          const pts = ann.points.map((p) => at(p.x, p.y));
          if (pts.length > 1) {
            // One path, so that overlapping segments of a transparent stroke do not get darker
            const path = pts.map((p, k) => `${k ? 'L' : 'M'}${p.x.toFixed(2)} ${(-p.y).toFixed(2)}`).join(' ');
            page.pushOperators(pushGraphicsState(), setLineJoin(LineJoinStyle.Round));
            page.drawSvgPath(path, {
              x: 0, y: 0, borderColor: color, borderWidth: thickness, borderOpacity: opacity, borderLineCap: LineCapStyle.Round,
            });
            page.pushOperators(popGraphicsState());
          }
        } else if (ann.type === 'rect' || ann.type === 'ellipse') {
          const box = boxOf(ann.x, ann.y, ann.w, ann.h);
          const fill = ann.fillColor ? hexToRgbNorm(ann.fillColor) : undefined;
          const style = {
            borderColor: color,
            borderWidth: Math.max(1, ann.strokeWidth * scaleRef),
            borderOpacity: ann.opacity,
            color: fill ? rgb(fill.r, fill.g, fill.b) : undefined,
            opacity: fill ? 0.18 : undefined,
          };
          if (ann.type === 'rect') page.drawRectangle({ ...box, ...style });
          else {
            page.drawEllipse({
              x: box.x + box.width / 2, y: box.y + box.height / 2, xScale: box.width / 2, yScale: box.height / 2, ...style,
            });
          }
        } else if (ann.type === 'arrow') {
          const start = at(ann.x, ann.y);
          const end = at(ann.x + ann.w, ann.y + ann.h);
          const thickness = Math.max(1, ann.strokeWidth * scaleRef);
          const angle = Math.atan2(end.y - start.y, end.x - start.x);
          const headLen = Math.max(8, thickness * 4.2);
          const wing = (turn: number) => ({
            x: end.x - headLen * Math.cos(angle + turn),
            y: end.y - headLen * Math.sin(angle + turn),
          });
          const line = { thickness, color, opacity: ann.opacity, lineCap: LineCapStyle.Round };
          page.drawLine({ start, end, ...line });
          page.drawLine({ start: end, end: wing(-Math.PI / 6), ...line });
          page.drawLine({ start: end, end: wing(Math.PI / 6), ...line });
        } else if (ann.type === 'note') {
          // Sticky note badge with wrapped text
          const fontSize = Math.max(8, 10 * scaleRef);
          const pad = 6 * scaleRef;
          const boxW = Math.min(dispW * 0.32, 160 * scaleRef);
          const lines = wrapText(ann.text, fontRegular, fontSize, boxW - pad * 2);
          const boxH = Math.max(24 * scaleRef, lines.length * fontSize * 1.3 + pad * 2);
          const top = at(ann.x, ann.y);
          page.drawRectangle({
            x: top.x, y: top.y - boxH, width: boxW, height: boxH,
            color: rgb(1, 0.96, 0.65), borderColor: rgb(0.85, 0.65, 0.08), borderWidth: 1, opacity: 0.96,
          });
          for (const [li, line] of lines.entries()) {
            await drawTextLine(page, line, {
              x: top.x + pad, y: top.y - pad - fontSize - li * fontSize * 1.3, size: fontSize, font: fontRegular, color: rgb(0.18, 0.14, 0.04),
            });
          }
        } else if (ann.type === 'image') {
          const box = boxOf(ann.x, ann.y, ann.w, ann.h);
          const img = await embedAnyImage(out, ann.dataUrl);
          // Keep the picture's proportions, exactly like the on-screen preview
          const fit = Math.min(box.width / img.width, box.height / img.height);
          const width = img.width * fit;
          const height = img.height * fit;
          page.drawImage(img, {
            x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height, opacity: ann.opacity,
          });
        }
      }
    });
  }

  return out.save({ useObjectStreams: true });
}
