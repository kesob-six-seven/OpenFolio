import React, { useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  Download,
  FileDown,
  Search,
  Sigma,
  Loader2,
  Rows3,
  Columns3,
} from 'lucide-react';
import type { OpenDocument, SheetData } from '../../types';
import {
  exportHtmlToPdf,
  exportSheetToCsv,
  exportSheetsToXlsx,
} from '../../lib/officeEngine';
import { downloadBytes, downloadText, stripExtension } from '../../lib/format';

interface SpreadsheetEditorProps {
  doc: OpenDocument;
  onChange: (patch: Partial<OpenDocument>) => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, desc?: string) => void;
}

function colIndexToLetter(index: number): string {
  let s = '';
  let n = index;
  while (n >= 0) {
    s = String.fromCharCode((n % 26) + 65) + s;
    n = Math.floor(n / 26) - 1;
  }
  return s;
}

function colLetterToIndex(label: string): number {
  let idx = 0;
  for (let i = 0; i < label.length; i++) {
    idx = idx * 26 + (label.charCodeAt(i) - 64);
  }
  return idx - 1;
}

/** Safe lightweight formula evaluator supporting SUM, AVG/AVERAGE, MIN, MAX, COUNT, and cell arithmetic */
function evaluateCell(
  raw: string,
  rows: string[][],
  visited: Set<string> = new Set(),
): string {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('=')) return raw;

  const expr = trimmed.slice(1).trim();

  const resolveRef = (ref: string): number => {
    const m = ref.toUpperCase().match(/^([A-Z]+)(\d+)$/);
    if (!m) return 0;
    const c = colLetterToIndex(m[1]);
    const r = parseInt(m[2], 10) - 1;
    const key = `${r}:${c}`;
    if (visited.has(key)) return 0;
    const val = rows[r]?.[c];
    if (val === undefined) return 0;
    const nextVisited = new Set(visited);
    nextVisited.add(key);
    const resolved = val.trim().startsWith('=') ? evaluateCell(val, rows, nextVisited) : val;
    const num = parseFloat(resolved.replace(/,/g, ''));
    return Number.isFinite(num) ? num : 0;
  };

  const expandRange = (range: string): number[] => {
    const parts = range.split(':');
    if (parts.length !== 2) return [resolveRef(range)];
    const m1 = parts[0].trim().toUpperCase().match(/^([A-Z]+)(\d+)$/);
    const m2 = parts[1].trim().toUpperCase().match(/^([A-Z]+)(\d+)$/);
    if (!m1 || !m2) return [];
    const c1 = colLetterToIndex(m1[1]);
    const r1 = parseInt(m1[2], 10) - 1;
    const c2 = colLetterToIndex(m2[1]);
    const r2 = parseInt(m2[2], 10) - 1;
    const vals: number[] = [];
    for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++) {
      for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) {
        const key = `${r}:${c}`;
        if (visited.has(key)) continue;
        const rawCell = rows[r]?.[c] ?? '';
        const nextVisited = new Set(visited);
        nextVisited.add(key);
        const text = rawCell.trim().startsWith('=')
          ? evaluateCell(rawCell, rows, nextVisited)
          : rawCell;
        const n = parseFloat(text.replace(/,/g, ''));
        if (Number.isFinite(n)) vals.push(n);
      }
    }
    return vals;
  };

  // Replace aggregate functions
  const replacedFns = expr.replace(
    /\b(SUM|AVERAGE|AVG|MIN|MAX|COUNT)\s*\(([^)]+)\)/gi,
    (_, fnName: string, argsStr: string) => {
      const nums: number[] = [];
      for (const arg of argsStr.split(',')) {
        const a = arg.trim();
        if (a.includes(':')) nums.push(...expandRange(a));
        else if (/^[A-Za-z]+\d+$/.test(a)) nums.push(resolveRef(a));
        else {
          const n = parseFloat(a);
          if (Number.isFinite(n)) nums.push(n);
        }
      }
      const fn = fnName.toUpperCase();
      if (fn === 'SUM') return String(nums.reduce((s, n) => s + n, 0));
      if (fn === 'AVG' || fn === 'AVERAGE')
        return nums.length ? String(nums.reduce((s, n) => s + n, 0) / nums.length) : '0';
      if (fn === 'MIN') return nums.length ? String(Math.min(...nums)) : '0';
      if (fn === 'MAX') return nums.length ? String(Math.max(...nums)) : '0';
      if (fn === 'COUNT') return String(nums.length);
      return '0';
    },
  );

  // Replace standalone cell references
  const replacedRefs = replacedFns.replace(/\b([A-Za-z]+)(\d+)\b/g, (match) =>
    String(resolveRef(match)),
  );

  // Evaluate only safe arithmetic characters
  if (!/^[\d\s+\-*/().]+$/.test(replacedRefs)) return '#ERR';
  try {
    const val = Function(`"use strict"; return (${replacedRefs})`)() as number;
    if (!Number.isFinite(val)) return '#DIV/0';
    return Number.isInteger(val) ? String(val) : val.toFixed(2).replace(/\.?0+$/, '');
  } catch {
    return '#ERR';
  }
}

