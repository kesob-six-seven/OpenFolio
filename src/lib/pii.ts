import { loadPdfDocument } from './pdfEngine';
import { getTextLines, lineRangeToRect, type NormRect, type TextLine } from './pdfLines';

export interface PiiFinding {
  id: string;
  kind: 'Aadhaar' | 'PAN' | 'Email' | 'Phone' | 'Card' | 'SSN';
  match: string;
  pageNumber: number;
  /** Areas to cover, normalized to the displayed page. A value that wraps over two lines has two. */
  rects: NormRect[];
}

export interface PiiScan {
  findings: PiiFinding[];
  /** Pages without selectable text (scans/photos), which a text scan cannot check */
  pagesWithoutText: number[];
}

const PII_REGEXES: { kind: PiiFinding['kind']; regex: RegExp }[] = [
  { kind: 'Card', regex: /\b(?:\d{4}[\s-]?){3}\d{4}\b/g },
  { kind: 'Card', regex: /\b3[47]\d{2}[\s-]?\d{6}[\s-]?\d{5}\b/g },
  { kind: 'Aadhaar', regex: /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g },
  { kind: 'PAN', regex: /\b[A-Z]{5}\d{4}[A-Z]\b/gi },
  { kind: 'Email', regex: /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}/gu },
  { kind: 'SSN', regex: /\b\d{3}-\d{2}-\d{4}\b/g },
  { kind: 'Phone', regex: /(?:\+91[\s-]?|\b)[6-9]\d{4}[\s-]?\d{5}\b|(?:\+|\b)\d{1,3}[\s-]?\(?\d{3}\)?[\s-]?\d{3}[\s-]?\d{4}\b|\(?\b\d{3}\)?[\s-]\d{3}[\s-]\d{4}\b/g },
];
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}/u;

/** Length-preserving clean-up, so that match offsets still point at the original characters. */
function normalize(text: string): string {
  return text.replace(/[\u2010-\u2015\u2212\u00ad]/g, '-').replace(/[\u00a0\u2000-\u200b\u202f\u3000]/g, ' ');
}

function matchAll(text: string): { kind: PiiFinding['kind']; start: number; end: number }[] {
  const hits: { kind: PiiFinding['kind']; start: number; end: number }[] = [];
  for (const { kind, regex } of PII_REGEXES) {
    for (const m of text.matchAll(regex)) {
      const start = m.index;
      const end = start + m[0].length;
      // e.g. the first 12 digits of a 16-digit card number also look like an Aadhaar number
      if (!hits.some((h) => h.start <= start && h.end >= end)) hits.push({ kind, start, end });
    }
  }
  return hits;
}

function lastToken(t: string): string {
  return t.trimEnd().match(/\S+$/)?.[0] ?? '';
}

function firstToken(t: string): string {
  return t.trimStart().match(/^\S+/)?.[0] ?? '';
}

export async function findPiiInPdf(bytes: Uint8Array): Promise<PiiScan> {
  const pdf = await loadPdfDocument(bytes);
  const findings: PiiFinding[] = [];
  const pagesWithoutText: number[] = [];
  const add = (kind: PiiFinding['kind'], match: string, pageNumber: number, rects: NormRect[]) =>
    findings.push({ id: `pii_${findings.length}`, kind, match, pageNumber, rects });

  try {
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const vp = page.getViewport({ scale: 1 });
      const lines = await getTextLines(page, true);
      if (lines.length === 0) pagesWithoutText.push(p);
      const texts = lines.map((l) => normalize(l.text));
      const rect = (line: TextLine, start: number, end: number) => lineRangeToRect(line, start, end, vp.width, vp.height);

      lines.forEach((line, i) => {
        for (const h of matchAll(texts[i])) add(h.kind, line.text.slice(h.start, h.end), p, [rect(line, h.start, h.end)]);

        // Values that wrap onto the next line
        const next = lines[i + 1];
        if (!next || next.angle !== line.angle || next.baseline - line.baseline > 2.4 * line.size) return;
        const head = texts[i].trimEnd();
        const lead = texts[i + 1].length - texts[i + 1].trimStart().length;
        const wrapped = (kind: PiiFinding['kind'], start: number, endInNext: number) =>
          add(kind, `${line.text.slice(start, head.length)} ${next.text.slice(lead, endInNext)}`, p, [
            rect(line, start, head.length),
            rect(next, lead, endInNext),
          ]);

        const joined = `${head} ${texts[i + 1].trimStart()}`;
        for (const h of matchAll(joined)) {
          if ((h.kind === 'Card' || h.kind === 'Aadhaar') && h.start < head.length && h.end > head.length + 1) {
            wrapped(h.kind, h.start, h.end - head.length - 1 + lead);
          }
        }
        const [a, b] = [lastToken(head), firstToken(texts[i + 1])];
        const email = !EMAIL.test(a) && !EMAIL.test(b) ? (a + b).match(EMAIL) : null;
        if (email && email.index! < a.length && email.index! + email[0].length > a.length) {
          wrapped('Email', head.length - a.length + email.index!, lead + email.index! + email[0].length - a.length);
        }
      });

      // Answers typed into fillable form fields are not part of the page text
      for (const ann of (await page.getAnnotations()) as { fieldValue?: unknown; rect: number[] }[]) {
        const value = Array.isArray(ann.fieldValue) ? ann.fieldValue.join(' ') : ann.fieldValue;
        if (typeof value !== 'string' || !value) continue;
        const [x1, y1, x2, y2] = vp.convertToViewportRectangle(ann.rect) as number[];
        const box = {
          x: Math.min(x1, x2) / vp.width, y: Math.min(y1, y2) / vp.height,
          w: Math.abs(x2 - x1) / vp.width, h: Math.abs(y2 - y1) / vp.height,
        };
        for (const h of matchAll(normalize(value))) add(h.kind, value.slice(h.start, h.end), p, [box]);
      }
    }
  } finally {
    await pdf.destroy();
  }
  return { findings, pagesWithoutText };
}
