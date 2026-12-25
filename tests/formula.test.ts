import { describe, expect, it } from 'vitest';
import { FormulaError, Workbook, colIndexToLetter, colLetterToIndex, renameSheetInFormula, shiftFormula } from '../src/lib/formula';
import type { SheetData } from '../src/types';

const calc = (formula: string, rows: string[][] = [['3', '1.5', '2']], others: SheetData[] = []) => {
  const sheet: SheetData = { name: 'Main', rows: [...rows, [formula]] };
  return new Workbook([sheet, ...others]).value(sheet, rows.length, 0);
};

describe('formulas', () => {
  it.each([
    ['=A1*B1', 4.5],
    ['=1+2*3', 7],
    ['=(1+2)*3', 9],
    ['=5--3', 8],
    ['=SUM(A1:C1)', 6.5],
    ['=SUM(MAX(A1:C1),1)', 4],
    ['=AVERAGE(1,2,3)', 2],
    ['=IF(A1>2,"big","small")', 'big'],
    ['=ROUND(2.345,2)', 2.35],
    ['="a"&"b"', 'ab'],
  ])('%s gives %s', (formula, expected) => {
    expect(calc(formula)).toEqual(expected);
  });

  it('reads other sheets', () => {
    expect(calc("='My Data'!A1+1", [['0']], [{ name: 'My Data', rows: [['41']] }])).toBe(42);
  });

  it('reports errors instead of a wrong number', () => {
    expect(calc('=1/0')).toBeInstanceOf(FormulaError);
    expect(calc('=A2')).toMatchObject({ code: '#CIRC!' });
    expect(calc('=NOTREAL(1)')).toMatchObject({ code: '#NAME?' });
  });

  it('converts column names both ways', () => {
    for (const i of [0, 25, 26, 701, 702]) expect(colLetterToIndex(colIndexToLetter(i))).toBe(i);
    expect(colIndexToLetter(26)).toBe('AA');
  });

  it('keeps references right after a row is deleted', () => {
    expect(shiftFormula('=A5+B1', 'S', 'S', 'row', 2)).toBe('=A4+B1');
    expect(shiftFormula('=SUM(A1:A5)', 'S', 'S', 'row', 2)).toBe('=SUM(A1:A4)');
    expect(shiftFormula('=A3', 'S', 'S', 'row', 2)).toBe('=#REF!');
    expect(shiftFormula('="A5"', 'S', 'S', 'row', 2)).toBe('="A5"');
  });

  it('follows a renamed sheet', () => {
    expect(renameSheetInFormula('=Old!A1', 'Old', 'New name')).toBe("='New name'!A1");
  });
});
