import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ALL_TOOLS, TOOL_CATEGORIES } from '../src/data/toolsCatalog';
import { computeMd5Hex, diffLines } from '../src/lib/cryptoAndDiff';
import { escapeHtml, rupeesInWords, sanitizeFilename, uniqueName } from '../src/lib/format';
import { parsePageRange } from '../src/lib/pageRange';

describe('page ranges', () => {
  it('accepts lists, reversed and open ranges', () => {
    expect(parsePageRange('1-3, 5', 5)).toEqual([1, 2, 3, 5]);
    expect(parsePageRange('5-3', 5)).toEqual([3, 4, 5]);
    expect(parsePageRange('4-', 5)).toEqual([4, 5]);
  });
  it.each(['', '99', '0', 'abc', '2-9'])('rejects "%s"', (input) => {
    expect(() => parsePageRange(input, 5)).toThrow();
  });
});

describe('fingerprints and diff', () => {
  it.each([0, 1, 55, 56, 64, 1000])('MD5 of %i bytes matches Node', (n) => {
    const data = new Uint8Array(n).map((_, i) => i * 7);
    expect(computeMd5Hex(data)).toBe(createHash('md5').update(data).digest('hex'));
  });
  it('finds changed lines', () => {
    expect(diffLines('a\nb\nc', 'a\nx\nc').map((l) => `${l.type}:${l.text}`)).toEqual(['same:a', 'remove:b', 'add:x', 'same:c']);
  });
});

describe('file names', () => {
  it('never repeats a name in a ZIP', () => {
    const used = new Set<string>();
    expect([uniqueName(used, 'a.pdf'), uniqueName(used, 'A.pdf'), uniqueName(used, 'a.pdf')]).toEqual(['a.pdf', 'A (2).pdf', 'a (3).pdf']);
  });
  it('removes unsafe characters', () => {
    expect(sanitizeFilename('INV/2026:1')).toBe('INV_2026_1');
    expect(escapeHtml('<b>&')).toBe('&lt;b&gt;&amp;');
  });
});

describe('amount in words', () => {
  it.each([
    [0, 'Rupees Zero Only'],
    [49560, 'Rupees Forty Nine Thousand Five Hundred Sixty Only'],
    [12000000.5, 'Rupees One Crore Twenty Lakh and Fifty Paise Only'],
    [1999.999, 'Rupees Two Thousand Only'],
    [115, 'Rupees One Hundred Fifteen Only'],
  ])('%d', (n, words) => expect(rupeesInWords(n)).toBe(words));
});

describe('tool catalogue', () => {
  it('has 74 tools with unique ids and valid categories', () => {
    expect(ALL_TOOLS).toHaveLength(74);
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(74);
    const categories = new Set<string>(TOOL_CATEGORIES.map((c) => c.id));
    expect(ALL_TOOLS.filter((t) => !categories.has(t.category))).toEqual([]);
  });
});
