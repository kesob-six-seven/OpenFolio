import React, { useEffect, useState } from 'react';
import {
  Minimize2,
  Download,
  Loader2,
  RefreshCw,
  FileEdit,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import { loadPdfDocument, renderPdfPageToDataUrl } from '../lib/pdfEngine';
import { compressPdf, type CompressionMode } from '../lib/pdfTools';
import { downloadBytes, fileToUint8Array, formatBytes, stripExtension } from '../lib/format';
import { DropZone } from './ui/DropZone';

interface CompressPdfViewProps {
  initialPdf?: { bytes: Uint8Array; name: string } | null;
  onConsumeInitialPdf?: () => void;
  onOpenPdfInEditor: (bytes: Uint8Array, name: string) => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, desc?: string) => void;
}

type PresetKey = 'light' | 'balanced' | 'maximum' | 'lossless' | 'custom';

export const CompressPdfView: React.FC<CompressPdfViewProps> = ({
  initialPdf,
  onConsumeInitialPdf,
  onOpenPdfInEditor,
  onToast,
}) => {
  const [pdfName, setPdfName] = useState('');
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);

  const [preset, setPreset] = useState<PresetKey>('balanced');
  const [mode, setMode] = useState<CompressionMode>('raster');
  const [scale, setScale] = useState<number>(1.35);
  const [quality, setQuality] = useState<number>(0.68);
  const [grayscale, setGrayscale] = useState(false);
  const [stripMetadata, setStripMetadata] = useState(true);

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ cur: number; total: number } | null>(null);
  const [result, setResult] = useState<{
    bytes: Uint8Array;
    modeUsed: CompressionMode;
    beforeUrl?: string;
    afterUrl?: string;
  } | null>(null);

  const applyPreset = (p: PresetKey) => {
    setPreset(p);
    setResult(null);
    if (p === 'lossless') {
      setMode('structural');
      setStripMetadata(true);
    } else if (p === 'light') {
      setMode('raster');
      setScale(1.8);
      setQuality(0.82);
      setGrayscale(false);
    } else if (p === 'balanced') {
      setMode('raster');
      setScale(1.35);
      setQuality(0.66);
      setGrayscale(false);
    } else if (p === 'maximum') {
      setMode('raster');
      setScale(1.0);
      setQuality(0.45);
      setGrayscale(false);
    }
  };

  const loadFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      onToast('warning', 'Please select a PDF file');
      return;
    }
    try {
      const bytes = await fileToUint8Array(file);
      const pdf = await loadPdfDocument(bytes);
      setPdfName(file.name);
      setPdfBytes(bytes);
      setPageCount(pdf.numPages);
      setResult(null);
      const preview = await renderPdfPageToDataUrl(pdf, 1, { scale: 0.7, format: 'image/jpeg', quality: 0.8 });
      setThumbUrl(preview);
      await pdf.destroy();
    } catch (e) {
      onToast('error', 'Failed to open PDF', (e as Error).message);
    }
  };

  useEffect(() => {
    if (!initialPdf) return;
    const f = new File([new Uint8Array(initialPdf.bytes)], initialPdf.name, { type: 'application/pdf' });
    void loadFile([f]);
    onConsumeInitialPdf?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPdf]);

  const handleCompress = async () => {
    if (!pdfBytes) return;
    setBusy(true);
    setProgress({ cur: 0, total: pageCount || 1 });
    try {
      const res = await compressPdf(
        pdfBytes,
        { mode, scale, quality, grayscale, stripMetadata },
        (cur, total) => setProgress({ cur, total }),
      );
      setResult({
        bytes: res.bytes,
        modeUsed: res.modeUsed,
        beforeUrl: res.previewBeforeUrl,
        afterUrl: res.previewAfterUrl,
      });

      const saved = pdfBytes.byteLength - res.bytes.byteLength;
      if (saved > 0) {
        const pct = Math.round((saved / pdfBytes.byteLength) * 100);
        onToast('success', `Compressed by ${pct}%`, `${formatBytes(pdfBytes.byteLength)} → ${formatBytes(res.bytes.byteLength)}`);
      } else {
        onToast(
          'warning',
          'Output is not smaller than original',
          mode === 'raster'
            ? 'Text-only PDFs can grow when rasterized. Try Lossless Structural mode or lower quality/DPI.'
            : 'This PDF is already tightly optimized.',
        );
      }
    } catch (e) {
      onToast('error', 'Compression failed', (e as Error).message);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const originalSize = pdfBytes?.byteLength ?? 0;
  const newSize = result?.bytes.byteLength ?? 0;
  const diffBytes = originalSize - newSize;
  const pctSaved = originalSize > 0 ? Math.round((diffBytes / originalSize) * 100) : 0;
  const outName = `${stripExtension(pdfName || 'document')}_compressed.pdf`;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 pb-24 md:pb-12">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Compress PDF</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Reduce PDF file size locally with lossless structural cleanup or tunable JPEG page re-encoding.
          </p>
        </div>
        {pdfBytes && (
          <button
            onClick={() => {
              setPdfBytes(null);
              setThumbUrl(null);
              setResult(null);
            }}
            className="btn-ghost"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Choose another PDF
          </button>
        )}
      </div>

      {!pdfBytes ? (
        <div className="mt-6">
          <DropZone
            onFiles={loadFile}
            accept=".pdf,application/pdf"
            icon={<Minimize2 className="h-6 w-6" />}
            title="Drop a PDF to compress"
            subtitle="Choose between Lossless Structural optimization (keeps selectable text) or Smart Raster compression"
          />
        </div>
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
          {/* Left: Info & Comparison */}
          <div className="space-y-4">
            {/* Summary bar */}
            <div className="panel flex flex-wrap items-center justify-between gap-4 p-4">
              <div className="flex items-center gap-3 min-w-0">
                {thumbUrl && (
                  <img
                    src={thumbUrl}
                    alt="First page preview"
                    className="h-14 w-11 rounded border border-line object-cover shadow-sm"
                  />
                )}
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-ink">{pdfName}</div>
                  <div className="text-xs text-ink-muted">
                    {pageCount} page{pageCount > 1 ? 's' : ''} · Original size:{' '}
                    <span className="font-medium text-ink">{formatBytes(originalSize)}</span>
                  </div>
                </div>
              </div>
              {result && (
                <div
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                    diffBytes > 0
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                      : 'bg-amber-500/10 text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {diffBytes > 0 ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" /> Saved {pctSaved}% ({formatBytes(diffBytes)})
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-3.5 w-3.5" /> {diffBytes === 0 ? 'Same size' : `+${formatBytes(-diffBytes)} larger`}
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Result Visualization */}
            {result ? (
              <div className="panel space-y-5 p-5">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-line bg-canvas p-3.5">
                    <div className="label-sm">Original</div>
                    <div className="mt-1 text-xl font-semibold text-ink">{formatBytes(originalSize)}</div>
                  </div>
                  <div className="rounded-xl border border-line bg-canvas p-3.5">
                    <div className="label-sm">Compressed</div>
                    <div className="mt-1 text-xl font-semibold text-accent">{formatBytes(newSize)}</div>
                  </div>
                  <div className="rounded-xl border border-line bg-canvas p-3.5">
                    <div className="label-sm">Mode Used</div>
                    <div className="mt-1 text-sm font-semibold capitalize text-ink">
                      {result.modeUsed === 'structural' ? 'Lossless Structural' : `JPEG ${Math.round(quality * 100)}% @ ${Math.round(scale * 72)} DPI`}
                    </div>
                  </div>
                </div>

                {/* Size comparison bar */}
                <div className="space-y-2">
                  <div className="flex justify-between text-xs text-ink-secondary">
                    <span>Size comparison</span>
                    <span>{originalSize > 0 ? `${Math.round((newSize / originalSize) * 100)}% of original` : ''}</span>
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded-full bg-subtle">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        diffBytes > 0 ? 'bg-accent' : 'bg-amber-500'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(4, (newSize / Math.max(1, originalSize)) * 100))}%` }}
                    />
                  </div>
                </div>

                {diffBytes <= 0 && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-900 dark:text-amber-200">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <strong>Why didn&apos;t this shrink?</strong>{' '}
                      {result.modeUsed === 'raster'
                        ? 'Vector/text-only PDFs are already tiny. Re-encoding them as images can make them larger. Switch to Lossless Structural mode or lower DPI/quality.'
                        : 'This PDF is already cleanly packed without bloat. For scanned/image-heavy PDFs, try Balanced or Maximum JPEG compression.'}
                    </div>
                  </div>
                )}

                {result.beforeUrl && result.afterUrl && (
                  <div>
                    <div className="label-sm mb-2">Page 1 Visual Quality Check</div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="overflow-hidden rounded-xl border border-line bg-subtle/40 p-2">
                        <div className="mb-1.5 text-center text-[11px] font-medium text-ink-muted">Original</div>
                        <img src={result.beforeUrl} alt="Original page 1" className="mx-auto max-h-72 rounded bg-white shadow-sm object-contain" />
                      </div>
                      <div className="overflow-hidden rounded-xl border border-accent/40 bg-accent-soft/20 p-2">
                        <div className="mb-1.5 text-center text-[11px] font-medium text-accent">Compressed</div>
                        <img src={result.afterUrl} alt="Compressed page 1" className="mx-auto max-h-72 rounded bg-white shadow-sm object-contain" />
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2.5 pt-1">
                  <button
                    onClick={() => {
                      downloadBytes(result.bytes, outName, 'application/pdf');
                      onToast('success', 'Downloaded compressed PDF', outName);
                    }}
                    className="btn-primary"
                  >
                    <Download className="h-4 w-4" /> Download {formatBytes(newSize)} PDF
                  </button>
                  <button
                    onClick={() => onOpenPdfInEditor(result.bytes, outName)}
                    className="btn-secondary"
                  >
                    <FileEdit className="h-4 w-4" /> Open in PDF Editor
                  </button>
                </div>
              </div>
            ) : (
              <div className="panel flex flex-col items-center justify-center px-6 py-16 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
                  <Sparkles className="h-6 w-6" />
                </div>
                <h3 className="mt-4 text-base font-semibold text-ink">Ready to compress</h3>
                <p className="mt-1 max-w-md text-sm text-ink-secondary">
                  Pick a compression preset on the right and click <strong>Compress PDF</strong>.
                  You&apos;ll see exact before/after file sizes and a page preview before downloading.
                </p>
              </div>
            )}
          </div>

          {/* Right: Controls */}
          <div className="panel h-fit space-y-5 p-5 lg:sticky lg:top-6">
            <h2 className="text-sm font-semibold text-ink">Compression Preset</h2>

            <div className="space-y-2">
              {(
                [
                  {
                    id: 'lossless',
                    title: 'Lossless Structural',
                    desc: 'Keeps crisp selectable text & vectors. Removes unused objects & metadata.',
                  },
                  {
                    id: 'light',
                    title: 'Light Compression',
                    desc: 'High quality (~130 DPI, 82% JPEG). Best for image-rich decks.',
                  },
                  {
                    id: 'balanced',
                    title: 'Balanced (Recommended)',
                    desc: 'Clear reading quality (~97 DPI, 66% JPEG). Strong size reduction for scans.',
                  },
                  {
                    id: 'maximum',
                    title: 'Maximum Compression',
                    desc: 'Smallest size (72 DPI, 45% JPEG). Great for strict email limits.',
                  },
                ] as { id: PresetKey; title: string; desc: string }[]
              ).map((p) => (
                <button
                  key={p.id}
                  onClick={() => applyPreset(p.id)}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    preset === p.id
                      ? 'border-accent bg-accent-soft'
                      : 'border-line bg-canvas/70 hover:border-line-strong'
                  }`}
                >
                  <div className={`text-sm font-medium ${preset === p.id ? 'text-accent' : 'text-ink'}`}>
                    {p.title}
                  </div>
                  <div className="mt-0.5 text-xs text-ink-secondary">{p.desc}</div>
                </button>
              ))}
            </div>

            {mode === 'raster' && (
              <div className="space-y-4 border-t border-line pt-4">
                <div>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="label-sm">Resolution</span>
                    <span className="font-medium text-ink">{Math.round(scale * 72)} DPI</span>
                  </div>
                  <input
                    type="range"
                    min={0.75}
                    max={2.25}
                    step={0.05}
                    value={scale}
                    onChange={(e) => {
                      setPreset('custom');
                      setScale(parseFloat(e.target.value));
                      setResult(null);
                    }}
                    className="w-full accent-[#0f766e]"
                  />
                </div>

                <div>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="label-sm">JPEG Quality</span>
                    <span className="font-medium text-ink">{Math.round(quality * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.25}
                    max={0.95}
                    step={0.02}
                    value={quality}
                    onChange={(e) => {
                      setPreset('custom');
                      setQuality(parseFloat(e.target.value));
                      setResult(null);
                    }}
                    className="w-full accent-[#0f766e]"
                  />
                </div>

                <label className="flex cursor-pointer items-center gap-2.5 text-xs text-ink-secondary">
                  <input
                    type="checkbox"
                    checked={grayscale}
                    onChange={(e) => {
                      setGrayscale(e.target.checked);
                      setResult(null);
                    }}
                    className="h-4 w-4 rounded accent-[#0f766e]"
                  />
                  <span>Convert to grayscale (saves extra size on scans)</span>
                </label>

                <p className="rounded-lg bg-subtle/70 px-2.5 py-2 text-[11px] text-ink-muted">
                  Note: Raster compression flattens pages to JPEG images, so text won&apos;t remain selectable. Use <strong>Lossless Structural</strong> to keep selectable text.
                </p>
              </div>
            )}

            <label className="flex cursor-pointer items-center gap-2.5 text-xs text-ink-secondary">
              <input
                type="checkbox"
                checked={stripMetadata}
                onChange={(e) => {
                  setStripMetadata(e.target.checked);
                  setResult(null);
                }}
                className="h-4 w-4 rounded accent-[#0f766e]"
              />
              <span>Strip author &amp; metadata</span>
            </label>

            <button
              onClick={() => void handleCompress()}
              disabled={busy}
              className="btn-primary w-full"
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Compressing {progress ? `${progress.cur}/${progress.total}` : '…'}
                </>
              ) : (
                <>
                  <Minimize2 className="h-4 w-4" />
                  Compress PDF
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
