import React, { useMemo, useRef, useState } from 'react';
import {
  RotateCw,
  FlipHorizontal,
  FlipVertical,
  Download,
  FilePlus2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from 'lucide-react';
import type { ImageEditorState, OpenDocument } from '../../types';
import { bytesToDataUrl, downloadBlob, formatBytes, stripExtension } from '../../lib/format';
import { imagesToPdf } from '../../lib/pdfTools';

interface ImageEditorProps {
  doc: OpenDocument;
  onChange: (patch: Partial<OpenDocument>) => void;
  onOpenPdfInEditor: (bytes: Uint8Array, name: string) => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, desc?: string) => void;
}

const NO_ADJUSTMENTS = { rotation: 0, flipH: false, flipV: false, brightness: 100, contrast: 100, grayscale: false, zoom: 1 };
const DEFAULT_STATE: ImageEditorState = { ...NO_ADJUSTMENTS, format: 'image/png', quality: 0.9 };

/** Same maths as the CSS filters of the preview (canvas filters are missing in Safari) */
function applyAdjustments(ctx: CanvasRenderingContext2D, w: number, h: number, s: ImageEditorState): void {
  if (s.brightness === 100 && s.contrast === 100 && !s.grayscale) return;
  const image = ctx.getImageData(0, 0, w, h);
  const d = image.data;
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) {
    const bright = Math.min(255, (v * s.brightness) / 100);
    lut[v] = (bright - 127.5) * (s.contrast / 100) + 127.5;
  }
  for (let i = 0; i < d.length; i += 4) {
    d[i] = lut[d[i]];
    d[i + 1] = lut[d[i + 1]];
    d[i + 2] = lut[d[i + 2]];
    if (s.grayscale) d[i] = d[i + 1] = d[i + 2] = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
  }
  ctx.putImageData(image, 0, 0);
}

