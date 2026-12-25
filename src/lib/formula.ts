import { SSF } from 'xlsx';
import type { SheetData } from '../types';

/** Spreadsheet formula engine: a real parser, so nothing is ever passed to eval. */

export type CellValue = number | string | boolean | FormulaError;

export class FormulaError {
  constructor(public readonly code: string) {}
}

type Node =
  | { t: 'val'; v: CellValue }
  | { t: 'range'; sheet?: string; r1: number; c1: number; r2: number; c2: number; single: boolean }
  | { t: 'un'; op: '-' | '+' | '%'; a: Node }
  | { t: 'bin'; op: string; a: Node; b: Node }
  | { t: 'fn'; name: string; args: Node[] };

export function colLetterToIndex(label: string): number {
  let idx = 0;
  for (const ch of label.toUpperCase()) idx = idx * 26 + (ch.charCodeAt(0) - 64);
  return idx - 1;
}

const TOKEN =
  /\s*(?:(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?)|"((?:[^"]|"")*)"|((?:'(?:[^']|'')+'|[\p{L}_][\p{L}\p{N}_.]*)!)?\$?([a-z]{1,3})\$?(\d+)(?![\p{L}\p{N}_(.])|([\p{L}_][\p{L}\p{N}_.]*)|(<>|<=|>=|[-+*/^&=<>%(),;:]))/iuy;

type Token = { k: 'num'; v: number } | { k: 'str'; v: string } | { k: 'ref'; sheet?: string; r: number; c: number } | { k: 'id'; v: string } | { k: 'op'; v: string };

function tokenize(src: string): Token[] {
  const out: Token[] = [];
  TOKEN.lastIndex = 0;
  let pos = 0;
  while (pos < src.length) {
    if (!src.slice(pos).trim()) break;
    TOKEN.lastIndex = pos;
    const m = TOKEN.exec(src);
    if (!m) throw new FormulaError(src.slice(pos).trim().startsWith('#REF!') ? '#REF!' : '#ERR');
    pos = TOKEN.lastIndex;
    if (m[1] !== undefined) out.push({ k: 'num', v: parseFloat(m[1]) });
    else if (m[2] !== undefined) out.push({ k: 'str', v: m[2].replace(/""/g, '"') });
    else if (m[4] !== undefined) {
      const sheet = m[3]?.slice(0, -1).replace(/^'|'$/g, '').replace(/''/g, "'");
      out.push({ k: 'ref', sheet, r: parseInt(m[5], 10) - 1, c: colLetterToIndex(m[4]) });
    } else if (m[6] !== undefined) out.push({ k: 'id', v: m[6].toUpperCase().replace(/^_XLFN\./, '') });
    else out.push({ k: 'op', v: m[7] });
  }
  return out;
}

function parse(src: string): Node {
  const toks = tokenize(src);
  let i = 0;
  const peek = (v: string) => toks[i]?.k === 'op' && (toks[i] as { v: string }).v === v;
  const take = (v: string) => (peek(v) ? (i++, true) : false);
  const need = (v: string) => {
    if (!take(v)) throw new FormulaError('#ERR');
  };
  const LEVELS = [['=', '<>', '<', '>', '<=', '>='], ['&'], ['+', '-'], ['*', '/'], ['^']];
  const binary = (level: number): Node => {
    if (level === LEVELS.length) return unary();
    let a = binary(level + 1);
    for (;;) {
      const op = LEVELS[level].find(peek);
      if (!op) return a;
      i++;
      a = { t: 'bin', op, a, b: binary(level + 1) };
    }
  };
  const unary = (): Node => {
    if (take('-')) return { t: 'un', op: '-', a: unary() };
    if (take('+')) return { t: 'un', op: '+', a: unary() };
    let a = primary();
    while (take('%')) a = { t: 'un', op: '%', a };
    return a;
  };
  const primary = (): Node => {
    const tok = toks[i++];
    if (!tok) throw new FormulaError('#ERR');
    if (tok.k === 'num' || tok.k === 'str') return { t: 'val', v: tok.v };
    if (tok.k === 'ref') {
      let end = tok;
      const single = !peek(':');
      if (!single) {
        i++;
        const e = toks[i++];
        if (e?.k !== 'ref') throw new FormulaError('#ERR');
        end = e;
      }
      return {
        t: 'range', sheet: tok.sheet, single,
        r1: Math.min(tok.r, end.r), r2: Math.max(tok.r, end.r), c1: Math.min(tok.c, end.c), c2: Math.max(tok.c, end.c),
      };
    }
    if (tok.k === 'id') {
      if (take('(')) {
        const args: Node[] = [];
        if (!take(')')) {
          do args.push(peek(',') || peek(';') || peek(')') ? { t: 'val', v: 0 } : binary(0));
          while (take(',') || take(';'));
          need(')');
        }
        return { t: 'fn', name: tok.v, args };
      }
      if (tok.v === 'TRUE' || tok.v === 'FALSE') return { t: 'val', v: tok.v === 'TRUE' };
      return { t: 'val', v: new FormulaError('#NAME?') };
    }
    if (tok.v === '(') {
      const n = binary(0);
      need(')');
      return n;
    }
    throw new FormulaError('#ERR');
  };
  const n = binary(0);
  if (i < toks.length) throw new FormulaError('#ERR');
  return n;
}

