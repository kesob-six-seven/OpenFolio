import mammoth from 'mammoth';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import html2canvas from 'html2canvas';
import { PDFDocument } from 'pdf-lib';
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  AlignmentType,
  ExternalHyperlink,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
  ImageRun,
  ShadingType,
} from 'docx';
import DOMPurify from 'dompurify';
import type { CellMeta, SheetData, SlideData } from '../types';
import { Workbook, FormulaError, isValidFormula, parseTypedNumber } from './formula';
import { canvasBytes } from './pdfText';
import { escapeHtml, uid } from './format';

/** Parse .docx into clean editable semantic HTML */
export async function parseDocxToHtml(bytes: Uint8Array): Promise<{ html: string; warnings: string[] }> {
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const result = await mammoth.convertToHtml(
    { arrayBuffer: buf },
    {
      convertImage: mammoth.images.imgElement((image) => {
        return image.read('base64').then((b64) => ({
          src: `data:${image.contentType};base64,${b64}`,
        }));
      }),
    },
  );
  const clean = DOMPurify.sanitize(result.value, {
    ADD_ATTR: ['style', 'target'],
  });
  return {
    html: clean || '<p></p>',
    warnings: result.messages.map((m) => m.message),
  };
}

/** Parse .odt (OpenDocument Text) zip XML into editable HTML */
export async function parseOdtToHtml(bytes: Uint8Array): Promise<string> {
  const zip = await JSZip.loadAsync(bytes);
  const xmlFile = zip.file('content.xml');
  if (!xmlFile) throw new Error('Invalid ODT file: missing content.xml');
  const xmlText = await xmlFile.async('string');
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  const body = doc.getElementsByTagName('office:text')[0];
  if (!body) return '<p></p>';

  const parts: string[] = [];

  const escapeHtml = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const walkInline = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return escapeHtml(node.textContent || '');
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as Element;
    const tag = el.tagName;
    if (tag === 'text:s') return ' ';
    if (tag === 'text:tab') return '    ';
    if (tag === 'text:line-break') return '<br/>';
    const inner = Array.from(el.childNodes).map(walkInline).join('');
    if (tag === 'text:a') {
      const href = el.getAttribute('xlink:href') || '#';
      return `<a href="${escapeHtml(href)}">${inner}</a>`;
    }
    return inner;
  };

  for (const child of Array.from(body.children)) {
    const tag = child.tagName;
    if (tag === 'text:h') {
      const lvl = Math.min(6, Math.max(1, parseInt(child.getAttribute('text:outline-level') || '1', 10)));
      parts.push(`<h${lvl}>${walkInline(child)}</h${lvl}>`);
    } else if (tag === 'text:p') {
      const html = walkInline(child);
      parts.push(`<p>${html}</p>`);
    } else if (tag === 'text:list') {
      const items = Array.from(child.getElementsByTagName('text:list-item')).map(
        (li) => `<li>${Array.from(li.children).map((p) => walkInline(p)).join(' ')}</li>`,
      );
      parts.push(`<ul>${items.join('')}</ul>`);
    } else if (tag === 'table:table') {
      const rows = Array.from(child.getElementsByTagName('table:table-row')).map((tr) => {
        const cells = Array.from(tr.getElementsByTagName('table:table-cell')).map(
          (td) => `<td>${Array.from(td.children).map((p) => walkInline(p)).join('<br/>')}</td>`,
        );
        return `<tr>${cells.join('')}</tr>`;
      });
      parts.push(`<table>${rows.join('')}</table>`);
    }
  }

  return DOMPurify.sanitize(parts.join('\n') || '<p></p>');
}

