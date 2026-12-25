import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy } from './pdfEngine';

type PageProxy = Awaited<ReturnType<PDFDocumentProxy['getPage']>>;

/** One visual line of text, in reading order, on the page as displayed (rotation applied). */
export interface TextLine {
  text: string;
  /** Extent of every UTF-16 unit of `text` along the line direction */
  spans: { from: number; to: number }[];
  /** Position across the line direction (grows downwards for upright text) */
  baseline: number;
  size: number;
  angle: number;
}

export interface NormRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Real glyph widths per font, so that a match inside a longer text run can be located precisely. */
async function readGlyphWidths(page: PageProxy): Promise<Map<string, Map<string, number>>> {
  const fonts = new Map<string, Map<string, number>>();
  const ops = await page.getOperatorList();
  let current = new Map<string, number>();
  for (let i = 0; i < ops.fnArray.length; i++) {
    if (ops.fnArray[i] === pdfjsLib.OPS.setFont) {
      const name = String(ops.argsArray[i][0]);
      current = fonts.get(name) ?? new Map();
      fonts.set(name, current);
    } else if (ops.fnArray[i] === pdfjsLib.OPS.showText) {
      for (const g of ops.argsArray[i][0] as ({ unicode?: string; width?: number } | number | null)[]) {
        if (g && typeof g === 'object' && g.unicode && g.width) current.set(g.unicode, g.width);
      }
    }
  }
  return fonts;
}

export async function getTextLines(page: PageProxy, precise = false): Promise<TextLine[]> {
  const viewport = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();
  const widths = precise ? await readGlyphWidths(page) : null;

  interface Run { str: string; from: number; to: number; baseline: number; size: number; angle: number; spans: { from: number; to: number }[] }
  const byAngle = new Map<number, Run[]>();

  for (const item of content.items) {
    if (!('str' in item) || !item.str) continue;
    const tx = pdfjsLib.Util.transform(viewport.transform, item.transform) as number[];
    const size = Math.hypot(tx[2], tx[3]) || item.height || 10;
    const angle = Math.round((Math.atan2(tx[1], tx[0]) * 180) / Math.PI);
    const cos = Math.cos((angle * Math.PI) / 180);
    const sin = Math.sin((angle * Math.PI) / 180);
    const from = tx[4] * cos + tx[5] * sin;
    const to = from + item.width;

    const spans: { from: number; to: number }[] = [];
    if (item.dir === 'rtl') {
      for (let i = 0; i < item.str.length; i++) spans.push({ from, to });
    } else {
      const fontWidths = widths?.get(item.fontName);
      const each = Array.from({ length: item.str.length }, (_, i) => fontWidths?.get(item.str[i]) ?? 500);
      const total = each.reduce((s, w) => s + w, 0) || 1;
      let done = 0;
      for (const w of each) {
        spans.push({ from: from + (item.width * done) / total, to: from + (item.width * (done + w)) / total });
        done += w;
      }
    }
    const runs = byAngle.get(angle) ?? [];
    runs.push({ str: item.str, from, to, baseline: -tx[4] * sin + tx[5] * cos, size, angle, spans });
    byAngle.set(angle, runs);
  }

  const lines: TextLine[] = [];
  const groups = Array.from(byAngle.values()).sort((a, b) => b.length - a.length);
  for (const runs of groups) {
    runs.sort((a, b) => a.baseline - b.baseline);
    const rows: Run[][] = [];
    for (const run of runs) {
      const row = rows[rows.length - 1];
      if (row && run.baseline - row[0].baseline <= 0.45 * Math.min(run.size, row[0].size)) row.push(run);
      else rows.push([run]);
    }
    for (const row of rows) {
      row.sort((a, b) => a.from - b.from);
      let text = '';
      const spans: { from: number; to: number }[] = [];
      let end = row[0].from;
      for (const run of row) {
        const gap = run.from - end;
        if (text && gap > 0.2 * run.size && !/\s$/.test(text) && !/^\s/.test(run.str)) {
          const sep = gap > 1.5 * run.size ? '   ' : ' ';
          for (let i = 0; i < sep.length; i++) spans.push({ from: end, to: run.from });
          text += sep;
        }
        text += run.str;
        spans.push(...run.spans);
        end = Math.max(end, run.to);
      }
      if (!text.trim()) continue;
      lines.push({ text, spans, baseline: row[0].baseline, size: Math.max(...row.map((r) => r.size)), angle: row[0].angle });
    }
  }
  return lines;
}

/** Bounding box (0..1 of the displayed page) that safely covers characters `start`..`end` of a line. */
export function lineRangeToRect(line: TextLine, start: number, end: number, pageW: number, pageH: number): NormRect {
  const part = line.spans.slice(start, end);
  const pad = line.size * 0.3;
  const u0 = Math.min(...part.map((s) => s.from)) - pad;
  const u1 = Math.max(...part.map((s) => s.to)) + pad;
  const v0 = line.baseline - line.size * 1.05;
  const v1 = line.baseline + line.size * 0.4;
  const cos = Math.cos((line.angle * Math.PI) / 180);
  const sin = Math.sin((line.angle * Math.PI) / 180);
  const pts = [[u0, v0], [u1, v0], [u0, v1], [u1, v1]].map(([u, v]) => ({ x: u * cos - v * sin, y: u * sin + v * cos }));
  const left = Math.max(0, Math.min(...pts.map((p) => p.x)));
  const top = Math.max(0, Math.min(...pts.map((p) => p.y)));
  const right = Math.min(pageW, Math.max(...pts.map((p) => p.x)));
  const bottom = Math.min(pageH, Math.max(...pts.map((p) => p.y)));
  return { x: left / pageW, y: top / pageH, w: Math.max(0, right - left) / pageW, h: Math.max(0, bottom - top) / pageH };
}