/** True when a formula is syntactically valid, so it can be written to an .xlsx without corrupting it. */
export function isValidFormula(src: string): boolean {
  try {
    parse(src);
    return true;
  } catch {
    return false;
  }
}

export interface TypedNumber {
  value: number;
  /** Number format that shows the value the way it was typed */
  z?: string;
}

/**
 * Recognises "1,234.50", "12%" or "$9.99" as numbers. Codes that only look like numbers
 * (leading zeros, +country codes, more digits than a number can hold) stay text.
 */
export function parseTypedNumber(text: string): TypedNumber | null {
  const m = text.trim().match(/^(-?)([$€£₹¥]?)\s?(-?)(\d{1,3}(?:,\d{2,3})*,\d{3}|\d+)?(\.\d+|\.)?(e[+-]\d+)?\s?(%?)$/i);
  if (!m || (!m[4] && !/\d/.test(m[5] ?? '')) || (m[1] && m[3])) return null;
  const whole = (m[4] ?? '0').replace(/,/g, '');
  if (/^0\d/.test(whole)) return null;
  if ((whole + (m[5] ?? '')).replace(/\D/g, '').replace(/^0+/, '').length > 15) return null;
  const n = parseFloat(`${m[1] || m[3]}${whole}${m[5] ?? ''}${m[6] ?? ''}`);
  const decimals = Math.max(0, (m[5]?.length ?? 1) - 1);
  const grouped = m[4]?.includes(',') || !!m[2];
  let z: string | undefined;
  if (grouped || m[7]) {
    z = `${m[2] ? `"${m[2]}"` : ''}${grouped ? '#,##0' : '0'}${decimals ? `.${'0'.repeat(decimals)}` : ''}${m[7]}`;
  } else if (decimals && /0$/.test(m[5])) {
    z = `0.${'0'.repeat(decimals)}`;
  }
  return { value: m[7] ? n / 100 : n, z };
}

export function parseNumber(text: string): number | null {
  return parseTypedNumber(text)?.value ?? null;
}

const FORMULA_REFS =
  /("(?:[^"]|"")*")|((?:'(?:[^']|'')+'|[\p{L}_][\p{L}\p{N}_.]*)!)?(\$?)([A-Z]{1,3})(\$?)(\d+)(?::(\$?)([A-Z]{1,3})(\$?)(\d+))?(?![\p{L}\p{N}_(!])/giu;

export function colIndexToLetter(index: number): string {
  let s = '';
  for (let n = index; n >= 0; n = Math.floor(n / 26) - 1) s = String.fromCharCode((n % 26) + 65) + s;
  return s;
}

function sheetOfPrefix(prefix: string): string {
  return prefix.slice(0, -1).replace(/^'|'$/g, '').replace(/''/g, "'").toLowerCase();
}