/** Parse .pptx (PowerPoint) zip XML into editable slide cards */
export async function parsePptxToSlides(bytes: Uint8Array): Promise<SlideData[]> {
  const zip = await JSZip.loadAsync(bytes);
  const slidePaths = Object.keys(zip.files)
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
    .sort((a, b) => {
      const na = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
      const nb = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
      return na - nb;
    });

  if (slidePaths.length === 0) throw new Error('No slides found inside this PPTX archive.');

  const parser = new DOMParser();
  const slides: SlideData[] = [];

  for (let idx = 0; idx < slidePaths.length; idx++) {
    const path = slidePaths[idx];
    const slideNum = path.match(/slide(\d+)\.xml/i)?.[1] || String(idx + 1);
    const xml = await zip.file(path)!.async('string');
    const doc = parser.parseFromString(xml, 'application/xml');

    const paragraphs: string[] = [];
    const pEls = doc.getElementsByTagName('a:p');
    for (const p of Array.from(pEls)) {
      const texts = Array.from(p.getElementsByTagName('a:t')).map((t) => t.textContent || '').join('');
      const trimmed = texts.trim();
      if (trimmed) paragraphs.push(trimmed);
    }

    // Read speaker notes if present
    let notes = '';
    const notesPath = `ppt/notesSlides/notesSlide${slideNum}.xml`;
    if (zip.file(notesPath)) {
      const nXml = await zip.file(notesPath)!.async('string');
      const nDoc = parser.parseFromString(nXml, 'application/xml');
      const nParas = Array.from(nDoc.getElementsByTagName('a:p'))
        .map((p) => Array.from(p.getElementsByTagName('a:t')).map((t) => t.textContent || '').join('').trim())
        .filter((s) => s && !/^\d+$/.test(s));
      notes = nParas.join('\n');
    }

    // Read linked images from slide rels
    const images: string[] = [];
    const relsPath = `ppt/slides/_rels/slide${slideNum}.xml.rels`;
    if (zip.file(relsPath)) {
      const rXml = await zip.file(relsPath)!.async('string');
      const rDoc = parser.parseFromString(rXml, 'application/xml');
      for (const rel of Array.from(rDoc.getElementsByTagName('Relationship'))) {
        const type = rel.getAttribute('Type') || '';
        const target = rel.getAttribute('Target') || '';
        if (type.includes('/image') && target) {
          const mediaPath = target.startsWith('../')
            ? `ppt/${target.slice(3)}`
            : target.startsWith('/')
              ? target.slice(1)
              : `ppt/slides/${target}`;
          const mediaFile = zip.file(mediaPath);
          if (mediaFile && images.length < 4) {
            const ext = mediaPath.split('.').pop()?.toLowerCase() || 'png';
            if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext)) {
              const b64 = await mediaFile.async('base64');
              const mime = ext === 'jpg' ? 'jpeg' : ext;
              images.push(`data:image/${mime};base64,${b64}`);
            }
          }
        }
      }
    }

    slides.push({
      id: uid('slide'),
      title: paragraphs[0] || `Slide ${idx + 1}`,
      body: paragraphs.slice(1).join('\n'),
      notes,
      images,
    });
  }

  return slides;
}

