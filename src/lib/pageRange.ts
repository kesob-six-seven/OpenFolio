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