/** Keeps formulas pointing at the same cells after row or column `index` of `target` was deleted. */
export function shiftFormula(src: string, ownSheet: string, target: string, axis: 'row' | 'col', index: number): string {
  const inTarget = (prefix?: string) => (prefix ? sheetOfPrefix(prefix) : ownSheet.toLowerCase()) === target.toLowerCase();
  return src.replace(FORMULA_REFS, (all, str, prefix, d1, c1, d2, r1, d3, c2, d4, r2, offset: number, whole: string) => {
    if (str || !inTarget(prefix) || (offset > 0 && /[\p{L}\p{N}_.]/u.test(whole[offset - 1]))) return all;
    const pos = axis === 'row' ? (_c: string, r: string) => parseInt(r, 10) - 1 : (c: string) => colLetterToIndex(c);
    const ref = (dc: string, c: string, dr: string, r: string, at: number) =>
      axis === 'row' ? `${dc}${c}${dr}${at + 1}` : `${dc}${colIndexToLetter(at)}${dr}${r}`;
    const a = pos(c1, r1);
    if (c2 === undefined) return a === index ? '#REF!' : `${prefix ?? ''}${ref(d1, c1, d2, r1, a > index ? a - 1 : a)}`;
    const b = pos(c2, r2);
    const [lo, hi] = [Math.min(a, b), Math.max(a, b)];
    if (lo === index && hi === index) return '#REF!';
    const start = lo > index ? lo - 1 : lo;
    const end = hi >= index ? hi - 1 : hi;
    const [first, second] = a <= b ? [start, end] : [end, start];
    return `${prefix ?? ''}${ref(d1, c1, d2, r1, first)}:${ref(d3, c2, d4, r2, second)}`;
  });
}

/** Updates references such as 'Old name'!A1 after a sheet was renamed. */
export function renameSheetInFormula(src: string, from: string, to: string): string {
  return src.replace(/("(?:[^"]|"")*")|('(?:[^']|'')+'|[\p{L}_][\p{L}\p{N}_.]*)!/gu, (all, str, name) =>
    str || sheetOfPrefix(`${name}!`) !== from.toLowerCase() ? all : `'${to.replace(/'/g, "''")}'!`,
  );
}

function unwrap(v: CellValue): number | string | boolean {
  if (v instanceof FormulaError) throw v;
  return v;
}

function toNum(v: CellValue): number {
  const u = unwrap(v);
  if (typeof u === 'number') return u;
  if (typeof u === 'boolean') return u ? 1 : 0;
  if (!u.trim()) return 0;
  const n = parseNumber(u);
  if (n === null) throw new FormulaError('#VALUE!');
  return n;
}

function toStr(v: CellValue): string {
  const u = unwrap(v);
  return typeof u === 'number' ? formatNumber(u) : typeof u === 'boolean' ? (u ? 'TRUE' : 'FALSE') : u;
}

function toBool(v: CellValue): boolean {
  const u = unwrap(v);
  return typeof u === 'string' ? u.toUpperCase() === 'TRUE' : Boolean(u);
}

function compare(a: CellValue, b: CellValue): number {
  const x = unwrap(a);
  const y = unwrap(b);
  if (typeof x === 'string' || typeof y === 'string') {
    if (typeof x !== typeof y && (x === '' || y === '')) return toNum(x) - toNum(y);
    if (typeof x !== typeof y) return typeof x === 'string' ? 1 : -1;
    return String(x).localeCompare(String(y), undefined, { sensitivity: 'accent' });
  }
  return Number(x) - Number(y);
}

