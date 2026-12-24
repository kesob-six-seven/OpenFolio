import React, { useState } from 'react';
import {
  Layers,
  RotateCw,
  Trash2,
  Undo2,
  ArrowLeft,
  ArrowRight,
  Download,
  FileEdit,
  Loader2,
  GripVertical,
  Scissors,
} from 'lucide-react';
import type { PdfPageSpec } from '../types';
import { loadPdfDocument, renderPdfPageToDataUrl } from '../lib/pdfEngine';
import { mergeAndOrganizePdf, parsePageRange } from '../lib/pdfTools';
import { downloadBytes, fileToUint8Array, formatBytes, uid } from '../lib/format';
import { DropZone } from './ui/DropZone';

interface SourceDocInfo {
  id: string;
  name: string;
  bytes: Uint8Array;
  pageCount: number;
}

interface MergePageCard extends PdfPageSpec {
  sourceName: string;
  thumbUrl: string;
}

interface MergeOrganizeViewProps {
  onOpenPdfInEditor: (bytes: Uint8Array, name: string) => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, desc?: string) => void;
}

export const MergeOrganizeView: React.FC<MergeOrganizeViewProps> = ({
  onOpenPdfInEditor,
  onToast,
}) => {
  const [sources, setSources] = useState<SourceDocInfo[]>([]);
  const [pages, setPages] = useState<MergePageCard[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rangeInput, setRangeInput] = useState('');
  const [outName, setOutName] = useState('merged_document.pdf');
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  const addPdfFiles = async (files: File[]) => {
    const pdfFiles = files.filter((f) => f.name.toLowerCase().endsWith('.pdf') || f.type === 'application/pdf');
    if (pdfFiles.length === 0) {
      onToast('warning', 'Please drop PDF files only');
      return;
    }

    setLoading(true);
    try {
      const newSources: SourceDocInfo[] = [];
      const newCards: MergePageCard[] = [];

      for (const file of pdfFiles) {
        const bytes = await fileToUint8Array(file);
        const docId = uid('src');
        const pdf = await loadPdfDocument(bytes);
        newSources.push({ id: docId, name: file.name, bytes, pageCount: pdf.numPages });

        for (let p = 1; p <= pdf.numPages; p++) {
          const thumbUrl = await renderPdfPageToDataUrl(pdf, p, {
            scale: 0.4,
            format: 'image/jpeg',
            quality: 0.68,
          });
          newCards.push({
            id: uid('pg'),
            sourceDocId: docId,
            sourcePageIndex: p - 1,
            rotation: 0,
            deleted: false,
            sourceName: file.name,
            thumbUrl,
          });
        }
        await pdf.destroy();
      }

      setSources((prev) => [...prev, ...newSources]);
      setPages((prev) => [...prev, ...newCards]);
      onToast('success', `Added ${newCards.length} page${newCards.length > 1 ? 's' : ''} from ${pdfFiles.length} PDF${pdfFiles.length > 1 ? 's' : ''}`);
    } catch (e) {
      onToast('error', 'Failed to load PDF', (e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const movePage = (from: number, to: number) => {
    if (to < 0 || to >= pages.length || from === to) return;
    setPages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  const rotatePage = (id: string) => {
    setPages((prev) =>
      prev.map((p) => (p.id === id ? { ...p, rotation: (p.rotation + 90) % 360 } : p)),
    );
  };

  const toggleDelete = (id: string) => {
    setPages((prev) => prev.map((p) => (p.id === id ? { ...p, deleted: !p.deleted } : p)));
  };

  const applyExtractRange = () => {
    const keep = new Set(parsePageRange(rangeInput, pages.length));
    if (keep.size === 0) {
      onToast('warning', 'Invalid range', `Enter numbers between 1 and ${pages.length}, e.g. 1-3, 5`);
      return;
    }
    setPages((prev) => prev.map((p, idx) => ({ ...p, deleted: !keep.has(idx + 1) })));
    onToast('info', `Kept ${keep.size} page${keep.size > 1 ? 's' : ''}`, 'Click Build & Download PDF to save.');
  };

  const activeCount = pages.filter((p) => !p.deleted).length;

  const handleExport = async (openInEditor = false) => {
    if (activeCount === 0) return;
    setBusy(true);
    try {
      const map = new Map<string, Uint8Array>();
      for (const s of sources) map.set(s.id, s.bytes);
      const bytes = await mergeAndOrganizePdf(map, pages);
      const name = outName.trim().endsWith('.pdf') ? outName.trim() : `${outName.trim() || 'merged'}.pdf`;
      if (openInEditor) {
        onOpenPdfInEditor(bytes, name);
      } else {
        downloadBytes(bytes, name, 'application/pdf');
        onToast('success', 'Saved organized PDF', `${name} (${activeCount} pages · ${formatBytes(bytes.byteLength)})`);
      }
    } catch (e) {
      onToast('error', 'Failed to build PDF', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 pb-24 md:pb-12">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Merge &amp; Organize PDF</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Combine multiple PDFs, drag pages to reorder, rotate, remove pages, or extract a page range into a new PDF.
          </p>
        </div>
        {pages.length > 0 && (
          <button
            onClick={() => {
              setSources([]);
              setPages([]);
              setRangeInput('');
            }}
            className="btn-ghost hover:text-rose-600"
          >
            Clear workspace
          </button>
        )}
      </div>

      <div className="mt-6 space-y-5">
        <DropZone
          onFiles={addPdfFiles}
          multiple
          compact={pages.length > 0}
          accept=".pdf,application/pdf"
          icon={<Layers className={pages.length > 0 ? 'h-5 w-5' : 'h-6 w-6'} />}
          title={pages.length > 0 ? 'Add another PDF to merge' : 'Drop one or more PDFs to merge & organize'}
          subtitle="Reorder, rotate, delete, or split pages visually"
        />

        {loading && (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-ink-secondary">
            <Loader2 className="h-5 w-5 animate-spin text-accent" /> Loading PDF pages…
          </div>
        )}

        {pages.length > 0 && (
          <>
            {/* Action Toolbar */}
            <div className="panel flex flex-wrap items-center justify-between gap-3 p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={outName}
                  onChange={(e) => setOutName(e.target.value)}
                  className="input-field w-48 py-1.5 text-xs"
                  placeholder="merged.pdf"
                />
                <div className="flex items-center gap-1.5 rounded-lg border border-line bg-canvas px-2 py-1">
                  <Scissors className="h-3.5 w-3.5 text-ink-muted" />
                  <input
                    value={rangeInput}
                    onChange={(e) => setRangeInput(e.target.value)}
                    placeholder={`Keep e.g. 1-2, ${pages.length}`}
                    className="w-28 bg-transparent text-xs text-ink placeholder:text-ink-muted focus:outline-none"
                  />
                  <button
                    onClick={applyExtractRange}
                    className="rounded px-1.5 py-0.5 text-[11px] font-semibold text-accent hover:bg-accent-soft"
                  >
                    Apply
                  </button>
                </div>
                <span className="text-xs text-ink-muted">
                  <strong className="text-ink">{activeCount}</strong> of {pages.length} kept
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => void handleExport(true)}
                  disabled={activeCount === 0 || busy}
                  className="btn-secondary py-1.5 text-xs"
                >
                  <FileEdit className="h-3.5 w-3.5" /> Open in Editor
                </button>
                <button
                  onClick={() => void handleExport(false)}
                  disabled={activeCount === 0 || busy}
                  className="btn-primary py-1.5 text-xs"
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                  Build &amp; Download PDF
                </button>
              </div>
            </div>

            {/* Source badges */}
            {sources.length > 1 && (
              <div className="flex flex-wrap gap-1.5">
                {sources.map((s) => (
                  <span
                    key={s.id}
                    className="rounded-md border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-secondary"
                  >
                    {s.name} ({s.pageCount}p)
                  </span>
                ))}
              </div>
            )}

            {/* Page Grid */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {pages.map((p, idx) => (
                <div
                  key={p.id}
                  draggable
                  onDragStart={() => setDragIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIdx !== null) movePage(dragIdx, idx);
                    setDragIdx(null);
                  }}
                  onDragEnd={() => setDragIdx(null)}
                  className={`flex flex-col overflow-hidden rounded-xl border bg-surface transition-all ${
                    p.deleted
                      ? 'border-dashed border-rose-400/60 opacity-45'
                      : dragIdx === idx
                        ? 'border-accent opacity-60 scale-95'
                        : 'border-line hover:border-line-strong hover:shadow-md'
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-line bg-canvas/70 px-2 py-1 text-[10px] font-medium text-ink-muted">
                    <span className="flex items-center gap-0.5">
                      <GripVertical className="h-3 w-3 cursor-grab" /> #{idx + 1}
                    </span>
                    <span className="truncate max-w-[70px]" title={p.sourceName}>
                      p.{p.sourcePageIndex + 1}
                    </span>
                  </div>
                  <div className="flex aspect-[3/4] items-center justify-center overflow-hidden bg-subtle/40 p-2">
                    <img
                      src={p.thumbUrl}
                      alt={`Page ${idx + 1}`}
                      className="max-h-full max-w-full rounded bg-white shadow-sm object-contain transition-transform duration-200"
                      style={{ transform: `rotate(${p.rotation}deg)` }}
                    />
                  </div>
                  <div className="flex items-center justify-between border-t border-line px-1.5 py-1">
                    <div className="flex items-center">
                      <button
                        onClick={() => movePage(idx, idx - 1)}
                        disabled={idx === 0}
                        className="rounded p-1 text-ink-muted hover:bg-subtle hover:text-ink disabled:opacity-25"
                        title="Move left"
                      >
                        <ArrowLeft className="h-3 w-3" />
                      </button>
                      <button
                        onClick={() => movePage(idx, idx + 1)}
                        disabled={idx === pages.length - 1}
                        className="rounded p-1 text-ink-muted hover:bg-subtle hover:text-ink disabled:opacity-25"
                        title="Move right"
                      >
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    </div>
                    <div className="flex items-center">
                      <button
                        onClick={() => rotatePage(p.id)}
                        className="rounded p-1 text-ink-muted hover:bg-subtle hover:text-ink"
                        title="Rotate 90°"
                      >
                        <RotateCw className="h-3 w-3" />
                      </button>
                      <button
                        onClick={() => toggleDelete(p.id)}
                        className={`rounded p-1 ${
                          p.deleted
                            ? 'text-emerald-600 hover:bg-emerald-500/10'
                            : 'text-ink-muted hover:bg-rose-500/10 hover:text-rose-600'
                        }`}
                        title={p.deleted ? 'Restore page' : 'Remove page'}
                      >
                        {p.deleted ? <Undo2 className="h-3 w-3" /> : <Trash2 className="h-3 w-3" />}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