export const ImageEditor: React.FC<ImageEditorProps> = ({
  doc,
  onChange,
  onOpenPdfInEditor,
  onToast,
}) => {
  // Kept in the document, so adjustments survive switching tabs or views
  const state = doc.imageState ?? DEFAULT_STATE;
  const { rotation, flipH, flipV, brightness, contrast, grayscale, zoom, format, quality } = state;
  const setView = (patch: Partial<ImageEditorState>) => onChange({ imageState: { ...state, ...patch } });
  const edit = (patch: Partial<ImageEditorState>) =>
    onChange({ imageState: { ...state, ...patch }, dirty: true, updatedAt: Date.now() });

  const [dims, setDims] = useState({ w: 0, h: 0 });
  const imgRef = useRef<HTMLImageElement>(null);

  const srcUrl = useMemo(() => {
    if (!doc.bytes) return '';
    return bytesToDataUrl(doc.bytes, doc.mimeType || 'image/png');
  }, [doc.bytes, doc.mimeType]);

  const renderToCanvas = (): HTMLCanvasElement | null => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth) {
      onToast('error', 'This image could not be read');
      return null;
    }
    const swap = rotation % 180 !== 0;
    const canvas = document.createElement('canvas');
    canvas.width = swap ? img.naturalHeight : img.naturalWidth;
    canvas.height = swap ? img.naturalWidth : img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    ctx.restore();
    applyAdjustments(ctx, canvas.width, canvas.height, state);
    if (format === 'image/jpeg') {
      // JPEG has no transparency: put white behind the picture
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    return canvas;
  };

  const handleDownload = () => {
    const canvas = renderToCanvas();
    if (!canvas) return;
    const ext = format === 'image/png' ? 'png' : format === 'image/webp' ? 'webp' : 'jpg';
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          onToast('error', 'The image could not be saved');
          return;
        }
        downloadBlob(blob, `${stripExtension(doc.name)}_edited.${ext}`);
        onChange({ dirty: false });
        onToast('success', 'Saved edited image', `${formatBytes(blob.size)}`);
      },
      format,
      format === 'image/png' ? undefined : quality,
    );
  };

  const handleConvertToPdf = async () => {
    const canvas = renderToCanvas();
    if (!canvas) return;
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const pdfBytes = await imagesToPdf(
        [
          {
            id: doc.id,
            name: doc.name,
            dataUrl,
            width: canvas.width,
            height: canvas.height,
            rotation: 0,
            size: doc.originalSize,
          },
        ],
        { pageSize: 'fit', orientation: 'auto', marginPt: 0, fitMode: 'contain', quality: 0.92, title: stripExtension(doc.name) },
      );
      onOpenPdfInEditor(pdfBytes, `${stripExtension(doc.name)}.pdf`);
    } catch (e) {
      onToast('error', 'Conversion failed', (e as Error).message);
    }
  };

  return (
    <div className="flex h-full flex-col lg:flex-row">
      {/* Canvas Area */}
      <div className="flex flex-1 flex-col min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-3 py-2">
          <div className="flex items-center gap-1">
            <button onClick={() => edit({ rotation: (rotation + 90) % 360 })} className="toolbar-btn" title="Rotate 90°">
              <RotateCw className="h-4 w-4" />
            </button>
            <button onClick={() => edit({ flipH: !flipH })} className={`toolbar-btn ${flipH ? 'toolbar-btn-active' : ''}`} title="Flip horizontal">
              <FlipHorizontal className="h-4 w-4" />
            </button>
            <button onClick={() => edit({ flipV: !flipV })} className={`toolbar-btn ${flipV ? 'toolbar-btn-active' : ''}`} title="Flip vertical">
              <FlipVertical className="h-4 w-4" />
            </button>
            <span className="mx-1 h-4 w-px bg-line" />
            <button onClick={() => setView({ zoom: Math.max(0.25, zoom - 0.25) })} className="toolbar-btn" title="Zoom out">
              <ZoomOut className="h-4 w-4" />
            </button>
            <span className="w-12 text-center text-xs font-medium text-ink-secondary">{Math.round(zoom * 100)}%</span>
            <button onClick={() => setView({ zoom: Math.min(3, zoom + 0.25) })} className="toolbar-btn" title="Zoom in">
              <ZoomIn className="h-4 w-4" />
            </button>
            <button
              onClick={() => edit(NO_ADJUSTMENTS)}
              className="toolbar-btn px-2 gap-1 text-xs"
              title="Reset adjustments"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
          </div>
          <span className="text-xs text-ink-muted">
            {dims.w > 0 ? `${dims.w}×${dims.h} px · ` : ''}
            {formatBytes(doc.originalSize)}
          </span>
        </div>

        <div className="flex flex-1 items-center justify-center overflow-auto bg-canvas canvas-dots p-8">
          <img
            ref={imgRef}
            src={srcUrl}
            alt={doc.name}
            onLoad={(e) => setDims({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            className="max-h-[75vh] max-w-full rounded-lg shadow-paper transition-transform duration-150"
            style={{
              transform: `scale(${zoom}) rotate(${rotation}deg) scaleX(${flipH ? -1 : 1}) scaleY(${flipV ? -1 : 1})`,
              filter: `brightness(${brightness}%) contrast(${contrast}%) grayscale(${grayscale ? 100 : 0}%)`,
            }}
          />
        </div>
      </div>

      {/* Right Adjustments Panel */}
      <aside className="w-full shrink-0 border-t lg:border-t-0 lg:border-l border-line bg-surface p-5 space-y-5 lg:w-72">
        <h3 className="text-sm font-semibold text-ink">Adjust &amp; Export</h3>

        <div className="space-y-4">
          <div>
            <div className="mb-1 flex justify-between text-xs">
              <span className="label-sm">Brightness</span>
              <span>{brightness}%</span>
            </div>
            <input type="range" min={40} max={180} value={brightness} onChange={(e) => edit({ brightness: parseInt(e.target.value, 10) })} className="w-full accent-[#0f766e]" />
          </div>
          <div>
            <div className="mb-1 flex justify-between text-xs">
              <span className="label-sm">Contrast</span>
              <span>{contrast}%</span>
            </div>
            <input type="range" min={40} max={180} value={contrast} onChange={(e) => edit({ contrast: parseInt(e.target.value, 10) })} className="w-full accent-[#0f766e]" />
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-secondary">
            <input type="checkbox" checked={grayscale} onChange={(e) => edit({ grayscale: e.target.checked })} className="h-4 w-4 rounded accent-[#0f766e]" />
            Grayscale filter
          </label>
        </div>

        <div className="space-y-3 border-t border-line pt-4">
          <div className="label-sm">Output format</div>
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
                onClick={() => setView({ format: mime })}
                className={`rounded-lg border px-2 py-1.5 text-xs font-medium ${
                  format === mime ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-canvas text-ink-secondary'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {format !== 'image/png' && (
            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="label-sm">Quality</span>
                <span>{Math.round(quality * 100)}%</span>
              </div>
              <input type="range" min={0.4} max={1} step={0.05} value={quality} onChange={(e) => setView({ quality: parseFloat(e.target.value) })} className="w-full accent-[#0f766e]" />
            </div>
          )}
        </div>

        <div className="space-y-2 border-t border-line pt-4">
          <button onClick={handleDownload} className="btn-primary w-full">
            <Download className="h-4 w-4" /> Save Image
          </button>
          <button onClick={() => void handleConvertToPdf()} className="btn-secondary w-full">
            <FilePlus2 className="h-4 w-4" /> Turn into PDF
          </button>
        </div>
      </aside>
    </div>
  );
};
