import React, { useEffect, useState } from 'react';
import {
  ImagePlus,
  RotateCw,
  Trash2,
  ArrowLeft,
  ArrowRight,
  Download,
  FileEdit,
  Loader2,
  GripVertical,
  Sparkles,
} from 'lucide-react';
import {
  imagesToPdf,
  type FitModeKey,
  type ImagePdfItem,
  type OrientationKey,
  type PageSizeKey,
} from '../lib/pdfTools';
import { downloadBytes, formatBytes, uid } from '../lib/format';
import { DropZone } from './ui/DropZone';

interface ImagesToPdfViewProps {
  initialFiles?: File[];
  onConsumeInitialFiles?: () => void;
  onOpenPdfInEditor: (bytes: Uint8Array, name: string) => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, desc?: string) => void;
}

function readImageFile(file: File): Promise<ImagePdfItem> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onload = () =>
        resolve({
          id: uid('img'),
          name: file.name,
          dataUrl,
          width: img.naturalWidth || 800,
          height: img.naturalHeight || 600,
          rotation: 0,
          size: file.size,
        });
      img.onerror = () => reject(new Error(`Could not decode image: ${file.name}`));
      img.src = dataUrl;
    };
    reader.onerror = () => reject(new Error(`Could not read file: ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export const ImagesToPdfView: React.FC<ImagesToPdfViewProps> = ({
  initialFiles,
  onConsumeInitialFiles,
  onOpenPdfInEditor,
  onToast,
}) => {
  const [items, setItems] = useState<ImagePdfItem[]>([]);
  const [pageSize, setPageSize] = useState<PageSizeKey>('a4');
  const [orientation, setOrientation] = useState<OrientationKey>('auto');
  const [marginPt, setMarginPt] = useState<number>(24);
  const [fitMode, setFitMode] = useState<FitModeKey>('contain');
  const [quality, setQuality] = useState<number>(0.88);
  const [filename, setFilename] = useState<string>('images_combined.pdf');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ cur: number; total: number } | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [lastResult, setLastResult] = useState<{ bytes: Uint8Array; name: string } | null>(null);

  const addFiles = async (files: File[]) => {
    const imgFiles = files.filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|svg|avif)$/i.test(f.name));
    if (imgFiles.length === 0) {
      onToast('warning', 'No supported images found', 'Upload PNG, JPG, WebP, GIF, BMP, or SVG files.');
      return;
    }
    try {
      const loaded = await Promise.all(imgFiles.map(readImageFile));
      setItems((prev) => [...prev, ...loaded]);
      setLastResult(null);
      if (items.length === 0 && imgFiles.length === 1) {
        setFilename(`${imgFiles[0].name.replace(/\.[^.]+$/, '')}.pdf`);
      }
      onToast('success', `Added ${loaded.length} image${loaded.length > 1 ? 's' : ''}`);
    } catch (e) {
      onToast('error', 'Failed to load image', (e as Error).message);
    }
  };

  useEffect(() => {
    if (initialFiles && initialFiles.length > 0) {
      void addFiles(initialFiles);
      onConsumeInitialFiles?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFiles]);

  const moveItem = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
    setLastResult(null);
  };

  const rotateItem = (id: string) => {
    setItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, rotation: (it.rotation + 90) % 360 } : it)),
    );
    setLastResult(null);
  };

  const removeItem = (id: string) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
    setLastResult(null);
  };

  const handleBuild = async (openInEditor = false) => {
    if (items.length === 0) return;
    setBusy(true);
    setProgress({ cur: 0, total: items.length });
    try {
      const outName = filename.trim().endsWith('.pdf') ? filename.trim() : `${filename.trim() || 'document'}.pdf`;
      const bytes = await imagesToPdf(
        items,
        { pageSize, orientation, marginPt, fitMode, quality, title: outName.replace(/\.pdf$/i, '') },
        (cur, total) => setProgress({ cur, total }),
      );
      setLastResult({ bytes, name: outName });
      if (openInEditor) {
        onOpenPdfInEditor(bytes, outName);
      } else {
        downloadBytes(bytes, outName, 'application/pdf');
        onToast('success', 'PDF created!', `${outName} (${formatBytes(bytes.byteLength)})`);
      }
    } catch (e) {
      onToast('error', 'Could not create PDF', (e as Error).message);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const addSampleImages = () => {
    const samples: ImagePdfItem[] = [
      { title: 'Cover Sheet', bg: '#0f766e', fg: '#ffffff', sub: 'Generated locally with OpenFolio' },
      { title: 'Architecture Notes', bg: '#1e293b', fg: '#f8fafc', sub: 'Page 2 — Sample image card' },
    ].map((s, idx) => {
      const c = document.createElement('canvas');
      c.width = 1200;
      c.height = 840;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = s.bg;
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(60, 60, 1080, 720);
      ctx.fillStyle = s.fg;
      ctx.font = 'bold 68px system-ui, sans-serif';
      ctx.fillText(s.title, 110, 390);
      ctx.font = '32px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.fillText(s.sub, 110, 455);
      const url = c.toDataURL('image/png');
      return {
        id: uid('img'),
        name: `sample_${idx + 1}.png`,
        dataUrl: url,
        width: 1200,
        height: 840,
        rotation: 0,
        size: Math.round(url.length * 0.75),
      };
    });
    setItems((prev) => [...prev, ...samples]);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 pb-24 md:pb-12">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Images → PDF</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Combine multiple images into one crisp PDF. Drag cards to reorder, rotate pages, and tune layout &amp; quality.
          </p>
        </div>
        {items.length === 0 && (
          <button onClick={addSampleImages} className="btn-ghost text-accent">
            <Sparkles className="h-4 w-4" /> Load sample images
          </button>
        )}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
        {/* Left: Image Queue */}
        <div className="space-y-4">
          <DropZone
            onFiles={addFiles}
            multiple
            compact={items.length > 0}
            accept="image/*,.png,.jpg,.jpeg,.webp,.gif,.bmp,.svg,.avif"
            icon={<ImagePlus className={items.length > 0 ? 'h-5 w-5' : 'h-6 w-6'} />}
            title={items.length > 0 ? 'Add more images' : 'Drop images here to make a PDF'}
            subtitle="PNG, JPG, WebP, GIF, BMP, or SVG · Multiple files supported"
          />

          {items.length > 0 && (
            <div>
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  {items.length} page{items.length > 1 ? 's' : ''} · Drag to reorder
                </span>
                <button
                  onClick={() => {
                    setItems([]);
                    setLastResult(null);
                  }}
                  className="text-xs font-medium text-ink-muted hover:text-rose-600"
                >
                  Clear all
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {items.map((item, idx) => (
                  <div
                    key={item.id}
                    draggable
                    onDragStart={() => setDragIdx(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIdx !== null) moveItem(dragIdx, idx);
                      setDragIdx(null);
                    }}
                    onDragEnd={() => setDragIdx(null)}
                    className={`group relative flex flex-col overflow-hidden rounded-xl border bg-surface transition-all ${
                      dragIdx === idx
                        ? 'border-accent opacity-60 scale-[0.98]'
                        : 'border-line hover:border-line-strong hover:shadow-md'
                    }`}
                  >
                    <div className="flex items-center justify-between border-b border-line bg-canvas/70 px-2.5 py-1.5 text-[11px] font-medium text-ink-muted">
                      <span className="flex items-center gap-1">
                        <GripVertical className="h-3.5 w-3.5 cursor-grab" /> Page {idx + 1}
                      </span>
                      <button
                        onClick={() => removeItem(item.id)}
                        className="rounded p-0.5 hover:bg-subtle hover:text-rose-600"
                        aria-label="Remove image"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="flex h-40 items-center justify-center overflow-hidden bg-subtle/40 p-3">
                      <img
                        src={item.dataUrl}
                        alt={item.name}
                        className="max-h-full max-w-full rounded shadow-sm object-contain transition-transform duration-200"
                        style={{ transform: `rotate(${item.rotation}deg)` }}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-1 border-t border-line px-2 py-1.5">
                      <span className="truncate text-[11px] text-ink-secondary" title={item.name}>
                        {item.name}
                      </span>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          onClick={() => moveItem(idx, idx - 1)}
                          disabled={idx === 0}
                          className="rounded p-1 text-ink-muted hover:bg-subtle hover:text-ink disabled:opacity-25"
                          title="Move earlier"
                        >
                          <ArrowLeft className="h-3 w-3" />
                        </button>
                        <button
                          onClick={() => moveItem(idx, idx + 1)}
                          disabled={idx === items.length - 1}
                          className="rounded p-1 text-ink-muted hover:bg-subtle hover:text-ink disabled:opacity-25"
                          title="Move later"
                        >
                          <ArrowRight className="h-3 w-3" />
                        </button>
                        <button
                          onClick={() => rotateItem(item.id)}
                          className="rounded p-1 text-ink-muted hover:bg-subtle hover:text-ink"
                          title="Rotate 90°"
                        >
                          <RotateCw className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right: PDF Settings */}
        <div className="panel h-fit space-y-5 p-5 lg:sticky lg:top-6">
          <h2 className="text-sm font-semibold text-ink">PDF Output Settings</h2>

          <div>
            <label className="label-sm mb-1.5 block">File name</label>
            <input
              value={filename}
              onChange={(e) => setFilename(e.target.value)}
              className="input-field w-full"
              placeholder="document.pdf"
            />
          </div>

          <div>
            <label className="label-sm mb-1.5 block">Page size</label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ['fit', 'Fit Image'],
                  ['a4', 'A4'],
                  ['letter', 'Letter'],
                  ['legal', 'Legal'],
                  ['a5', 'A5'],
                ] as [PageSizeKey, string][]
              ).map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => setPageSize(k)}
                  className={`rounded-lg border px-2 py-1.5 text-xs font-medium transition ${
                    pageSize === k
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-line bg-canvas text-ink-secondary hover:border-line-strong'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {pageSize !== 'fit' && (
            <div>
              <label className="label-sm mb-1.5 block">Orientation</label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['auto', 'portrait', 'landscape'] as OrientationKey[]).map((o) => (
                  <button
                    key={o}
                    onClick={() => setOrientation(o)}
                    className={`rounded-lg border px-2 py-1.5 text-xs font-medium capitalize transition ${
                      orientation === o
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-line bg-canvas text-ink-secondary hover:border-line-strong'
                    }`}
                  >
                    {o}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="label-sm mb-1.5 block">Margins</label>
            <div className="grid grid-cols-4 gap-1.5">
              {[
                { label: 'None', v: 0 },
                { label: 'S', v: 18 },
                { label: 'M', v: 36 },
                { label: 'L', v: 54 },
              ].map((m) => (
                <button
                  key={m.label}
                  onClick={() => setMarginPt(m.v)}
                  className={`rounded-lg border px-2 py-1.5 text-xs font-medium transition ${
                    marginPt === m.v
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-line bg-canvas text-ink-secondary hover:border-line-strong'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="label-sm mb-1.5 block">Image scaling</label>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ['contain', 'Fit inside'],
                  ['cover', 'Fill page'],
                ] as [FitModeKey, string][]
              ).map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => setFitMode(k)}
                  className={`rounded-lg border px-2 py-1.5 text-xs font-medium transition ${
                    fitMode === k
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-line bg-canvas text-ink-secondary hover:border-line-strong'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="label-sm">Image quality</label>
              <span className="text-xs font-medium text-ink">
                {quality >= 0.99 ? 'Lossless PNG' : `${Math.round(quality * 100)}% JPEG`}
              </span>
            </div>
            <input
              type="range"
              min={0.4}
              max={1}
              step={0.02}
              value={quality}
              onChange={(e) => setQuality(parseFloat(e.target.value))}
              className="w-full accent-[#0f766e]"
            />
            <div className="mt-1 flex justify-between text-[10px] text-ink-muted">
              <span>Smaller file</span>
              <span>Sharpest</span>
            </div>
          </div>

          <div className="space-y-2 border-t border-line pt-4">
            <button
              onClick={() => void handleBuild(false)}
              disabled={items.length === 0 || busy}
              className="btn-primary w-full"
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Building {progress ? `${progress.cur}/${progress.total}` : '…'}
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" />
                  Create &amp; Download PDF
                </>
              )}
            </button>
            <button
              onClick={() => void handleBuild(true)}
              disabled={items.length === 0 || busy}
              className="btn-secondary w-full"
            >
              <FileEdit className="h-4 w-4" />
              Open in PDF Editor
            </button>
          </div>

          {lastResult && (
            <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-300">
              Last PDF: <strong>{lastResult.name}</strong> ({formatBytes(lastResult.bytes.byteLength)})
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
