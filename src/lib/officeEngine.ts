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
import type { SheetData, SlideData } from '../types';
import { uid } from './format';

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

/** Parse spreadsheet (.xlsx, .xls, .csv, .tsv, .ods) into SheetData[] */
export function parseSpreadsheet(bytes: Uint8Array, fallbackName = 'Sheet1'): SheetData[] {
  const wb = XLSX.read(bytes, { type: 'array' });
  if (!wb.SheetNames.length) {
    return [{ name: fallbackName, rows: [['', '', ''], ['', '', '']] }];
  }
  return wb.SheetNames.map((name) => {
    const ws = wb.Sheets[name];
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
      raw: false,
    });
    const maxCols = Math.max(5, ...aoa.map((r) => r.length));
    const rows = aoa.map((r) => {
      const normalized = r.map((cell) => (cell == null ? '' : String(cell)));
      while (normalized.length < maxCols) normalized.push('');
      return normalized;
    });
    if (rows.length === 0) {
      return {
        name,
        rows: Array.from({ length: 8 }, () => Array(maxCols).fill('')),
      };
    }
    return { name, rows };
  });
}

export function exportSheetsToXlsx(sheets: SheetData[]): Uint8Array {
  const wb = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(sheet.rows);
    const safeName = sheet.name.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Sheet';
    XLSX.utils.book_append_sheet(wb, ws, safeName);
  }
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Uint8Array(out);
}

export function exportSheetToCsv(sheet: SheetData): string {
  const ws = XLSX.utils.aoa_to_sheet(sheet.rows);
  return XLSX.utils.sheet_to_csv(ws);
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

/**
 * Render an off-screen formatted HTML container to a crisp multi-page A4 PDF
 * using html2canvas + pdf-lib. Great for exporting DOCX/ODT/MD/HTML/PPTX/CSV -> PDF.
 */
export async function exportHtmlToPdf(html: string, title = 'Document'): Promise<Uint8Array> {
  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-10000px';
  host.style.top = '0';
  host.style.width = '794px'; // A4 width at 96 dpi
  host.style.padding = '56px 64px';
  host.style.background = '#ffffff';
  host.style.color = '#18181b';
  host.style.boxSizing = 'border-box';
  host.className = 'doc-prose';
  host.innerHTML = DOMPurify.sanitize(html, { ADD_ATTR: ['style'] });

  document.body.appendChild(host);
  try {
    const canvas = await html2canvas(host, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
    });

    const pdf = await PDFDocument.create();
    pdf.setTitle(title);
    pdf.setCreator('OpenFolio');

    // A4 in points
    const pageW = 595.28;
    const pageH = 841.89;
    const sliceHeightPx = Math.floor((canvas.width * pageH) / pageW);

    let yOffset = 0;
    while (yOffset < canvas.height) {
      const remaining = canvas.height - yOffset;
      const chunkH = Math.min(sliceHeightPx, remaining);

      const pageCanvas = document.createElement('canvas');
      pageCanvas.width = canvas.width;
      pageCanvas.height = chunkH;
      const ctx = pageCanvas.getContext('2d');
      if (!ctx) break;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
      ctx.drawImage(canvas, 0, yOffset, canvas.width, chunkH, 0, 0, canvas.width, chunkH);

      const imgBytes = await new Promise<Uint8Array>((resolve, reject) => {
        pageCanvas.toBlob(
          (b) => (b ? b.arrayBuffer().then((ab) => resolve(new Uint8Array(ab)), reject) : reject(new Error('Encode failed'))),
          'image/jpeg',
          0.92,
        );
      });
      const embedded = await pdf.embedJpg(imgBytes);
      const drawH = (chunkH * pageW) / canvas.width;
      const page = pdf.addPage([pageW, pageH]);
      page.drawImage(embedded, {
        x: 0,
        y: pageH - drawH,
        width: pageW,
        height: drawH,
      });

      yOffset += chunkH;
    }

    return pdf.save({ useObjectStreams: true });
  } finally {
    document.body.removeChild(host);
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
