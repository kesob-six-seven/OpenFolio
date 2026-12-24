import React, { useEffect, useState } from 'react';
import {
  Images,
  Download,
  FileArchive,
  Loader2,
  CheckSquare,
  Square,
  RefreshCw,
} from 'lucide-react';
import { loadPdfDocument, renderPdfPageToDataUrl } from '../lib/pdfEngine';
import { packImagesToZip, pdfToImages, type RenderedImageResult } from '../lib/pdfTools';
import { downloadBlob, downloadBytes, fileToUint8Array, formatBytes, stripExtension } from '../lib/format';
import { DropZone } from './ui/DropZone';

interface PdfToImagesViewProps {
  initialPdf?: { bytes: Uint8Array; name: string } | null;
  onConsumeInitialPdf?: () => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, desc?: string) => void;
}

export const PdfToImagesView: React.FC<PdfToImagesViewProps> = ({
  initialPdf,
  onConsumeInitialPdf,
  onToast,
}) => {
  const [pdfName, setPdfName] = useState('');
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [format, setFormat] = useState<'image/png' | 'image/jpeg' | 'image/webp'>('image/png');
  const [scale, setScale] = useState<number>(2);
  const [quality, setQuality] = useState<number>(0.9);
  const [loadingThumbs, setLoadingThumbs] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ cur: number; total: number } | null>(null);
  const [results, setResults] = useState<RenderedImageResult[]>([]);

  const loadFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      onToast('warning', 'Please select a PDF file');
      return;
    }
    try {
      setLoadingThumbs(true);
      setResults([]);
      const bytes = await fileToUint8Array(file);
      const pdf = await loadPdfDocument(bytes);
      setPdfName(file.name);
      setPdfBytes(bytes);
      setPageCount(pdf.numPages);
      setSelected(new Set(Array.from({ length: pdf.numPages }, (_, i) => i + 1)));

      const urls: string[] = [];
      for (let i = 1; i <= pdf.numPages; i++) {
        urls.push(await renderPdfPageToDataUrl(pdf, i, { scale: 0.45, format: 'image/jpeg', quality: 0.72 }));
      }
      setThumbs(urls);
      await pdf.destroy();
    } catch (e) {
      onToast('error', 'Failed to read PDF', (e as Error).message);
    } finally {
      setLoadingThumbs(false);
    }
  };

  useEffect(() => {
    if (!initialPdf) return;
    const f = new File([new Uint8Array(initialPdf.bytes)], initialPdf.name, { type: 'application/pdf' });
    void loadFile([f]);
    onConsumeInitialPdf?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPdf]);

  useEffect(() => {
    setResults([]);
  }, [format, scale, quality]);

  const togglePage = (p: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });
  };

  const handleConvert = async (autoZip = false) => {
    if (!pdfBytes || selected.size === 0) return;
    const pages = Array.from(selected).sort((a, b) => a - b);
    setBusy(true);
    setProgress({ cur: 0, total: pages.length });
    try {
      const imgs = await pdfToImages(
        pdfBytes,
        stripExtension(pdfName),
        { pageNumbers: pages, format, scale, quality },
        (cur, total) => setProgress({ cur, total }),
      );
      setResults(imgs);
      if (autoZip || imgs.length > 1) {
        if (autoZip) {
          const zip = await packImagesToZip(imgs);
          downloadBlob(zip, `${stripExtension(pdfName)}_images.zip`);
          onToast('success', 'ZIP downloaded', `${imgs.length} images packed into archive.`);
        } else {
          onToast('success', `Converted ${imgs.length} page${imgs.length > 1 ? 's' : ''}`, 'Download individually or click Download All (ZIP).');
        }
      } else if (imgs[0]) {
        downloadBlob(imgs[0].blob, imgs[0].filename);
        onToast('success', 'Image downloaded', imgs[0].filename);
      }
    } catch (e) {
      onToast('error', 'Conversion failed', (e as Error).message);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const handleZipDownload = async () => {
    if (results.length === 0) return;
    const zip = await packImagesToZip(results);
    downloadBlob(zip, `${stripExtension(pdfName)}_images.zip`);
    onToast('success', 'ZIP archive saved');
  };

  const downloadSingle = async (img: RenderedImageResult) => {
    const buf = new Uint8Array(await img.blob.arrayBuffer());
    downloadBytes(buf, img.filename, img.mimeType);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 pb-24 md:pb-12">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">PDF → Images</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Convert any or all PDF pages into crisp PNG, JPEG, or WebP images. Download individually or as a ZIP archive.
          </p>
        </div>
        {pdfBytes && (
          <button
            onClick={() => {
              setPdfBytes(null);
              setThumbs([]);
              setResults([]);
              setPageCount(0);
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
            icon={<Images className="h-6 w-6" />}
            title="Drop a PDF to extract images"
            subtitle="All rendering happens locally in your browser via pdf.js"
          />
        </div>
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_310px]">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-4 py-2.5">
              <div className="min-w-0">
                <span className="truncate text-sm font-semibold text-ink">{pdfName}</span>
                <span className="ml-2 text-xs text-ink-muted">
                  {pageCount} page{pageCount > 1 ? 's' : ''} · {formatBytes(pdfBytes.byteLength)}
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <button
                  onClick={() => setSelected(new Set(Array.from({ length: pageCount }, (_, i) => i + 1)))}
                  className="font-medium text-accent hover:underline"
                >
                  Select all
                </button>
                <span className="text-line-strong">|</span>
                <button
                  onClick={() => setSelected(new Set())}
                  className="font-medium text-ink-muted hover:text-ink"
                >
                  None
                </button>
              </div>
            </div>

            {loadingThumbs ? (
              <div className="flex items-center justify-center gap-2 py-16 text-sm text-ink-secondary">
                <Loader2 className="h-5 w-5 animate-spin text-accent" /> Rendering page previews…
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                {thumbs.map((url, idx) => {
                  const p = idx + 1;
                  const isSel = selected.has(p);
                  return (
                    <button
                      key={p}
                      onClick={() => togglePage(p)}
                      className={`group relative overflow-hidden rounded-xl border text-left transition-all ${
                        isSel
                          ? 'border-accent ring-2 ring-accent/20 bg-accent-soft/40'
                          : 'border-line bg-surface hover:border-line-strong opacity-75 hover:opacity-100'
                      }`}
                    >
                      <div className="absolute right-2 top-2 z-10 rounded bg-surface/90 p-0.5 shadow-sm">
                        {isSel ? (
                          <CheckSquare className="h-4 w-4 text-accent" />
                        ) : (
                          <Square className="h-4 w-4 text-ink-muted" />
                        )}
                      </div>
                      <div className="flex aspect-[3/4] items-center justify-center bg-subtle/40 p-2">
                        <img src={url} alt={`Page ${p}`} className="max-h-full max-w-full rounded shadow-sm object-contain" />
                      </div>
                      <div className="border-t border-line px-2.5 py-1.5 text-center text-xs font-medium text-ink-secondary">
                        Page {p}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {results.length > 0 && (
              <div className="panel p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-ink">
                    Generated {results.length} image{results.length > 1 ? 's' : ''}
                  </h3>
                  {results.length > 1 && (
                    <button onClick={() => void handleZipDownload()} className="btn-primary py-1.5 text-xs">
                      <FileArchive className="h-3.5 w-3.5" /> Download All (ZIP)
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {results.map((img) => (
                    <div key={img.pageNumber} className="overflow-hidden rounded-lg border border-line bg-canvas">
                      <img src={img.dataUrl} alt={img.filename} className="h-28 w-full object-contain bg-subtle/40 p-1.5" />
                      <div className="flex items-center justify-between gap-1 border-t border-line px-2 py-1.5">
                        <div className="min-w-0">
                          <div className="truncate text-[11px] font-medium text-ink">P{img.pageNumber}</div>
                          <div className="text-[10px] text-ink-muted">
                            {img.width}×{img.height} · {formatBytes(img.blob.size)}
                          </div>
                        </div>
                        <button
                          onClick={() => void downloadSingle(img)}
                          className="rounded-md p-1.5 text-accent hover:bg-accent-soft"
                          title={`Download ${img.filename}`}
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right Settings */}
          <div className="panel h-fit space-y-5 p-5 lg:sticky lg:top-6">
            <h2 className="text-sm font-semibold text-ink">Export Settings</h2>

            <div>
              <label className="label-sm mb-1.5 block">Format</label>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['image/png', 'PNG'],
                    ['image/jpeg', 'JPEG'],
                    ['image/webp', 'WebP'],
                  ] as const
                ).map(([mime, label]) => (
                  <button
                    key={mime}
                    onClick={() => setFormat(mime)}
                    className={`rounded-lg border px-2 py-1.5 text-xs font-medium transition ${
                      format === mime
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
              <label className="label-sm mb-1.5 block">Resolution / DPI</label>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { label: '72 DPI (1×)', v: 1 },
                  { label: '108 DPI (1.5×)', v: 1.5 },
                  { label: '144 DPI (2×)', v: 2 },
                  { label: '216 DPI (3×)', v: 3 },
                ].map((opt) => (
                  <button
                    key={opt.v}
                    onClick={() => setScale(opt.v)}
                    className={`rounded-lg border px-2 py-1.5 text-xs font-medium transition ${
                      scale === opt.v
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-line bg-canvas text-ink-secondary hover:border-line-strong'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {format !== 'image/png' && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="label-sm">Quality</label>
                  <span className="text-xs font-medium text-ink">{Math.round(quality * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={1}
                  step={0.05}
                  value={quality}
                  onChange={(e) => setQuality(parseFloat(e.target.value))}
                  className="w-full accent-[#0f766e]"
                />
              </div>
            )}

            <div className="space-y-2 border-t border-line pt-4">
              <button
                onClick={() => void handleConvert(false)}
                disabled={selected.size === 0 || busy}
                className="btn-primary w-full"
              >
                {busy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Rendering {progress ? `${progress.cur}/${progress.total}` : '…'}
                  </>
                ) : (
                  <>
                    <Images className="h-4 w-4" />
                    Convert {selected.size} Page{selected.size === 1 ? '' : 's'}
                  </>
                )}
              </button>
              {selected.size > 1 && (
                <button
                  onClick={() => void handleConvert(true)}
                  disabled={busy}
                  className="btn-secondary w-full"
                >
                  <FileArchive className="h-4 w-4" />
                  Convert &amp; Download ZIP
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