function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // Older Excel versions save CSV files in the Windows character set
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Parse spreadsheet (.xlsx, .xls, .csv, .tsv, .ods) into SheetData[] */
export function parseSpreadsheet(bytes: Uint8Array, fallbackName = 'Sheet1'): SheetData[] {
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  const isOle = bytes[0] === 0xd0 && bytes[1] === 0xcf;
  const text = isZip || isOle || bytes[0] === 0x09 ? null : decodeText(bytes);
  const isCsv = text !== null && !/^\s*(<|ID;P|\{\\rtf)/.test(text);
  const wb = isCsv
    ? // raw: keep every value exactly as written (dates, leading zeros, long numbers)
      XLSX.read(text, { type: 'string', raw: true })
    : XLSX.read(bytes, { type: 'array', cellFormula: true, cellNF: true, xlfn: true, sheetStubs: false });

  if (!wb.SheetNames.length) {
    return [{ name: fallbackName, rows: Array.from({ length: 8 }, () => Array<string>(5).fill('')) }];
  }
  return wb.SheetNames.map((sheetName) => {
    const ws = wb.Sheets[sheetName] ?? {};
    const cells = Object.keys(ws).filter((k) => !k.startsWith('!')).map((k) => ({ ...XLSX.utils.decode_cell(k), cell: ws[k] as XLSX.CellObject }));
    const name = isCsv ? fallbackName.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Sheet1' : sheetName;
    // Always start at A1, so that formulas and cell names match the file
    let rowCount = 0;
    let colCount = 5;
    for (const { r, c, cell } of cells) {
      if (cell.v === undefined && !cell.f) continue;
      rowCount = Math.max(rowCount, r + 1);
      colCount = Math.max(colCount, c + 1);
    }
    const rows = Array.from({ length: rowCount || 8 }, () => Array<string>(colCount).fill(''));
    if (isCsv) {
      for (const { r, c, cell } of cells) rows[r][c] = String(cell.v ?? '');
      return { name, rows };
    }
    const meta: (CellMeta | undefined)[][] = rows.map(() => []);
    for (const { r, c, cell } of cells) {
      if (cell.v === undefined && !cell.f) continue;
      const shown = cell.t === 'e' ? cell.w ?? '#N/A' : cell.t === 'b' ? (cell.v ? 'TRUE' : 'FALSE') : cell.t === 's' ? String(cell.v) : cell.w ?? String(cell.v ?? '');
      const textValue = cell.f ? `=${cell.f}` : shown;
      rows[r][c] = textValue;
      meta[r][c] = {
        text: textValue,
        v: cell.t === 'e' ? shown : cell.v instanceof Date ? shown : cell.v ?? '',
        err: cell.t === 'e' ? shown : undefined,
        z: cell.z === undefined || cell.z === 'General' ? undefined : String(cell.z),
        literal: !cell.f && textValue.trim().startsWith('=') ? true : undefined,
      };
    }
    return { name, rows, meta };
  });
}

const ERROR_CODES: Record<string, number> = { '#NULL!': 0, '#DIV/0!': 7, '#VALUE!': 15, '#REF!': 23, '#NAME?': 29, '#NUM!': 36, '#N/A': 42 };

function typedCell(v: string | number | boolean | FormulaError): XLSX.CellObject {
  if (v instanceof FormulaError) return { t: 'e', v: ERROR_CODES[v.code] ?? 15 };
  if (typeof v === 'number') return { t: 'n', v };
  if (typeof v === 'boolean') return { t: 'b', v };
  return { t: 's', v };
}

function textToCell(text: string): XLSX.CellObject {
  const n = parseTypedNumber(text);
  if (n) return { t: 'n', v: n.value, ...(n.z ? { z: n.z } : {}) };
  return { t: 's', v: text };
}

/** A sheet name Excel accepts: no reserved characters, at most 31 characters, unique in the workbook */
export function safeSheetName(name: string, used: Set<string>): string {
  const base = name.replace(/[\\/?*[\]:]/g, ' ').replace(/^'+|'+$/g, '').trim().slice(0, 31) || 'Sheet';
  let candidate = base;
  for (let n = 2; used.has(candidate.toLowerCase()); n++) {
    const suffix = ` (${n})`;
    candidate = base.slice(0, 31 - suffix.length) + suffix;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function toWorksheet(rows: number, cols: number, cellAt: (r: number, c: number) => XLSX.CellObject | null): XLSX.WorkSheet {
  const ws: XLSX.WorkSheet = {};
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = cellAt(r, c);
      if (cell) ws[XLSX.utils.encode_cell({ r, c })] = cell;
    }
  }
  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(0, rows - 1), c: Math.max(0, cols - 1) } });
  return ws;
}

