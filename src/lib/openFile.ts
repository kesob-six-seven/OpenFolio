import type { OpenDocument } from '../types';
import { detectDocKind } from './fileDetect';
import { fileToUint8Array, getExtension, uid } from './format';
import {
  parseDocxToHtml,
  parseOdtToHtml,
  parsePptxToSlides,
  parseSpreadsheet,
} from './officeEngine';

/**
 * Unified loader that opens any supported local file into an editable OpenDocument.
 */
export async function loadFileAsOpenDocument(file: File): Promise<OpenDocument> {
  const kind = detectDocKind(file.name, file.type);
  const ext = getExtension(file.name) || (kind === 'pdf' ? 'pdf' : 'txt');
  const bytes = await fileToUint8Array(file);

  const base: OpenDocument = {
    id: uid('doc'),
    name: file.name,
    kind,
    ext,
    mimeType: file.type || 'application/octet-stream',
    originalSize: file.size,
    dirty: false,
    updatedAt: Date.now(),
  };

  if (kind === 'pdf') {
    return { ...base, mimeType: 'application/pdf', bytes };
  }

  if (kind === 'image') {
    return {
      ...base,
      mimeType: file.type || `image/${ext === 'jpg' ? 'jpeg' : ext}`,
      bytes,
    };
  }

  if (kind === 'docx') {
    if (ext === 'doc') {
      // Legacy binary Word .doc — extract readable strings gracefully and let user edit/re-save as .docx
      const decoder = new TextDecoder('utf-8', { fatal: false });
      const raw = decoder.decode(bytes);
      const readable = raw.replace(/[^\x20-\x7E\n\r\t]/g, ' ').replace(/\s{3,}/g, '\n\n').trim();
      const paragraphs = readable
        .split(/\n{2,}/)
        .filter((p) => p.length > 3)
        .slice(0, 400)
        .map((p) => `<p>${p.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`)
        .join('');
      return {
        ...base,
        bytes,
        html: paragraphs || '<p>Legacy binary .doc files have limited browser support. Save as .docx for full formatting fidelity.</p>',
        notice:
          'Legacy .doc format opened in text-recovery mode. For full formatting, re-save as .docx in Word/LibreOffice, or edit here and export as .docx.',
      };
    }
    const { html, warnings } = await parseDocxToHtml(bytes);
    return {
      ...base,
      bytes,
      html,
      notice: warnings.length > 0 ? `Imported in editable flow mode (${warnings.length} minor style note${warnings.length > 1 ? 's' : ''}). Exporting saves a clean .docx file.` : undefined,
    };
  }

  if (kind === 'odt') {
    const html = await parseOdtToHtml(bytes);
    return {
      ...base,
      bytes,
      html,
      notice: 'ODT opened in editable rich-text mode. You can export changes as .docx, .pdf, .html, or .md.',
    };
  }

  if (kind === 'spreadsheet') {
    const sheets = parseSpreadsheet(bytes, file.name.replace(/\.[^.]+$/, '') || 'Sheet1');
    return {
      ...base,
      bytes,
      sheets,
      notice:
        ext === 'xls' || ext === 'ods'
          ? `Opened ${ext.toUpperCase()} workbook. Saving exports as standard .xlsx or .csv.`
          : undefined,
    };
  }

  if (kind === 'pptx') {
    const slides = await parsePptxToSlides(bytes);
    return {
      ...base,
      bytes,
      slides,
      notice:
        'PPTX opened in editable slide-content mode (titles, text, images, speaker notes). Export edited slides as PDF, HTML, or text.',
    };
  }

  // Markdown, HTML, plain text, code
  const text = await file.text();
  return {
    ...base,
    text,
    language: ext,
  };
}
