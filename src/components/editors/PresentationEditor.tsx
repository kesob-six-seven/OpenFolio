import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Download,
  FileDown,
  FileText,
  Loader2,
  Copy,
} from 'lucide-react';
import type { OpenDocument, SlideData } from '../../types';
import { exportHtmlToPdf, exportStandaloneHtml } from '../../lib/officeEngine';
import { downloadBytes, downloadText, stripExtension, uid } from '../../lib/format';

interface PresentationEditorProps {
  doc: OpenDocument;
  onChange: (patch: Partial<OpenDocument>) => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, desc?: string) => void;
}

export const PresentationEditor: React.FC<PresentationEditorProps> = ({
  doc,
  onChange,
  onToast,
}) => {
  const slides: SlideData[] =
    doc.slides && doc.slides.length > 0
      ? doc.slides
      : [{ id: uid('s'), title: 'Slide 1', body: '', notes: '', images: [] }];
  const [activeIdx, setActiveIdx] = useState(0);
  const [exporting, setExporting] = useState(false);

  const safeIdx = Math.min(activeIdx, slides.length - 1);
  const active = slides[safeIdx];
  const baseName = stripExtension(doc.name);

  const updateSlides = (next: SlideData[]) => {
    onChange({ slides: next, dirty: true, updatedAt: Date.now() });
  };

  const updateActive = (patch: Partial<SlideData>) => {
    updateSlides(slides.map((s, i) => (i === safeIdx ? { ...s, ...patch } : s)));
  };

  const addSlide = () => {
    const next: SlideData = {
      id: uid('slide'),
      title: `Slide ${slides.length + 1}`,
      body: '',
      notes: '',
      images: [],
    };
    const arr = [...slides];
    arr.splice(safeIdx + 1, 0, next);
    updateSlides(arr);
    setActiveIdx(safeIdx + 1);
  };

  const duplicateSlide = () => {
    const copy: SlideData = { ...active, id: uid('slide'), images: [...active.images] };
    const arr = [...slides];
    arr.splice(safeIdx + 1, 0, copy);
    updateSlides(arr);
    setActiveIdx(safeIdx + 1);
  };

  const deleteSlide = (idx: number) => {
    if (slides.length <= 1) return;
    updateSlides(slides.filter((_, i) => i !== idx));
    setActiveIdx(Math.max(0, idx - 1));
  };

  const moveSlide = (from: number, to: number) => {
    if (to < 0 || to >= slides.length) return;
    const arr = [...slides];
    const [m] = arr.splice(from, 1);
    arr.splice(to, 0, m);
    updateSlides(arr);
    setActiveIdx(to);
  };

  const buildHtml = () =>
    slides
      .map(
        (s, i) => `
      <section style="border:1px solid #e4e4e7;border-radius:10px;padding:28px 32px;margin-bottom:20px;page-break-inside:avoid;background:#ffffff;">
        <div style="font-size:11px;font-weight:600;color:#0f766e;text-transform:uppercase;letter-spacing:.08em;margin-bottom:6px;">Slide ${i + 1}</div>
        <h2 style="margin:0 0 12px 0;font-size:22px;">${s.title.replace(/</g, '&lt;')}</h2>
        <div style="white-space:pre-wrap;font-size:14px;color:#3f3f46;">${s.body.replace(/</g, '&lt;')}</div>
        ${s.images.map((src) => `<img src="${src}" style="max-height:220px;margin-top:12px;border-radius:6px;" />`).join('')}
        ${s.notes ? `<div style="margin-top:14px;padding-top:10px;border-top:1px dashed #d4d4d8;font-size:12px;color:#71717a;"><strong>Notes:</strong> ${s.notes.replace(/</g, '&lt;')}</div>` : ''}
      </section>`,
      )
      .join('\n');

  const handleExportPdf = async () => {
    setExporting(true);
    try {
      const bytes = await exportHtmlToPdf(buildHtml(), baseName);
      downloadBytes(bytes, `${baseName}_slides.pdf`, 'application/pdf');
      onToast('success', 'Exported slides to PDF');
    } catch (e) {
      onToast('error', 'PDF export failed', (e as Error).message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-3 py-2">
        <div className="flex items-center gap-1.5">
          <button onClick={addSlide} className="btn-secondary py-1.5 px-2.5 text-xs">
            <Plus className="h-3.5 w-3.5" /> New slide
          </button>
          <button onClick={duplicateSlide} className="toolbar-btn px-2 gap-1 text-xs" title="Duplicate slide">
            <Copy className="h-3.5 w-3.5" /> Duplicate
          </button>
          <button onClick={() => moveSlide(safeIdx, safeIdx - 1)} disabled={safeIdx === 0} className="toolbar-btn" title="Move up">
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
          <button onClick={() => moveSlide(safeIdx, safeIdx + 1)} disabled={safeIdx === slides.length - 1} className="toolbar-btn" title="Move down">
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => deleteSlide(safeIdx)}
            disabled={slides.length <= 1}
            className="toolbar-btn hover:text-rose-600"
            title="Delete slide"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => {
              const txt = slides
                .map((s, i) => `=== Slide ${i + 1}: ${s.title} ===\n${s.body}${s.notes ? `\n[Notes] ${s.notes}` : ''}`)
                .join('\n\n');
              downloadText(txt, `${baseName}.txt`);
              onToast('success', 'Exported text outline');
            }}
            className="btn-secondary py-1.5 px-2.5 text-xs"
          >
            <FileText className="h-3.5 w-3.5" /> .txt
          </button>
          <button
            onClick={() => {
              downloadText(exportStandaloneHtml(buildHtml(), baseName), `${baseName}.html`, 'text/html;charset=utf-8');
              onToast('success', 'Exported HTML deck');
            }}
            className="btn-secondary py-1.5 px-2.5 text-xs"
          >
            <Download className="h-3.5 w-3.5" /> .html
          </button>
          <button onClick={() => void handleExportPdf()} disabled={exporting} className="btn-primary py-1.5 px-2.5 text-xs">
            {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
            PDF
          </button>
        </div>
      </div>

      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Slide Thumbnails Rail */}
        <div className="w-44 shrink-0 overflow-y-auto border-r border-line bg-canvas p-2.5 space-y-2">
          {slides.map((s, i) => (
            <button
              key={s.id}
              onClick={() => setActiveIdx(i)}
              className={`w-full rounded-lg border p-2 text-left transition ${
                i === safeIdx
                  ? 'border-accent bg-surface ring-2 ring-accent/20 shadow-sm'
                  : 'border-line bg-surface/70 hover:border-line-strong'
              }`}
            >
              <div className="text-[10px] font-semibold text-ink-muted">Slide {i + 1}</div>
              <div className="mt-1 aspect-[16/9] overflow-hidden rounded border border-line bg-white p-1.5 text-[9px] leading-tight text-zinc-800">
                <div className="truncate font-bold">{s.title || 'Untitled'}</div>
                <div className="mt-0.5 line-clamp-3 text-zinc-500">{s.body}</div>
              </div>
            </button>
          ))}
        </div>

        {/* Active Slide Editor */}
        <div className="flex-1 overflow-y-auto bg-canvas canvas-dots p-6 sm:p-10">
          <div className="mx-auto max-w-4xl space-y-5">
            <div className="aspect-[16/9] flex flex-col rounded-2xl border border-line bg-white p-8 shadow-paper sm:p-12">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-teal-700">
                Slide {safeIdx + 1} of {slides.length}
              </div>
              <input
                value={active.title}
                onChange={(e) => updateActive({ title: e.target.value })}
                placeholder="Slide title…"
                className="mt-2 bg-transparent text-2xl font-bold tracking-tight text-zinc-900 placeholder:text-zinc-300 focus:outline-none sm:text-3xl"
              />
              <textarea
                value={active.body}
                onChange={(e) => updateActive({ body: e.target.value })}
                placeholder="Slide bullets or content…"
                className="mt-4 flex-1 resize-none bg-transparent text-base leading-relaxed text-zinc-700 placeholder:text-zinc-300 focus:outline-none"
              />
              {active.images.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2">
                  {active.images.map((src, i) => (
                    <img
                      key={i}
                      src={src}
                      alt={`Slide visual ${i + 1}`}
                      className="max-h-32 rounded-lg border border-zinc-200 object-contain"
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="panel p-4">
              <label className="label-sm mb-1.5 block">Speaker Notes</label>
              <textarea
                value={active.notes}
                onChange={(e) => updateActive({ notes: e.target.value })}
                rows={3}
                placeholder="Add speaker notes for this slide…"
                className="input-field w-full resize-y text-xs"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