export function exportSheetsToXlsx(sheets: SheetData[]): Uint8Array {
  const wb = XLSX.utils.book_new();
  const calc = new Workbook(sheets);
  const used = new Set<string>();
  for (const sheet of sheets) {
    const cols = Math.max(1, ...sheet.rows.map((r) => r.length));
    const ws = toWorksheet(sheet.rows.length, cols, (r, c) => {
      const text = sheet.rows[r][c] ?? '';
      const meta = sheet.meta?.[r]?.[c];
      const unchanged = meta !== undefined && meta.text === text;
      if (!text && !unchanged) return null;
      const isFormula = text.trim().startsWith('=') && !(unchanged && meta.literal);
      if (isFormula) {
        const f = text.trim().slice(1).replace(/\bAVG\s*\(/gi, 'AVERAGE(');
        if (unchanged || isValidFormula(f)) return { ...typedCell(calc.value(sheet, r, c)), f, ...(meta?.z ? { z: meta.z } : {}) };
        return { t: 's', v: text };
      }
      if (unchanged) return { ...typedCell(meta.err ? new FormulaError(meta.err) : meta.v), ...(meta.z ? { z: meta.z } : {}) };
      const cell = textToCell(text);
      // A new number keeps the format of the cell it was typed into
      if (cell.t === 'n' && !cell.z && meta?.z && typeof meta.v === 'number' && !XLSX.SSF.is_date(meta.z)) cell.z = meta.z;
      return cell;
    });
    XLSX.utils.book_append_sheet(wb, ws, safeSheetName(sheet.name, used));
  }
  return new Uint8Array(XLSX.write(wb, { bookType: 'xlsx', type: 'array', compression: true }));
}

/** Rows of plain text (e.g. a table found in a PDF), one sheet per page. Never interpreted as formulas. */
export function tableRowsToXlsx(pages: string[][][]): Uint8Array {
  const wb = XLSX.utils.book_new();
  pages.forEach((rows, i) => {
    const ws = toWorksheet(rows.length, Math.max(1, ...rows.map((r) => r.length)), (r, c) => (rows[r][c] ? textToCell(rows[r][c]) : null));
    XLSX.utils.book_append_sheet(wb, ws, `Page ${i + 1}`);
  });
  return new Uint8Array(XLSX.write(wb, { bookType: 'xlsx', type: 'array', compression: true }));
}

export function toCsv(rows: string[][]): string {
  const quote = (v: string) => (/[",\r\n]|^\s|\s$/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lastCol = Math.max(0, ...rows.map((r) => r.reduce((last, v, c) => (v ? c + 1 : last), 0)));
  let lastRow = rows.length;
  while (lastRow > 0 && rows[lastRow - 1].every((v) => !v)) lastRow--;
  return rows
    .slice(0, lastRow)
    .map((r) => Array.from({ length: lastCol }, (_, c) => quote(r[c] ?? '')).join(','))
    .join('\r\n');
}

/** CSV with a byte-order mark, without which Excel garbles accents and non-Latin scripts */
export function exportSheetToCsv(rows: string[][]): string {
  return `\uFEFF${toCsv(rows)}`;
}

/** HTML table of the filled part of a sheet, for PDF export */
export function rowsToHtmlTable(rows: string[][], fontSizePx: number): string {
  let lastRow = 0;
  let lastCol = 0;
  rows.forEach((row, r) => row.forEach((v, c) => {
    if (!v) return;
    lastRow = Math.max(lastRow, r + 1);
    lastCol = Math.max(lastCol, c + 1);
  }));
  const body = rows
    .slice(0, lastRow)
    .map((row, r) => `<tr>${row.slice(0, lastCol).map((v) => (r === 0 ? `<th>${escapeHtml(v)}</th>` : `<td>${escapeHtml(v)}</td>`)).join('')}</tr>`)
    .join('');
  return `<table class="sheet-table" style="font-size:${fontSizePx}px;">${body}</table>`;
}

/** Parse CSS hex/rgb color to 6-char hex string for docx library */
function cssColorToHex(color?: string | null): string | undefined {
  if (!color) return undefined;
  const c = color.trim().toLowerCase();
  if (c.startsWith('#')) {
    const h = c.slice(1);
    return h.length === 3
      ? h
          .split('')
          .map((ch) => ch + ch)
          .join('')
          .toUpperCase()
      : h.slice(0, 6).toUpperCase();
  }
  const m = c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (m) {
    return [m[1], m[2], m[3]]
      .map((v) => Math.max(0, Math.min(255, parseInt(v, 10))).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
  }
  return undefined;
}

function getAlignment(el: Element): (typeof AlignmentType)[keyof typeof AlignmentType] | undefined {
  const align = (el as HTMLElement).style?.textAlign;
  if (align === 'center') return AlignmentType.CENTER;
  if (align === 'right') return AlignmentType.RIGHT;
  if (align === 'justify') return AlignmentType.JUSTIFIED;
  if (align === 'left') return AlignmentType.LEFT;
  return undefined;
}

interface RunStyle {
  bold?: boolean;
  italics?: boolean;
  underline?: boolean;
  strike?: boolean;
  color?: string;
  highlight?: string;
  font?: string;
  size?: number; // half-points
}

async function dataUrlToBytes(url: string): Promise<{ bytes: Uint8Array; type: 'png' | 'jpg' | 'gif' | 'bmp'; width: number; height: number } | null> {
  try {
    const resp = await fetch(url);
    const blob = await resp.blob();
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const mime = blob.type.toLowerCase();
    const type: 'png' | 'jpg' | 'gif' | 'bmp' = mime.includes('png')
      ? 'png'
      : mime.includes('gif')
        ? 'gif'
        : mime.includes('bmp')
          ? 'bmp'
          : 'jpg';
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const maxW = 520;
    const scale = Math.min(1, maxW / Math.max(1, img.naturalWidth));
    return {
      bytes,
      type,
      width: Math.max(40, Math.round(img.naturalWidth * scale)),
      height: Math.max(30, Math.round(img.naturalHeight * scale)),
    };
  } catch {
    return null;
  }
}

async function collectInlineChildren(
  node: Node,
  style: RunStyle = {},
): Promise<(TextRun | ExternalHyperlink | ImageRun)[]> {
  const out: (TextRun | ExternalHyperlink | ImageRun)[] = [];

  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent || '';
    if (text) {
      out.push(
        new TextRun({
          text,
          bold: style.bold,
          italics: style.italics,
          underline: style.underline ? {} : undefined,
          strike: style.strike,
          color: style.color,
          shading: style.highlight
            ? { type: ShadingType.SOLID, fill: style.highlight, color: style.highlight }
            : undefined,
          font: style.font,
          size: style.size,
        }),
      );
    }
    return out;
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return out;
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === 'br') {
    out.push(new TextRun({ break: 1 }));
    return out;
  }

  if (tag === 'img') {
    const src = el.getAttribute('src') || '';
    if (src.startsWith('data:image/')) {
      const imgData = await dataUrlToBytes(src);
      if (imgData) {
        out.push(
          new ImageRun({
            data: imgData.bytes,
            type: imgData.type,
            transformation: { width: imgData.width, height: imgData.height },
          }),
        );
      }
    }
    return out;
  }

  const nextStyle: RunStyle = { ...style };
  if (tag === 'strong' || tag === 'b') nextStyle.bold = true;
  if (tag === 'em' || tag === 'i') nextStyle.italics = true;
  if (tag === 'u') nextStyle.underline = true;
  if (tag === 's' || tag === 'strike' || tag === 'del') nextStyle.strike = true;
  if (tag === 'code') {
    nextStyle.font = 'Courier New';
    nextStyle.color = '0F766E';
  }
  if (tag === 'mark') {
    nextStyle.highlight = cssColorToHex(el.style?.backgroundColor) || 'FEF08A';
  }
  const color = cssColorToHex(el.style?.color);
  if (color) nextStyle.color = color;
  const bg = cssColorToHex(el.style?.backgroundColor);
  if (bg && tag !== 'mark') nextStyle.highlight = bg;

  if (tag === 'a') {
    const href = el.getAttribute('href') || '';
    const linkChildren: TextRun[] = [];
    for (const child of Array.from(el.childNodes)) {
      const items = await collectInlineChildren(child, {
        ...nextStyle,
        color: nextStyle.color || '0F766E',
        underline: true,
      });
      for (const item of items) {
        if (item instanceof TextRun) linkChildren.push(item);
      }
    }
    if (href && linkChildren.length) {
      out.push(new ExternalHyperlink({ link: href, children: linkChildren }));
    } else {
      out.push(...linkChildren);
    }
    return out;
  }

  for (const child of Array.from(el.childNodes)) {
    out.push(...(await collectInlineChildren(child, nextStyle)));
  }
  return out;
}

/** Export rich HTML back to a real, standards-compliant .docx file */
export async function exportHtmlToDocx(html: string, title = 'Document'): Promise<Uint8Array> {
  const parser = new DOMParser();
  const docDom = parser.parseFromString(`<body>${html}</body>`, 'text/html');
  const body = docDom.body;
  const children: (Paragraph | Table)[] = [];

  const headingMap: Record<string, (typeof HeadingLevel)[keyof typeof HeadingLevel]> = {
    h1: HeadingLevel.HEADING_1,
    h2: HeadingLevel.HEADING_2,
    h3: HeadingLevel.HEADING_3,
    h4: HeadingLevel.HEADING_4,
    h5: HeadingLevel.HEADING_5,
    h6: HeadingLevel.HEADING_6,
  };

  const processList = async (listEl: Element, ordered: boolean, level = 0) => {
    let idx = 1;
    for (const li of Array.from(listEl.children)) {
      if (li.tagName.toLowerCase() !== 'li') continue;
      const runs: (TextRun | ExternalHyperlink | ImageRun)[] = [];
      if (ordered) {
        runs.push(
          new TextRun({
            text: `${idx}. `,
            bold: true,
          }),
        );
      }
      idx++;
      const nestedLists: Element[] = [];
      for (const child of Array.from(li.childNodes)) {
        if (
          child.nodeType === Node.ELEMENT_NODE &&
          ['ul', 'ol'].includes((child as Element).tagName.toLowerCase())
        ) {
          nestedLists.push(child as Element);
        } else {
          runs.push(...(await collectInlineChildren(child)));
        }
      }
      children.push(
        new Paragraph({
          children: runs,
          bullet: ordered ? undefined : { level },
          indent: ordered ? { left: 360 * (level + 1) } : undefined,
          spacing: { after: 80 },
        }),
      );
      for (const nl of nestedLists) {
        await processList(nl, nl.tagName.toLowerCase() === 'ol', level + 1);
      }
    }
  };

  for (const node of Array.from(body.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      const t = node.textContent?.trim();
      if (t) children.push(new Paragraph({ children: [new TextRun(t)] }));
      continue;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (headingMap[tag]) {
      children.push(
        new Paragraph({
          heading: headingMap[tag],
          alignment: getAlignment(el),
          children: await collectInlineChildren(el),
          spacing: { before: 200, after: 120 },
        }),
      );
    } else if (tag === 'p' || tag === 'div') {
      children.push(
        new Paragraph({
          alignment: getAlignment(el),
          children: await collectInlineChildren(el),
          spacing: { after: 120 },
        }),
      );
    } else if (tag === 'ul' || tag === 'ol') {
      await processList(el, tag === 'ol', 0);
    } else if (tag === 'blockquote') {
      children.push(
        new Paragraph({
          children: await collectInlineChildren(el, { italics: true, color: '52525B' }),
          indent: { left: 480 },
          border: {
            left: { style: BorderStyle.SINGLE, size: 12, color: '0F766E', space: 12 },
          },
          spacing: { before: 120, after: 120 },
        }),
      );
    } else if (tag === 'pre') {
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: el.textContent || '',
              font: 'Courier New',
              size: 19,
            }),
          ],
          shading: { type: ShadingType.SOLID, fill: 'F4F4F5', color: 'F4F4F5' },
          spacing: { before: 120, after: 120 },
        }),
      );
    } else if (tag === 'hr') {
      children.push(
        new Paragraph({
          border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'D4D4D8' } },
          spacing: { before: 160, after: 160 },
        }),
      );
    } else if (tag === 'table') {
      const trEls = Array.from(el.querySelectorAll('tr'));
      const rows: TableRow[] = [];
      for (const tr of trEls) {
        const cellEls = Array.from(tr.querySelectorAll('th, td'));
        const cells: TableCell[] = [];
        for (const td of cellEls) {
          const isHeader = td.tagName.toLowerCase() === 'th';
          cells.push(
            new TableCell({
              shading: isHeader
                ? { type: ShadingType.SOLID, fill: 'F4F4F5', color: 'F4F4F5' }
                : undefined,
              margins: { top: 80, bottom: 80, left: 120, right: 120 },
              children: [
                new Paragraph({
                  children: await collectInlineChildren(td, { bold: isHeader }),
                }),
              ],
            }),
          );
        }
        if (cells.length) rows.push(new TableRow({ children: cells }));
      }
      if (rows.length) {
        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows,
          }),
        );
      }
    } else if (tag === 'img') {
      const runs = await collectInlineChildren(el);
      children.push(new Paragraph({ children: runs }));
    } else {
      children.push(
        new Paragraph({
          children: await collectInlineChildren(el),
          spacing: { after: 100 },
        }),
      );
    }
  }

  if (children.length === 0) {
    children.push(new Paragraph({ children: [new TextRun('')] }));
  }

  const docx = new Document({
    title,
    creator: 'OpenFolio',
    sections: [{ children }],
  });
  const blob = await Packer.toBlob(docx);
  return new Uint8Array(await blob.arrayBuffer());
}

