import * as pdfjsLib from 'pdfjs-dist';
import { PASSWORD_REQUIRED_MESSAGE } from './pdfLoad';
// Bundle the worker locally with Vite so the app works 100% offline with zero CDN dependency
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

export type PDFDocumentProxy = pdfjsLib.PDFDocumentProxy;

/**
 * Loads a PDF safely by cloning bytes first, because pdf.js transfers
 * the underlying ArrayBuffer to its worker thread and detaches the original.
 */
export async function loadPdfDocument(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const task = pdfjsLib.getDocument({
    data: copy,
    useSystemFonts: true,
    isEvalSupported: false,
  });
  try {
    return await task.promise;
  } catch (e) {
    if ((e as Error).name === 'PasswordException') throw new Error(PASSWORD_REQUIRED_MESSAGE);
    if ((e as Error).name === 'InvalidPDFException') throw new Error('This file is damaged or is not a valid PDF. Try Repair PDF.');
    throw e;
  }
}

export interface RenderPageOptions {
  scale?: number;
  rotation?: number; // extra rotation degrees (0, 90, 180, 270)
  grayscale?: boolean;
  background?: string;
}

export async function renderPdfPageToCanvas(
  pdf: PDFDocumentProxy,
  pageNumber: number, // 1-based
  options: RenderPageOptions = {},
): Promise<{ canvas: HTMLCanvasElement; width: number; height: number; baseWidth: number; baseHeight: number }> {
  const page = await pdf.getPage(pageNumber);
  const extraRot = options.rotation ?? 0;
  const totalRotation = (page.rotate + extraRot) % 360;
  const baseViewport = page.getViewport({ scale: 1, rotation: totalRotation });
  const scale = options.scale ?? 1.5;
  const viewport = page.getViewport({ scale, rotation: totalRotation });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas 2D context is unavailable');

  ctx.fillStyle = options.background ?? '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvasContext: ctx,
    viewport,
  }).promise;

  if (options.grayscale) {
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
      d[i] = lum;
      d[i + 1] = lum;
      d[i + 2] = lum;
    }
    ctx.putImageData(imgData, 0, 0);
  }

  return {
    canvas,
    width: canvas.width,
    height: canvas.height,
    baseWidth: baseViewport.width,
    baseHeight: baseViewport.height,
  };
}

export async function renderPdfPageToDataUrl(
  pdf: PDFDocumentProxy,
  pageNumber: number,
  options: RenderPageOptions & { format?: 'image/png' | 'image/jpeg' | 'image/webp'; quality?: number } = {},
): Promise<string> {
  const { canvas } = await renderPdfPageToCanvas(pdf, pageNumber, options);
  const format = options.format ?? 'image/jpeg';
  const quality = options.quality ?? 0.85;
  return canvas.toDataURL(format, format === 'image/png' ? undefined : quality);
}

export async function extractPdfPageText(pdf: PDFDocumentProxy, pageNumber: number): Promise<string> {
  const page = await pdf.getPage(pageNumber);
  const content = await page.getTextContent();
  return content.items
    .map((item) => ('str' in item ? item.str : ''))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}