function criterion(crit: CellValue): (v: CellValue) => boolean {
  if (typeof crit !== 'string') return (v) => !(v instanceof FormulaError) && v !== '' && compare(v, crit) === 0;
  const m = crit.match(/^(<>|<=|>=|=|<|>)?([\s\S]*)$/)!;
  const op = m[1] ?? '=';
  const num = parseNumber(m[2]);
  const wild = new RegExp(`^${m[2].replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i');
  return (v) => {
    if (v instanceof FormulaError) return false;
    if (num !== null && typeof v === 'number') {
      return op === '=' ? v === num : op === '<>' ? v !== num : op === '<' ? v < num : op === '>' ? v > num : op === '<=' ? v <= num : v >= num;
    }
    if (op === '=') return wild.test(String(v));
    if (op === '<>') return !wild.test(String(v));
    return false;
  };
}

export function formatNumber(n: number): string {
  return String(Number(n.toPrecision(12)));
}

export function formatValue(v: CellValue): string {
  return v instanceof FormulaError ? v.code : toStr(v);
}

export class Workbook {
  private cache = new Map<string, CellValue>();
  private active = new Set<string>();

  constructor(private readonly sheets: SheetData[]) {}

  /** Value of a cell; plain cells give their stored value, formulas are calculated. */
  value(sheet: SheetData, r: number, c: number): CellValue {
    const text = sheet.rows[r]?.[c] ?? '';
    const meta = sheet.meta?.[r]?.[c];
    const unchanged = meta && meta.text === text;
    const original = (): CellValue => (meta?.err ? new FormulaError(meta.err) : meta!.v);
    if (!text.trim().startsWith('=')) {
      if (unchanged) return original();
      const n = parseNumber(text);
      return n ?? (/^(true|false)$/i.test(text.trim()) ? text.trim().toUpperCase() === 'TRUE' : text);
    }
    if (unchanged && meta.literal) return text;
    const key = `${this.sheets.indexOf(sheet)}:${r}:${c}`;
    const known = this.cache.get(key);
    if (known !== undefined) return known;
    if (this.active.has(key)) return new FormulaError('#CIRC!');
    this.active.add(key);
    let result: CellValue;
    try {
      result = this.evaluate(parse(text.trim().slice(1)), sheet);
      if (typeof result === 'number' && !Number.isFinite(result)) result = new FormulaError('#NUM!');
    } catch (e) {
      result = e instanceof FormulaError ? e : new FormulaError('#ERR');
    }
    this.active.delete(key);
    // Functions we do not implement keep Excel's own result until something in the workbook changes
    if (result instanceof FormulaError && result.code === '#NAME?' && unchanged && !this.sheets.some((s) => s.edited)) result = original();
    this.cache.set(key, result);
    return result;
  }

  display(sheet: SheetData, r: number, c: number): string {
    const text = sheet.rows[r]?.[c] ?? '';
    if (!text.trim().startsWith('=')) return text;
    const v = this.value(sheet, r, c);
    const z = sheet.meta?.[r]?.[c]?.z;
    if (z && z !== 'General' && typeof v === 'number') {
      try {
        return SSF.format(z, v);
      } catch {
        // Unknown number format
      }
    }
    return formatValue(v);
  }

  private cells(n: Node, sheet: SheetData): CellValue[] {
    if (n.t !== 'range') return [this.evaluate(n, sheet)];
    const target = n.sheet === undefined ? sheet : this.sheets.find((s) => s.name.toLowerCase() === n.sheet!.toLowerCase());
    if (!target) return [new FormulaError('#REF!')];
    const out: CellValue[] = [];
    for (let r = n.r1; r <= Math.min(n.r2, Math.max(n.r1, target.rows.length - 1)); r++) {
      const last = Math.min(n.c2, Math.max(n.c1, (target.rows[r]?.length ?? 0) - 1));
      for (let c = n.c1; c <= last; c++) out.push(this.value(target, r, c));
    }
    return out;
  }

  private evaluate(n: Node, sheet: SheetData): CellValue {
    switch (n.t) {
      case 'val':
        return unwrap(n.v);
      case 'range':
        if (!n.single) throw new FormulaError('#VALUE!');
        return unwrap(this.cells(n, sheet)[0] ?? '');
      case 'un': {
        const v = toNum(this.evaluate(n.a, sheet));
        return n.op === '-' ? -v : n.op === '%' ? v / 100 : v;
      }
      case 'bin': {
        const a = this.evaluate(n.a, sheet);
        const b = this.evaluate(n.b, sheet);
        switch (n.op) {
          case '+': return toNum(a) + toNum(b);
          case '-': return toNum(a) - toNum(b);
          case '*': return toNum(a) * toNum(b);
          case '/':
            if (toNum(b) === 0) throw new FormulaError('#DIV/0!');
            return toNum(a) / toNum(b);
          case '^': return toNum(a) ** toNum(b);
          case '&': return toStr(a) + toStr(b);
          case '=': return compare(a, b) === 0;
          case '<>': return compare(a, b) !== 0;
          case '<': return compare(a, b) < 0;
          case '>': return compare(a, b) > 0;
          case '<=': return compare(a, b) <= 0;
          default: return compare(a, b) >= 0;
        }
      }
      case 'fn':
        return this.call(n.name, n.args, sheet);
    }
  }

  private call(name: string, args: Node[], sheet: SheetData): CellValue {
    const arg = (i: number, fallback?: CellValue): CellValue => {
      if (!args[i]) {
        if (fallback === undefined) throw new FormulaError('#ERR');
        return fallback;
      }
      return this.evaluate(args[i], sheet);
    };
    const num = (i: number, fallback?: number) => toNum(arg(i, fallback));
    const str = (i: number) => toStr(arg(i));
    const all = () => args.flatMap((a) => this.cells(a, sheet));
    // Like Excel: text and blanks inside ranges are ignored, directly typed arguments must be numeric
    const nums = () =>
      args.flatMap((a) =>
        a.t === 'range'
          ? this.cells(a, sheet).map(unwrap).filter((v): v is number => typeof v === 'number')
          : [toNum(this.evaluate(a, sheet))],
      );
    const round = (fn: (x: number) => number) => {
      const f = 10 ** Math.trunc(num(1, 0));
      const x = num(0);
      return (Math.sign(x) * fn(Number((Math.abs(x) * f).toPrecision(15)))) / f;
    };
    switch (name) {
      case 'SUM': return nums().reduce((s, n) => s + n, 0);
      case 'PRODUCT': return nums().reduce((s, n) => s * n, 1);
      case 'AVG':
      case 'AVERAGE': {
        const v = nums();
        if (!v.length) throw new FormulaError('#DIV/0!');
        return v.reduce((s, n) => s + n, 0) / v.length;
      }
      case 'MIN':
      case 'MAX': {
        const v = nums();
        const pick = name === 'MIN' ? Math.min : Math.max;
        return v.length ? v.reduce((m, n) => pick(m, n)) : 0;
      }
      case 'MEDIAN': {
        const v = nums().sort((a, b) => a - b);
        if (!v.length) throw new FormulaError('#NUM!');
        const mid = Math.floor(v.length / 2);
        return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
      }
      case 'COUNT': return all().filter((v) => typeof v === 'number').length;
      case 'COUNTA': return all().filter((v) => v !== '').length;
      case 'COUNTBLANK': return all().filter((v) => v === '').length;
      case 'ROUND': return round(Math.round);
      case 'ROUNDUP': return round(Math.ceil);
      case 'ROUNDDOWN': return round(Math.floor);
      case 'INT': return Math.floor(num(0));
      case 'ABS': return Math.abs(num(0));
      case 'SQRT':
        if (num(0) < 0) throw new FormulaError('#NUM!');
        return Math.sqrt(num(0));
      case 'POWER': return num(0) ** num(1);
      case 'MOD':
        if (num(1) === 0) throw new FormulaError('#DIV/0!');
        return num(0) - num(1) * Math.floor(num(0) / num(1));
      case 'PI': return Math.PI;
      case 'IF': return toBool(arg(0)) ? arg(1, true) : arg(2, false);
      case 'AND': return all().filter((v) => v !== '').every(toBool);
      case 'OR': return all().filter((v) => v !== '').some(toBool);
      case 'NOT': return !toBool(arg(0));
      case 'IFERROR':
        try {
          return arg(0);
        } catch {
          return arg(1);
        }
      case 'CONCAT':
      case 'CONCATENATE': return all().map(toStr).join('');
      case 'LEN': return str(0).length;
      case 'UPPER': return str(0).toUpperCase();
      case 'LOWER': return str(0).toLowerCase();
      case 'TRIM': return str(0).trim().replace(/\s+/g, ' ');
      case 'LEFT': return str(0).slice(0, Math.max(0, num(1, 1)));
      case 'RIGHT': return num(1, 1) <= 0 ? '' : str(0).slice(-num(1, 1));
      case 'MID': return str(0).slice(num(1) - 1, num(1) - 1 + num(2));
      case 'COUNTIF': return this.cells(args[0], sheet).filter(criterion(arg(1))).length;
      case 'SUMIF': {
        const test = criterion(arg(1));
        const source = this.cells(args[0], sheet);
        const sums = args[2] ? this.cells(args[2], sheet) : source;
        return source.reduce<number>((s, v, i) => (test(v) && typeof sums[i] === 'number' ? s + (sums[i] as number) : s), 0);
      }
      default:
        throw new FormulaError('#NAME?');
    }
  }
}

/** All cells of a sheet as the user sees them, with formulas calculated. */
export function displayRows(sheet: SheetData, sheets: SheetData[] = [sheet]): string[][] {
  const wb = new Workbook(sheets);
  return sheet.rows.map((row, r) => row.map((_, c) => wb.display(sheet, r, c)));
}