/** Vertical spans (CSS px) that must not be cut by a page break: text lines, table rows, pictures */
function collectUnbreakable(host: HTMLElement, pageHeight: number): { top: number; bottom: number }[] {
  const origin = host.getBoundingClientRect().top;
  const spans: { top: number; bottom: number }[] = [];
  const add = (r: DOMRect) => {
    if (r.height > 0 && r.height <= pageHeight) spans.push({ top: r.top - origin, bottom: r.bottom - origin });
  };
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (walker.nextNode()) {
    if (!walker.currentNode.textContent?.trim()) continue;
    range.selectNodeContents(walker.currentNode);
    for (const r of Array.from(range.getClientRects())) add(r);
  }
  host.querySelectorAll('tr, img, svg, section, h1, h2, h3, h4').forEach((el) => {
    const r = el.getBoundingClientRect();
    // A heading stays together with the start of the text below it
    if (/^H\d$/.test(el.tagName) && el.nextElementSibling) add(new DOMRect(r.x, r.y, r.width, r.height + 36));
    else add(r);
  });
  return spans.sort((a, b) => a.top - b.top);
}

/** Chooses page breaks that fall between lines instead of through them */
function planPages(total: number, pageHeight: number, spans: { top: number; bottom: number }[]): { top: number; height: number }[] {
  const pages: { top: number; height: number }[] = [];
  let top = 0;
  while (top < total - 1) {
    let end = Math.min(total, top + pageHeight);
    if (end < total) {
      // Moving the break up can bring it into another span, so repeat until it is clear
      for (let moved = true; moved; ) {
        moved = false;
        for (const s of spans) {
          if (s.top >= end) break;
          if (s.bottom > end + 0.5 && s.top > top + 1) {
            end = s.top;
            moved = true;
            break;
          }
        }
      }
    }
    end = Math.max(end, top + 1);
    pages.push({ top, height: end - top });
    top = end;
  }
  return pages;
}