export const SpreadsheetEditor: React.FC<SpreadsheetEditorProps> = ({
  doc,
  onChange,
  onToast,
}) => {
  const sheets = doc.sheets && doc.sheets.length > 0 ? doc.sheets : [{ name: 'Sheet1', rows: [['', ''], ['', '']] }];
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [selectedCell, setSelectedCell] = useState<{ r: number; c: number }>({ r: 0, c: 0 });
  const [showFormulas, setShowFormulas] = useState(false);
  const [search, setSearch] = useState('');
  const [exporting, setExporting] = useState(false);

  const safeIdx = Math.min(activeSheetIdx, sheets.length - 1);
  const currentSheet = sheets[safeIdx];
  const colCount = currentSheet.rows[0]?.length ?? 5;

  const updateSheets = (next: SheetData[]) => {
    onChange({ sheets: next, dirty: true, updatedAt: Date.now() });
  };

  const setCell = (r: number, c: number, value: string) => {
    const next = sheets.map((s, si) => {
      if (si !== safeIdx) return s;
      const rows = s.rows.map((row, ri) => (ri === r ? row.map((cell, ci) => (ci === c ? value : cell)) : row));
      return { ...s, rows };
    });
    updateSheets(next);
  };

  const addRow = () => {
    const next = sheets.map((s, si) =>
      si === safeIdx ? { ...s, rows: [...s.rows, Array(colCount).fill('')] } : s,
    );
    updateSheets(next);
  };

  const deleteSelectedRow = () => {
    if (currentSheet.rows.length <= 1) return;
    const next = sheets.map((s, si) =>
      si === safeIdx ? { ...s, rows: s.rows.filter((_, ri) => ri !== selectedCell.r) } : s,
    );
    setSelectedCell((prev) => ({ r: Math.max(0, prev.r - 1), c: prev.c }));
    updateSheets(next);
  };

  const addColumn = () => {
    const next = sheets.map((s, si) =>
      si === safeIdx ? { ...s, rows: s.rows.map((row) => [...row, '']) } : s,
    );
    updateSheets(next);
  };

  const deleteSelectedCol = () => {
    if (colCount <= 1) return;
    const next = sheets.map((s, si) =>
      si === safeIdx
        ? { ...s, rows: s.rows.map((row) => row.filter((_, ci) => ci !== selectedCell.c)) }
        : s,
    );
    setSelectedCell((prev) => ({ r: prev.r, c: Math.max(0, prev.c - 1) }));
    updateSheets(next);
  };

  const addSheet = () => {
    const name = `Sheet${sheets.length + 1}`;
    updateSheets([
      ...sheets,
      { name, rows: Array.from({ length: 10 }, () => Array(6).fill('')) },
    ]);
    setActiveSheetIdx(sheets.length);
  };

  const renameSheet = (idx: number) => {
    const current = sheets[idx].name;
    const nextName = window.prompt('Rename sheet:', current);
    if (!nextName || !nextName.trim()) return;
    updateSheets(sheets.map((s, i) => (i === idx ? { ...s, name: nextName.trim() } : s)));
  };

  const deleteSheet = (idx: number) => {
    if (sheets.length <= 1) return;
    const next = sheets.filter((_, i) => i !== idx);
    updateSheets(next);
    setActiveSheetIdx(Math.max(0, idx - 1));
  };

  const activeRawValue = currentSheet.rows[selectedCell.r]?.[selectedCell.c] ?? '';
  const activeCoord = `${colIndexToLetter(selectedCell.c)}${selectedCell.r + 1}`;
  const baseName = stripExtension(doc.name);

  const displayMatrix = useMemo(
    () =>
      currentSheet.rows.map((row) =>
        row.map((cell) => (showFormulas ? cell : evaluateCell(cell, currentSheet.rows))),
      ),
    [currentSheet.rows, showFormulas],
  );

  // Compute comfortable auto-fit column widths from content length
  const colWidths = useMemo(() => {
    return Array.from({ length: colCount }, (_, ci) => {
      let maxLen = 6;
      for (const row of displayMatrix) {
        const len = (row[ci] ?? '').length;
        if (len > maxLen) maxLen = len;
      }
      return Math.min(260, Math.max(96, Math.round(maxLen * 7.8 + 26)));
    });
  }, [colCount, displayMatrix]);

  const handleExportXlsx = () => {
    try {
      const bytes = exportSheetsToXlsx(sheets);
      downloadBytes(
        bytes,
        `${baseName}.xlsx`,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      onChange({ dirty: false, bytes, originalSize: bytes.byteLength });
      onToast('success', 'Saved Excel workbook', `${baseName}.xlsx`);
    } catch (e) {
      onToast('error', 'Export failed', (e as Error).message);
    }
  };

  const handleExportCsv = () => {
    const csv = exportSheetToCsv({
      ...currentSheet,
      rows: displayMatrix,
    });
    downloadText(csv, `${baseName}_${currentSheet.name}.csv`, 'text/csv;charset=utf-8');
    onToast('success', 'Exported CSV');
  };

  const handleExportPdf = async () => {
    setExporting(true);
    try {
      const htmlRows = displayMatrix
        .map((row, ri) => {
          const cells = row
            .map((v) =>
              ri === 0
                ? `<th>${v.replace(/</g, '&lt;')}</th>`
                : `<td>${v.replace(/</g, '&lt;')}</td>`,
            )
            .join('');
          return `<tr>${cells}</tr>`;
        })
        .join('');
      const bytes = await exportHtmlToPdf(
        `<h2>${doc.name} — ${currentSheet.name}</h2><table style="font-size:11px;">${htmlRows}</table>`,
        baseName,
      );
      downloadBytes(bytes, `${baseName}.pdf`, 'application/pdf');
      onToast('success', 'Exported PDF');
    } catch (e) {
      onToast('error', 'PDF export failed', (e as Error).message);
    } finally {
      setExporting(false);
    }
  };

  const q = search.trim().toLowerCase();

  return (
    <div className="flex h-full flex-col">
      {/* Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button onClick={addRow} className="toolbar-btn px-2 gap-1 text-xs" title="Add row">
            <Rows3 className="h-3.5 w-3.5" /> + Row
          </button>
          <button onClick={deleteSelectedRow} className="toolbar-btn px-2 gap-1 text-xs hover:text-rose-600" title="Delete selected row">
            <Trash2 className="h-3 w-3" /> Row {selectedCell.r + 1}
          </button>
          <span className="mx-0.5 h-4 w-px bg-line" />
          <button onClick={addColumn} className="toolbar-btn px-2 gap-1 text-xs" title="Add column">
            <Columns3 className="h-3.5 w-3.5" /> + Col
          </button>
          <button onClick={deleteSelectedCol} className="toolbar-btn px-2 gap-1 text-xs hover:text-rose-600" title="Delete selected column">
            <Trash2 className="h-3 w-3" /> Col {colIndexToLetter(selectedCell.c)}
          </button>
          <span className="mx-0.5 h-4 w-px bg-line" />
          <button
            onClick={() => setShowFormulas((f) => !f)}
            className={`toolbar-btn px-2 gap-1 text-xs ${showFormulas ? 'toolbar-btn-active' : ''}`}
            title="Show raw formulas"
          >
            <Sigma className="h-3.5 w-3.5" /> Formulas
          </button>
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-2 h-3 w-3 text-ink-muted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Find cell…"
              className="input-field w-32 py-1 pl-7 pr-2 text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button onClick={handleExportCsv} className="btn-secondary py-1.5 px-2.5 text-xs">
            .csv
          </button>
          <button onClick={handleExportXlsx} className="btn-secondary py-1.5 px-2.5 text-xs">
            <Download className="h-3.5 w-3.5" /> Save .xlsx
          </button>
          <button onClick={() => void handleExportPdf()} disabled={exporting} className="btn-primary py-1.5 px-2.5 text-xs">
            {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
            PDF
          </button>
        </div>
      </div>

      {/* Formula Bar */}
      <div className="no-print flex items-center gap-2 border-b border-line bg-canvas px-3 py-1.5 text-xs">
        <span className="w-12 rounded border border-line bg-surface px-2 py-1 text-center font-mono font-semibold text-ink">
          {activeCoord}
        </span>
        <span className="font-serif italic text-ink-muted">fx</span>
        <input
          value={activeRawValue}
          onChange={(e) => setCell(selectedCell.r, selectedCell.c, e.target.value)}
          placeholder="Value or formula (e.g. =SUM(B2:B5), =AVG(A1:A4), =B2*2)"
          className="flex-1 rounded border border-line bg-surface px-2.5 py-1 font-mono text-xs text-ink focus:border-accent focus:outline-none"
        />
      </div>

      {/* Grid */}
      <div className="flex-1 overflow-auto bg-canvas">
        <table className="border-collapse bg-surface text-xs">
          <thead className="sticky top-0 z-10 bg-subtle">
            <tr>
              <th className="sticky left-0 z-20 w-10 border border-line bg-subtle px-1 py-1.5 text-center font-medium text-ink-muted">
                #
              </th>
              {Array.from({ length: colCount }, (_, ci) => (
                <th
                  key={ci}
                  style={{ width: colWidths[ci], minWidth: colWidths[ci] }}
                  className={`border border-line px-2 py-1.5 text-center font-semibold ${
                    selectedCell.c === ci ? 'bg-accent-soft text-accent' : 'text-ink-secondary'
                  }`}
                >
                  {colIndexToLetter(ci)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {currentSheet.rows.map((row, ri) => (
              <tr key={ri}>
                <td
                  className={`sticky left-0 z-[5] border border-line px-2 py-1 text-center font-mono text-[11px] ${
                    selectedCell.r === ri
                      ? 'bg-accent-soft font-semibold text-accent'
                      : 'bg-subtle text-ink-muted'
                  }`}
                >
                  {ri + 1}
                </td>
                {row.map((rawVal, ci) => {
                  const isSel = selectedCell.r === ri && selectedCell.c === ci;
                  const shown = isSel ? rawVal : displayMatrix[ri][ci];
                  const isMatch = q && shown.toLowerCase().includes(q);
                  const isFormula = rawVal.trim().startsWith('=');
                  return (
                    <td
                      key={ci}
                      className={`border border-line p-0 ${
                        isSel
                          ? 'ring-2 ring-inset ring-accent bg-accent-soft/20'
                          : isMatch
                            ? 'bg-amber-200/50 dark:bg-amber-500/25'
                            : ri === 0
                              ? 'bg-canvas/50'
                              : ''
                      }`}
                    >
                      <input
                        value={shown}
                        onFocus={() => setSelectedCell({ r: ri, c: ci })}
                        onChange={(e) => setCell(ri, ci, e.target.value)}
                        style={{ width: colWidths[ci], minWidth: colWidths[ci] }}
                        className={`block bg-transparent px-2 py-1.5 text-xs focus:outline-none ${
                          ri === 0 ? 'font-semibold text-ink' : 'text-ink'
                        } ${isFormula && !isSel && !showFormulas ? 'text-accent font-medium' : ''}`}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Sheet Tabs Bar */}
      <div className="no-print flex items-center justify-between gap-2 border-t border-line bg-surface px-2 py-1.5">
        <div className="flex items-center gap-1 overflow-x-auto">
          {sheets.map((s, idx) => (
            <div
              key={`${s.name}-${idx}`}
              className={`group flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                idx === safeIdx
                  ? 'border-accent/50 bg-accent-soft text-accent'
                  : 'border-transparent bg-canvas text-ink-secondary hover:border-line hover:text-ink'
              }`}
            >
              <button
                onClick={() => {
                  setActiveSheetIdx(idx);
                  setSelectedCell({ r: 0, c: 0 });
                }}
                onDoubleClick={() => renameSheet(idx)}
                title="Double-click to rename"
              >
                {s.name}
              </button>
              {sheets.length > 1 && (
                <button
                  onClick={() => deleteSheet(idx)}
                  className="ml-0.5 hidden rounded text-ink-muted hover:text-rose-600 group-hover:inline-flex"
                  title="Delete sheet"
                >
                  ×
                </button>
              )}
            </div>
          ))}
          <button
            onClick={addSheet}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-ink-muted hover:bg-subtle hover:text-ink"
            title="Add sheet"
          >
            <Plus className="h-3.5 w-3.5" /> Sheet
          </button>
        </div>
        <span className="hidden text-[11px] text-ink-muted sm:inline">
          {currentSheet.rows.length} rows × {colCount} cols · Double-click tab to rename
        </span>
      </div>
    </div>
  );
};