/**
 * Renders formatted HTML to a crisp multi-page A4 PDF using html2canvas + pdf-lib.
 * Wide content (large tables) switches to landscape and is scaled to fit the page.
 */
export async function exportHtmlToPdf(html: string, title = 'Document'): Promise<Uint8Array> {
  const PX_TO_PT = 0.75;
  const margin = { x: 64, y: 56 };
  const host = document.createElement('div');
  host.className = 'doc-prose pdf-export';
  host.innerHTML = DOMPurify.sanitize(html, { ADD_ATTR: ['style'] });
  Object.assign(host.style, { position: 'absolute', left: '0', top: '0', zIndex: '-1', background: '#ffffff', pointerEvents: 'none' });

  // Clip the working copy so that it never affects the visible page
  const stage = document.createElement('div');
  stage.setAttribute('data-pdf-export', '');
  stage.setAttribute('aria-hidden', 'true');
  Object.assign(stage.style, { position: 'fixed', left: '-20000px', top: '0' });
  stage.appendChild(host);
  document.body.appendChild(stage);

  try {
    await document.fonts.ready;
    await Promise.all(
      Array.from(host.querySelectorAll('img')).map((img) => (img.complete ? null : img.decode().catch(() => null))),
    );

    // A4 at 96 dpi: 794 x 1123
    const fits = (width: number) => {
      host.style.width = `${width}px`;
      return host.scrollWidth <= width + 1;
    };
    let [paperW, paperH] = [794, 1123];
    let contentW = paperW - margin.x * 2;
    if (!fits(contentW)) {
      [paperW, paperH] = [1123, 794];
      contentW = paperW - margin.x * 2;
      if (!fits(contentW)) {
        contentW = host.scrollWidth;
        host.style.width = `${contentW}px`;
      }
    }
    const shrink = (paperW - margin.x * 2) / contentW;
    const pageHeight = (paperH - margin.y * 2) / shrink;
    const total = Math.max(1, Math.ceil(host.scrollHeight));
    const pages = planPages(total, pageHeight, collectUnbreakable(host, pageHeight));

    const pdf = await PDFDocument.create();
    pdf.setTitle(title);
    pdf.setCreator('OpenFolio');

    // Browsers limit how large one canvas may be, so render a few pages at a time
    const scale = Math.min(2, 4096 / contentW);
    const maxPx = Math.min(12000, 40_000_000 / (contentW * scale));
    for (let first = 0; first < pages.length; ) {
      let last = first;
      while (last + 1 < pages.length && (pages[last + 1].top + pages[last + 1].height - pages[first].top) * scale <= maxPx) last++;
      const top = pages[first].top;
      const height = pages[last].top + pages[last].height - top;
      const canvas = await html2canvas(host, {
        scale,
        x: 0,
        y: top,
        width: contentW,
        height,
        windowWidth: Math.max(1280, contentW),
        useCORS: true,
        backgroundColor: '#ffffff',
        logging: false,
        // Do not copy the whole app for every batch
        ignoreElements: (el) => el.id === 'root',
      });
      for (let i = first; i <= last; i++) {
        const sy = Math.round((pages[i].top - top) * scale);
        const sh = Math.max(1, Math.min(canvas.height - sy, Math.round(pages[i].height * scale)));
        const slice = document.createElement('canvas');
        slice.width = canvas.width;
        slice.height = sh;
        const ctx = slice.getContext('2d');
        if (!ctx) throw new Error('Canvas 2D unavailable');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, slice.width, slice.height);
        ctx.drawImage(canvas, 0, sy, canvas.width, sh, 0, 0, canvas.width, sh);
        const embedded = await pdf.embedJpg(await canvasBytes(slice, 'image/jpeg', 0.92));
        const page = pdf.addPage([paperW * PX_TO_PT, paperH * PX_TO_PT]);
        const h = pages[i].height * shrink * PX_TO_PT;
        page.drawImage(embedded, {
          x: margin.x * PX_TO_PT,
          y: (paperH - margin.y) * PX_TO_PT - h,
          width: contentW * shrink * PX_TO_PT,
          height: h,
        });
        slice.width = 0;
      }
      canvas.width = 0;
      first = last + 1;
    }
    return await pdf.save({ useObjectStreams: true });
  } finally {
    stage.remove();
  }
}

export function exportStandaloneHtml(bodyHtml: string, title = 'Document'): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${title.replace(/</g, '&lt;')}</title>
<style>
  body { max-width: 800px; margin: 48px auto; padding: 0 24px; font-family: system-ui, -apple-system, sans-serif; line-height: 1.65; color: #18181b; }
  h1, h2, h3 { line-height: 1.25; }
  table { border-collapse: collapse; width: 100%; margin: 1em 0; }
  th, td { border: 1px solid #d4d4d8; padding: 8px 10px; text-align: left; }
  th { background: #f4f4f5; }
  blockquote { border-left: 3px solid #0f766e; padding-left: 1rem; color: #52525b; }
  pre { background: #18181b; color: #f4f4f5; padding: 14px; border-radius: 6px; overflow-x: auto; }
  img { max-width: 100%; height: auto; }
</style>
</head>
<body>
${bodyHtml}
</body>
</html>`;
}
