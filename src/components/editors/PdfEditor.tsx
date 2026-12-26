import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  MousePointer2,
  Type,
  PenTool,
  Highlighter,
  Square,
  Circle,
  MoveUpRight,
  StickyNote,
  ImagePlus,
  Signature,
  Undo2,
  Redo2,
  Trash2,
  RotateCw,
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  ChevronRight,
  Search,
  Download,
  PanelLeft,
  ArrowUp,
  ArrowDown,
  Loader2,
  X,
} from 'lucide-react';
import type { OpenDocument, PdfAnnotation, PdfEditorSnapshot, PdfPageEntry, PdfTool } from '../../types';
import {
  extractPdfPageText,
  loadPdfDocument,
  renderPdfPageToCanvas,
  renderPdfPageToDataUrl,
  type PDFDocumentProxy,
} from '../../lib/pdfEngine';
import { exportAnnotatedPdf } from '../../lib/pdfTools';
import { downloadBytes, formatBytes, stripExtension, uid } from '../../lib/format';
import { Modal } from '../ui/Modal';

interface PdfEditorProps {
  doc: OpenDocument;
  onChange: (patch: Partial<OpenDocument>) => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, desc?: string) => void;
}

const COLORS = ['#0f766e', '#18181b', '#dc2626', '#2563eb', '#d97706', '#7c3aed', '#facc15'];

/** Moves an annotation along when its page is turned 90° clockwise. `w`/`h`: displayed page size before. */
function rotateAnnotation(a: PdfAnnotation, w: number, h: number): PdfAnnotation {
  const clamp = (v: number, max = 0.95) => Math.max(0, Math.min(max, v));
  switch (a.type) {
    case 'draw':
    case 'highlight':
      return { ...a, points: a.points.map((p) => ({ x: 1 - p.y, y: p.x })) };
    case 'rect':
    case 'ellipse':
      return { ...a, x: 1 - a.y - a.h, y: a.x, w: a.h, h: a.w };
    case 'arrow':
      return { ...a, x: 1 - a.y, y: a.x, w: -a.h, h: a.w };
    case 'image': {
      // Stays upright and keeps its size, centred on the same spot
      const nw = Math.min(1, (a.w * w) / h);
      const nh = Math.min(1, (a.h * h) / w);
      return { ...a, x: clamp(1 - (a.y + a.h / 2) - nw / 2), y: clamp(a.x + a.w / 2 - nh / 2), w: nw, h: nh };
    }
    default:
      return { ...a, x: clamp(1 - a.y - 0.05, 0.85), y: clamp(a.x) };
  }
}

export const PdfEditor: React.FC<PdfEditorProps> = ({ doc, onChange, onToast }) => {
  const [pdfProxy, setPdfProxy] = useState<PDFDocumentProxy | null>(null);
  const saved = doc.pdfState;
  const [pages, setPages] = useState<PdfPageEntry[]>(saved?.pages ?? []);
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  const [activePage, setActivePage] = useState(saved?.activePage ?? 0); // index into `pages`
  const [zoom, setZoom] = useState(saved?.zoom ?? 0.95);
  const [showSidebar, setShowSidebar] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);

  // Annotation state + undo/redo
  const [tool, setTool] = useState<PdfTool>('select');
  const [color, setColor] = useState('#dc2626');
  const [strokeWidth, setStrokeWidth] = useState(2.5);
  const [fontSize, setFontSize] = useState(15);
  const [whiteoutBg, setWhiteoutBg] = useState(false);

  const [annotations, setAnnotations] = useState<PdfAnnotation[]>(saved?.annotations ?? []);
  const [history, setHistory] = useState<PdfEditorSnapshot[]>(saved?.history ?? []);
  const [future, setFuture] = useState<PdfEditorSnapshot[]>(saved?.future ?? []);
  const [selectedAnnId, setSelectedAnnId] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);

  // Drawing draft state
  const [draftAnn, setDraftAnn] = useState<PdfAnnotation | null>(null);
  const dragRef = useRef<{ id: string; startX: number; startY: number; origX: number; origY: number; moved?: boolean } | null>(null);
  /** Text box whose current editing session already has an undo step */
  const textUndoRef = useRef<string | null>(null);
  /** Text box or note that was just placed and still holds its placeholder text */
  const newTextRef = useRef<string | null>(null);
  /** The press that placed it is still going, so its mousedown must not take the focus away */
  const keepFocusRef = useRef(false);

  // Always the latest values, for async callbacks and undo snapshots
  const currentRef = useRef<PdfEditorSnapshot>({ pages, annotations });
  currentRef.current = { pages, annotations };
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  // Keep all edits in the document, so they survive switching tabs or views
  useEffect(() => {
    if (pages.length === 0 || dragRef.current) return;
    onChangeRef.current({ pdfState: { pages, annotations, history, future, activePage, zoom } });
  }, [pages, annotations, history, future, activePage, zoom]);

  // Search state
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [pageTexts, setPageTexts] = useState<Record<number, string>>({});
  const [searchHits, setSearchHits] = useState<number[]>([]);

  // Signature pad modal
  const [showSigModal, setShowSigModal] = useState(false);
  const sigCanvasRef = useRef<HTMLCanvasElement>(null);
  const sigDrawingRef = useRef(false);

  // Refs for rendered page canvas & overlay
  const pageCanvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [pageDims, setPageDims] = useState({ w: 595, h: 842 });
  const imgInputRef = useRef<HTMLInputElement>(null);

  // Load PDF document
  useEffect(() => {
    let cancelled = false;
    let activeProxy: PDFDocumentProxy | null = null;

    const load = async () => {
      if (!doc.bytes) return;
      setLoading(true);
      setLoadError('');
      try {
        const proxy = await loadPdfDocument(doc.bytes);
        if (cancelled) {
          await proxy.destroy();
          return;
        }
        activeProxy = proxy;
        setPdfProxy(proxy);
        setPages((prev) =>
          prev.length > 0 ? prev : Array.from({ length: proxy.numPages }, (_, i) => ({
            key: uid('p'),
            originalIndex: i,
            addedRotation: 0,
          })),
        );
        setLoading(false);

        // Render thumbnails & extract text lazily in background
        for (let i = 1; i <= proxy.numPages; i++) {
          if (cancelled) break;
          try {
            const url = await renderPdfPageToDataUrl(proxy, i, {
              scale: 0.3,
              format: 'image/jpeg',
              quality: 0.65,
            });
            if (!cancelled) {
              setThumbs((prev) => ({ ...prev, [i - 1]: url }));
            }
          } catch {
            // ignore thumbnail error
          }
        }
      } catch (e) {
        if (!cancelled) {
          setLoading(false);
          setLoadError((e as Error).message);
          onToast('error', 'Could not open PDF', (e as Error).message);
        }
      }
    };
    void load();

    return () => {
      cancelled = true;
      if (activeProxy) void activeProxy.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.id]);

  // Render current active page
  const currentEntry = pages[activePage];
  useEffect(() => {
    let cancelled = false;
    const render = async () => {
      if (!pdfProxy || !currentEntry || !pageCanvasRef.current) return;
      try {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const { canvas, width, height } = await renderPdfPageToCanvas(
          pdfProxy,
          currentEntry.originalIndex + 1,
          { scale: zoom * dpr, rotation: currentEntry.addedRotation, background: '#ffffff' },
        );
        if (cancelled || !pageCanvasRef.current) return;
        const target = pageCanvasRef.current;
        target.width = width;
        target.height = height;
        const cssW = Math.round(width / dpr);
        const cssH = Math.round(height / dpr);
        target.style.width = `${cssW}px`;
        target.style.height = `${cssH}px`;
        const ctx = target.getContext('2d');
        if (ctx) ctx.drawImage(canvas, 0, 0);
        setPageDims({ w: cssW, h: cssH });
      } catch {
        // Ignore transient cancellation
      }
    };
    void render();
    return () => {
      cancelled = true;
    };
  }, [pdfProxy, currentEntry, zoom]);

  /** Stores the current state as an undo step and marks the document as changed */
  const recordUndoStep = useCallback(() => {
    const before = currentRef.current;
    setHistory((h) => [...h.slice(-40), before]);
    setFuture([]);
    onChangeRef.current({ dirty: true, updatedAt: Date.now() });
  }, []);

  const applyEdit = useCallback(
    (edit: (now: PdfEditorSnapshot) => Partial<PdfEditorSnapshot>) => {
      recordUndoStep();
      const next = { ...currentRef.current, ...edit(currentRef.current) };
      currentRef.current = next;
      setPages(next.pages);
      setAnnotations(next.annotations);
    },
    [recordUndoStep],
  );

  const addAnnotation = useCallback(
    (ann: PdfAnnotation) => applyEdit((now) => ({ annotations: [...now.annotations, ann] })),
    [applyEdit],
  );

  const restore = (snapshot: PdfEditorSnapshot) => {
    setPages(snapshot.pages);
    setAnnotations(snapshot.annotations);
    setActivePage((p) => Math.min(p, snapshot.pages.length - 1));
    setSelectedAnnId(null);
    setEditingTextId(null);
    onChangeRef.current({ dirty: true, updatedAt: Date.now() });
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    setHistory(history.slice(0, -1));
    setFuture([currentRef.current, ...future]);
    restore(history[history.length - 1]);
  };

  const handleRedo = () => {
    if (future.length === 0) return;
    setFuture(future.slice(1));
    setHistory([...history, currentRef.current]);
    restore(future[0]);
  };

  const editText = (id: string, text: string) => {
    if (textUndoRef.current !== id) {
      recordUndoStep();
      textUndoRef.current = id;
    }
    setAnnotations((prev) =>
      prev.map((a) => (a.id === id && (a.type === 'text' || a.type === 'note') ? { ...a, text } : a)),
    );
  };

  const stopEditingText = () => {
    textUndoRef.current = null;
    setEditingTextId(null);
  };

  const deleteSelected = useCallback(() => {
    if (!selectedAnnId) return;
    applyEdit((now) => ({ annotations: now.annotations.filter((a) => a.id !== selectedAnnId) }));
    setSelectedAnnId(null);
    setEditingTextId(null);
  }, [selectedAnnId, applyEdit]);

  // Keyboard shortcuts inside editor
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const inInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';
      if (inInput) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedAnnId) {
        e.preventDefault();
        deleteSelected();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Search PDF text
  const runSearch = async (query: string) => {
    setSearchQuery(query);
    if (!pdfProxy || !query.trim()) {
      setSearchHits([]);
      return;
    }
    const q = query.trim().toLowerCase();
    const cache = { ...pageTexts };
    const hits: number[] = [];
    for (let i = 0; i < pages.length; i++) {
      const orig = pages[i].originalIndex;
      if (cache[orig] === undefined) {
        cache[orig] = await extractPdfPageText(pdfProxy, orig + 1);
      }
      if (cache[orig].toLowerCase().includes(q)) hits.push(i);
    }
    setPageTexts(cache);
    setSearchHits(hits);
    if (hits.length > 0 && !hits.includes(activePage)) {
      setActivePage(hits[0]);
    }
  };

  // Overlay pointer coordinate helper (normalized 0..1)
  const getNormPt = (e: React.PointerEvent): { x: number; y: number } => {
    const rect = overlayRef.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  // The browser moves the focus on mousedown, after pointerdown has opened the new text box
  const handleOverlayMouseDown = (e: React.MouseEvent) => {
    if (keepFocusRef.current) e.preventDefault();
    keepFocusRef.current = false;
  };

  // Select the placeholder of a new text box, so typing replaces it
  const handleTextFocus = (id: string, field: HTMLTextAreaElement) => {
    if (newTextRef.current === id) field.select();
    newTextRef.current = null;
  };

  const handleOverlayPointerDown = (e: React.PointerEvent) => {
    keepFocusRef.current = false;
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('[data-ann-editor]')) return;

    const pt = getNormPt(e);

    if (tool === 'select') {
      if (target === overlayRef.current || target.tagName === 'svg') {
        setSelectedAnnId(null);
        setEditingTextId(null);
      }
      return;
    }

    if (tool === 'text') {
      const id = uid('txt');
      const ann: PdfAnnotation = {
        id,
        type: 'text',
        pageIndex: activePage,
        x: Math.min(0.85, pt.x),
        y: Math.min(0.92, pt.y),
        text: 'Type here',
        fontSize,
        color,
        opacity: 1,
        bgColor: whiteoutBg ? '#ffffff' : undefined,
      };
      addAnnotation(ann);
      setSelectedAnnId(id);
      setEditingTextId(id);
      newTextRef.current = id;
      keepFocusRef.current = true;
      setTool('select');
      return;
    }

    if (tool === 'note') {
      const id = uid('note');
      const ann: PdfAnnotation = {
        id,
        type: 'note',
        pageIndex: activePage,
        x: Math.min(0.75, pt.x),
        y: Math.min(0.88, pt.y),
        text: 'Note…',
        color: '#facc15',
        opacity: 0.96,
      };
      addAnnotation(ann);
      setSelectedAnnId(id);
      setEditingTextId(id);
      newTextRef.current = id;
      keepFocusRef.current = true;
      setTool('select');
      return;
    }

    if (tool === 'draw' || tool === 'highlight') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDraftAnn({
        id: uid('drw'),
        type: tool,
        pageIndex: activePage,
        color: tool === 'highlight' ? (color === '#18181b' ? '#facc15' : color) : color,
        opacity: tool === 'highlight' ? 0.34 : 1,
        strokeWidth: tool === 'highlight' ? 16 : strokeWidth,
        points: [pt],
      });
      return;
    }

    if (tool === 'rect' || tool === 'ellipse' || tool === 'arrow') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDraftAnn({
        id: uid('shp'),
        type: tool,
        pageIndex: activePage,
        x: pt.x,
        y: pt.y,
        w: 0,
        h: 0,
        color,
        opacity: 1,
        strokeWidth,
      });
    }
  };

  const handleOverlayPointerMove = (e: React.PointerEvent) => {
    const pt = getNormPt(e);

    if (dragRef.current) {
      const d = dragRef.current;
      const dx = pt.x - d.startX;
      const dy = pt.y - d.startY;
      if (!d.moved) {
        if (Math.hypot(dx, dy) < 0.003) return;
        d.moved = true;
        recordUndoStep();
      }
      setAnnotations((prev) =>
        prev.map((a) => {
          if (a.id !== d.id) return a;
          if (a.type === 'text' || a.type === 'note' || a.type === 'image') {
            return {
              ...a,
              x: Math.max(0, Math.min(0.95, d.origX + dx)),
              y: Math.max(0, Math.min(0.95, d.origY + dy)),
            };
          }
          return a;
        }),
      );
      return;
    }

    if (!draftAnn) return;
    if (draftAnn.type === 'draw' || draftAnn.type === 'highlight') {
      setDraftAnn({ ...draftAnn, points: [...draftAnn.points, pt] });
    } else if (draftAnn.type === 'rect' || draftAnn.type === 'ellipse' || draftAnn.type === 'arrow') {
      setDraftAnn({ ...draftAnn, w: pt.x - draftAnn.x, h: pt.y - draftAnn.y });
    }
  };

  const handleOverlayPointerUp = () => {
    if (dragRef.current) {
      const { moved } = dragRef.current;
      dragRef.current = null;
      if (moved) {
        onChange({ pdfState: { ...currentRef.current, history, future, activePage, zoom }, dirty: true, updatedAt: Date.now() });
      }
      return;
    }
    if (!draftAnn) return;

    if (draftAnn.type === 'draw' || draftAnn.type === 'highlight') {
      if (draftAnn.points.length > 1) addAnnotation(draftAnn);
    } else if (draftAnn.type === 'rect' || draftAnn.type === 'ellipse') {
      const norm = {
        ...draftAnn,
        x: draftAnn.w < 0 ? draftAnn.x + draftAnn.w : draftAnn.x,
        y: draftAnn.h < 0 ? draftAnn.y + draftAnn.h : draftAnn.y,
        w: Math.abs(draftAnn.w),
        h: Math.abs(draftAnn.h),
      };
      if (norm.w > 0.01 && norm.h > 0.01) addAnnotation(norm);
    } else if (draftAnn.type === 'arrow') {
      if (Math.hypot(draftAnn.w, draftAnn.h) > 0.015) addAnnotation(draftAnn);
    }
    setDraftAnn(null);
  };

  // Add image stamp
  const handleAddImageStamp = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onload = () => {
        const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
        const w = 0.25;
        const h = Math.min(0.4, (w / aspect) * (pageDims.w / Math.max(1, pageDims.h)));
        const id = uid('img');
        addAnnotation({ id, type: 'image', pageIndex: activePage, x: 0.35, y: 0.35, w, h, color: '#000', opacity: 1, dataUrl });
        setSelectedAnnId(id);
        setTool('select');
      };
      img.onerror = () => onToast('error', 'Could not read this image', file.name);
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  // Signature pad helpers
  /** Pointer position in canvas pixels: the pad is usually shown at a different size than it is drawn */
  const sigPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * c.width) / r.width, y: ((e.clientY - r.top) * c.height) / r.height };
  };

  const startSig = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = sigCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    const pt = sigPoint(e);
    sigDrawingRef.current = true;
    ctx.beginPath();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.moveTo(pt.x, pt.y);
  };

  const moveSig = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!sigDrawingRef.current || !sigCanvasRef.current) return;
    const c = sigCanvasRef.current;
    const ctx = c.getContext('2d')!;
    const pt = sigPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const endSig = () => {
    sigDrawingRef.current = false;
  };

  const clearSig = () => {
    const c = sigCanvasRef.current;
    if (!c) return;
    c.getContext('2d')?.clearRect(0, 0, c.width, c.height);
  };

  const insertSig = () => {
    const c = sigCanvasRef.current;
    if (!c) return;
    const pixels = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    if (!pixels.some((v, i) => i % 4 === 3 && v > 0)) {
      onToast('warning', 'Draw your signature first');
      return;
    }
    const dataUrl = c.toDataURL('image/png');
    const id = uid('sig');
    addAnnotation({ id, type: 'image', pageIndex: activePage, x: 0.36, y: 0.68, w: 0.28, h: 0.1, color: '#000', opacity: 1, dataUrl });
    setSelectedAnnId(id);
    setShowSigModal(false);
    setTool('select');
  };

  // Page management
  const rotateActivePage = async (idx = activePage) => {
    const entry = pages[idx];
    if (!pdfProxy || !entry) return;
    const page = await pdfProxy.getPage(entry.originalIndex + 1);
    const { width, height } = page.getViewport({ scale: 1, rotation: (page.rotate + entry.addedRotation) % 360 });
    applyEdit((now) => ({
      pages: now.pages.map((p, i) => (i === idx ? { ...p, addedRotation: (p.addedRotation + 90) % 360 } : p)),
      annotations: now.annotations.map((a) => (a.pageIndex === idx ? rotateAnnotation(a, width, height) : a)),
    }));
  };

  const movePageOrder = (from: number, to: number) => {
    if (to < 0 || to >= pages.length) return;
    applyEdit((now) => {
      const next = [...now.pages];
      const [m] = next.splice(from, 1);
      next.splice(to, 0, m);
      return {
        pages: next,
        // Re-index annotations following page swap
        annotations: now.annotations.map((a) => {
          if (a.pageIndex === from) return { ...a, pageIndex: to };
          if (from < to && a.pageIndex > from && a.pageIndex <= to) return { ...a, pageIndex: a.pageIndex - 1 };
          if (to < from && a.pageIndex >= to && a.pageIndex < from) return { ...a, pageIndex: a.pageIndex + 1 };
          return a;
        }),
      };
    });
    setActivePage(to);
    setSearchHits([]);
  };

  const deletePage = (idx: number) => {
    if (pages.length <= 1) {
      onToast('warning', 'A PDF must have at least 1 page');
      return;
    }
    applyEdit((now) => ({
      pages: now.pages.filter((_, i) => i !== idx),
      annotations: now.annotations
        .filter((a) => a.pageIndex !== idx)
        .map((a) => (a.pageIndex > idx ? { ...a, pageIndex: a.pageIndex - 1 } : a)),
    }));
    // Stay on the page the user was looking at
    setActivePage((p) => Math.min(p > idx ? p - 1 : p, pages.length - 2));
    setSearchHits([]);
  };

  // Save real flattened PDF
  const handleSavePdf = async () => {
    if (!doc.bytes) return;
    setSaving(true);
    try {
      const outBytes = await exportAnnotatedPdf(
        doc.bytes,
        pages.map((p) => ({ originalIndex: p.originalIndex, addedRotation: p.addedRotation })),
        annotations,
      );
      const outName = `${stripExtension(doc.name)}_edited.pdf`;
      downloadBytes(outBytes, outName, 'application/pdf');
      onChange({ dirty: false });
      onToast('success', 'Saved PDF', `${outName} (${formatBytes(outBytes.byteLength)})`);
    } catch (e) {
      onToast('error', 'Failed to export PDF', (e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (loadError) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <div className="panel max-w-md p-6 text-center">
          <div className="text-sm font-semibold text-ink">Could not open this PDF</div>
          <p className="mt-1.5 text-xs text-ink-secondary">{loadError}</p>
        </div>
      </div>
    );
  }

  const pageAnns = annotations.filter((a) => a.pageIndex === activePage);
  const svgAnns = draftAnn ? [...pageAnns, draftAnn] : pageAnns;

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-sm text-ink-secondary">
        <Loader2 className="h-5 w-5 animate-spin text-accent" /> Opening PDF…
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
          {/* Main Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-b border-line bg-surface px-2.5 py-1.5">
        {/* Annotation Tools */}
        <div className="flex flex-wrap items-center gap-0.5">
          <button
            onClick={() => setShowSidebar((s) => !s)}
            className={`toolbar-btn h-7 min-w-[1.75rem] ${showSidebar ? 'toolbar-btn-active' : ''}`}
            title="Toggle thumbnails"
          >
            <PanelLeft className="h-3.5 w-3.5" />
          </button>
          <span className="mx-0.5 h-4 w-px bg-line" />

          {(
            [
              ['select', MousePointer2, 'Select / Move'],
              ['text', Type, 'Add Text'],
              ['draw', PenTool, 'Pen'],
              ['highlight', Highlighter, 'Highlight'],
              ['rect', Square, 'Rectangle'],
              ['ellipse', Circle, 'Ellipse'],
              ['arrow', MoveUpRight, 'Arrow'],
              ['note', StickyNote, 'Sticky Note'],
            ] as [PdfTool, React.ComponentType<{ className?: string }>, string][]
          ).map(([t, Icon, label]) => (
            <button
              key={t}
              onClick={() => setTool(t)}
              className={`toolbar-btn h-7 min-w-[1.75rem] ${tool === t ? 'toolbar-btn-active' : ''}`}
              title={label}
            >
              <Icon className="h-3.5 w-3.5" />
            </button>
          ))}

          <button onClick={() => setShowSigModal(true)} className="toolbar-btn h-7 min-w-[1.75rem]" title="Add signature">
            <Signature className="h-3.5 w-3.5" />
          </button>
          <button onClick={() => imgInputRef.current?.click()} className="toolbar-btn h-7 min-w-[1.75rem]" title="Insert image stamp">
            <ImagePlus className="h-3.5 w-3.5" />
          </button>
          <input
            ref={imgInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleAddImageStamp(f);
              e.target.value = '';
            }}
          />

          <span className="mx-0.5 h-4 w-px bg-line" />

          {/* Color swatches */}
          <div className="flex items-center gap-1 px-0.5">
            {COLORS.map((c) => (
              <button
                key={c}
                onClick={() => setColor(c)}
                style={{ backgroundColor: c }}
                className={`h-3.5 w-3.5 rounded-full border transition-transform ${
                  color === c
                    ? 'scale-125 border-ink ring-2 ring-accent/30 dark:border-white'
                    : 'border-black/20 dark:border-white/35'
                }`}
                title={`Color ${c}`}
              />
            ))}
          </div>

          {tool === 'text' && (
            <label className="ml-1 inline-flex items-center gap-1 text-[11px] text-ink-secondary cursor-pointer">
              <input type="checkbox" checked={whiteoutBg} onChange={(e) => setWhiteoutBg(e.target.checked)} className="accent-[#0f766e]" />
              Whiteout
            </label>
          )}
          {tool === 'text' && (
            <select
              value={fontSize}
              onChange={(e) => setFontSize(parseInt(e.target.value, 10))}
              className="ml-1 h-7 rounded border border-line bg-canvas px-1 text-[11px]"
            >
              {[10, 12, 14, 15, 18, 22, 28, 36].map((sz) => (
                <option key={sz} value={sz}>{sz}pt</option>
              ))}
            </select>
          )}
          {(tool === 'draw' || tool === 'rect' || tool === 'ellipse' || tool === 'arrow') && (
            <input
              type="range"
              min={1}
              max={8}
              step={0.5}
              value={strokeWidth}
              onChange={(e) => setStrokeWidth(parseFloat(e.target.value))}
              className="ml-1 w-12 accent-[#0f766e]"
              title={`Stroke width ${strokeWidth}px`}
            />
          )}

          <span className="mx-0.5 h-4 w-px bg-line" />
          <button onClick={handleUndo} disabled={history.length === 0} className="toolbar-btn h-7 min-w-[1.75rem]" title="Undo (Ctrl+Z)">
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button onClick={handleRedo} disabled={future.length === 0} className="toolbar-btn h-7 min-w-[1.75rem]" title="Redo (Ctrl+Y)">
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          {selectedAnnId && (
            <button onClick={deleteSelected} className="toolbar-btn h-7 min-w-[1.75rem] text-rose-600" title="Delete selected (Del)">
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Navigation, Zoom, Save */}
        <div className="flex flex-wrap items-center gap-1">
          <div className="flex items-center gap-0.5 rounded-lg border border-line bg-canvas px-1 py-0.5 text-xs">
            <button onClick={() => setActivePage((p) => Math.max(0, p - 1))} disabled={activePage === 0} className="p-0.5 hover:text-ink disabled:opacity-30">
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="px-1 font-medium tabular-nums">
              {activePage + 1}/{pages.length}
            </span>
            <button onClick={() => setActivePage((p) => Math.min(pages.length - 1, p + 1))} disabled={activePage >= pages.length - 1} className="p-0.5 hover:text-ink disabled:opacity-30">
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="hidden sm:flex items-center">
            <button onClick={() => setZoom((z) => Math.max(0.45, z - 0.15))} className="toolbar-btn h-7 min-w-[1.75rem]" title="Zoom out">
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="w-9 text-center text-[11px] tabular-nums text-ink-secondary">{Math.round(zoom * 100)}%</span>
            <button onClick={() => setZoom((z) => Math.min(2.4, z + 0.15))} className="toolbar-btn h-7 min-w-[1.75rem]" title="Zoom in">
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>

          <button onClick={() => void rotateActivePage()} className="toolbar-btn h-7 min-w-[1.75rem]" title="Rotate current page 90°">
            <RotateCw className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setShowSearch((s) => !s)}
            className={`toolbar-btn h-7 min-w-[1.75rem] ${showSearch ? 'toolbar-btn-active' : ''}`}
            title="Search text in PDF"
          >
            <Search className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => void handleSavePdf()}
            disabled={saving}
            className="btn-primary py-1.5 px-2.5 text-xs"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            Save PDF
          </button>
        </div>
      </div>

      {/* Search Bar */}
      {showSearch && (
        <div className="no-print flex flex-wrap items-center gap-2 border-b border-line bg-canvas px-4 py-2 text-xs">
          <Search className="h-3.5 w-3.5 text-ink-muted" />
          <input
            value={searchQuery}
            onChange={(e) => void runSearch(e.target.value)}
            placeholder="Search text across all pages…"
            autoFocus
            className="input-field w-64 py-1 text-xs"
          />
          {searchQuery && (
            <span className="text-ink-secondary">
              {searchHits.length > 0 ? (
                <>
                  Found on {searchHits.length} page{searchHits.length > 1 ? 's' : ''}:{' '}
                  {searchHits.map((idx) => (
                    <button
                      key={idx}
                      onClick={() => setActivePage(idx)}
                      className={`mx-0.5 rounded px-1.5 py-0.5 font-medium ${
                        activePage === idx ? 'bg-accent text-white' : 'bg-surface border border-line hover:border-accent'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  ))}
                </>
              ) : (
                'No matches found'
              )}
            </span>
          )}
          <button onClick={() => setShowSearch(false)} className="ml-auto text-ink-muted hover:text-ink">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Main Split: Thumbnails + Page Canvas */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {showSidebar && (
          <aside className="no-print hidden sm:flex w-40 shrink-0 flex-col overflow-y-auto border-r border-line bg-canvas p-2.5 space-y-2">
            {pages.map((entry, idx) => {
              const url = thumbs[entry.originalIndex];
              const isAct = idx === activePage;
              const annCount = annotations.filter((a) => a.pageIndex === idx).length;
              return (
                <div
                  key={entry.key}
                  onClick={() => setActivePage(idx)}
                  className={`group cursor-pointer rounded-lg border p-1.5 transition ${
                    isAct
                      ? 'border-accent bg-surface ring-2 ring-accent/20 shadow-sm'
                      : 'border-line bg-surface/70 hover:border-line-strong'
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between text-[10px] font-medium text-ink-muted">
                    <span>Page {idx + 1}</span>
                    {annCount > 0 && (
                      <span className="rounded bg-accent-soft px-1 text-accent font-semibold">
                        {annCount}
                      </span>
                    )}
                  </div>
                  <div className="flex h-28 items-center justify-center overflow-hidden rounded bg-subtle/40">
                    {url ? (
                      <img
                        src={url}
                        alt={`Thumbnail ${idx + 1}`}
                        className="max-h-full max-w-full object-contain bg-white shadow-sm"
                        style={{ transform: `rotate(${entry.addedRotation}deg)` }}
                      />
                    ) : (
                      <div className="h-full w-full animate-pulse bg-subtle" />
                    )}
                  </div>
                  <div className="mt-1 flex items-center justify-between opacity-0 transition group-hover:opacity-100">
                    <div className="flex">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          movePageOrder(idx, idx - 1);
                        }}
                        disabled={idx === 0}
                        className="rounded p-0.5 text-ink-muted hover:bg-subtle disabled:opacity-25"
                        title="Move up"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          movePageOrder(idx, idx + 1);
                        }}
                        disabled={idx === pages.length - 1}
                        className="rounded p-0.5 text-ink-muted hover:bg-subtle disabled:opacity-25"
                        title="Move down"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                    </div>
                    <div className="flex">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          void rotateActivePage(idx);
                        }}
                        className="rounded p-0.5 text-ink-muted hover:bg-subtle"
                        title="Rotate"
                      >
                        <RotateCw className="h-3 w-3" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          deletePage(idx);
                        }}
                        className="rounded p-0.5 text-ink-muted hover:text-rose-600"
                        title="Delete page"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </aside>
        )}

        {/* Active Page Canvas with Annotation Overlay */}
        <div className="flex flex-1 min-w-0 flex-col overflow-hidden bg-canvas canvas-dots">
          {tool !== 'select' && (
            <div className="no-print flex shrink-0 justify-center border-b border-line bg-accent-soft/80 px-3 py-1 text-[11px] font-medium text-accent">
              {tool === 'text'
                ? 'Click anywhere on the page to add a text box'
                : tool === 'note'
                  ? 'Click anywhere on the page to place a sticky note'
                  : tool === 'draw'
                    ? 'Click and drag to draw freehand'
                    : tool === 'highlight'
                      ? 'Drag across text to highlight'
                      : `Click and drag to draw ${tool}`}
            </div>
          )}
          <div className="flex-1 overflow-auto p-5 sm:p-8">
            <div className="mx-auto flex w-fit flex-col items-center">

            <div
              className="relative overflow-hidden rounded-sm bg-white shadow-paper"
              style={{ width: pageDims.w, height: pageDims.h }}
            >
              <canvas ref={pageCanvasRef} className="block" />

              {/* Interactive Annotation Layer */}
              <div
                ref={overlayRef}
                onPointerDown={handleOverlayPointerDown}
                onMouseDown={handleOverlayMouseDown}
                onPointerMove={handleOverlayPointerMove}
                onPointerUp={handleOverlayPointerUp}
                style={{ touchAction: tool === 'select' ? 'auto' : 'none' }}
                onPointerCancel={handleOverlayPointerUp}
                className={`absolute inset-0 ${
                  tool === 'select' ? 'cursor-default' : tool === 'text' ? 'cursor-text' : 'cursor-crosshair'
                }`}
              >
                {/* SVG Layer for strokes & shapes */}
                <svg className="pointer-events-none h-full w-full" viewBox={`0 0 ${pageDims.w} ${pageDims.h}`}>
                  <defs>
                    {COLORS.map((c) => (
                      <marker
                        key={c}
                        id={`arrow-${c.slice(1)}`}
                        markerWidth="10"
                        markerHeight="10"
                        refX="8"
                        refY="3"
                        orient="auto"
                        markerUnits="strokeWidth"
                      >
                        <path d="M0,0 L0,6 L9,3 z" fill={c} />
                      </marker>
                    ))}
                  </defs>
                  {svgAnns.map((ann) => {
                    const isSel = ann.id === selectedAnnId;
                    const scaleRef = pageDims.w / 612;
                    if (ann.type === 'draw' || ann.type === 'highlight') {
                      const d = ann.points
                        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x * pageDims.w} ${p.y * pageDims.h}`)
                        .join(' ');
                      return (
                        <path
                          key={ann.id}
                          d={d}
                          fill="none"
                          stroke={ann.color}
                          strokeWidth={ann.strokeWidth * scaleRef}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeOpacity={ann.opacity}
                          className="pointer-events-stroke cursor-pointer"
                          onClick={(e) => {
                            if (tool === 'select') {
                              e.stopPropagation();
                              setSelectedAnnId(ann.id);
                            }
                          }}
                          style={isSel ? { filter: 'drop-shadow(0 0 3px #0f766e)' } : undefined}
                        />
                      );
                    }
                    if (ann.type === 'rect') {
                      const x = (ann.w < 0 ? ann.x + ann.w : ann.x) * pageDims.w;
                      const y = (ann.h < 0 ? ann.y + ann.h : ann.y) * pageDims.h;
                      const w = Math.abs(ann.w) * pageDims.w;
                      const h = Math.abs(ann.h) * pageDims.h;
                      return (
                        <rect
                          key={ann.id}
                          x={x}
                          y={y}
                          width={w}
                          height={h}
                          fill="transparent"
                          stroke={ann.color}
                          strokeWidth={ann.strokeWidth * scaleRef}
                          strokeDasharray={isSel ? '5 3' : undefined}
                          className="pointer-events-stroke cursor-pointer"
                          onClick={(e) => {
                            if (tool === 'select') {
                              e.stopPropagation();
                              setSelectedAnnId(ann.id);
                            }
                          }}
                        />
                      );
                    }
                    if (ann.type === 'ellipse') {
                      const x = (ann.w < 0 ? ann.x + ann.w : ann.x) * pageDims.w;
                      const y = (ann.h < 0 ? ann.y + ann.h : ann.y) * pageDims.h;
                      const rx = (Math.abs(ann.w) * pageDims.w) / 2;
                      const ry = (Math.abs(ann.h) * pageDims.h) / 2;
                      return (
                        <ellipse
                          key={ann.id}
                          cx={x + rx}
                          cy={y + ry}
                          rx={rx}
                          ry={ry}
                          fill="transparent"
                          stroke={ann.color}
                          strokeWidth={ann.strokeWidth * scaleRef}
                          strokeDasharray={isSel ? '5 3' : undefined}
                          className="pointer-events-stroke cursor-pointer"
                          onClick={(e) => {
                            if (tool === 'select') {
                              e.stopPropagation();
                              setSelectedAnnId(ann.id);
                            }
                          }}
                        />
                      );
                    }
                    if (ann.type === 'arrow') {
                      return (
                        <line
                          key={ann.id}
                          x1={ann.x * pageDims.w}
                          y1={ann.y * pageDims.h}
                          x2={(ann.x + ann.w) * pageDims.w}
                          y2={(ann.y + ann.h) * pageDims.h}
                          stroke={ann.color}
                          strokeWidth={ann.strokeWidth * scaleRef}
                          strokeLinecap="round"
                          markerEnd={`url(#arrow-${ann.color.slice(1)})`}
                          className="pointer-events-stroke cursor-pointer"
                          onClick={(e) => {
                            if (tool === 'select') {
                              e.stopPropagation();
                              setSelectedAnnId(ann.id);
                            }
                          }}
                        />
                      );
                    }
                    return null;
                  })}
                </svg>

                {/* HTML Layer for Text, Sticky Notes, and Images */}
                {pageAnns.map((ann) => {
                  const isSel = ann.id === selectedAnnId;
                  const isEditing = ann.id === editingTextId;
                  const scaleRef = pageDims.w / 612;

                  if (ann.type === 'text') {
                    return (
                      <div
                        key={ann.id}
                        data-ann-editor="true"
                        style={{
                          left: `${ann.x * 100}%`,
                          top: `${ann.y * 100}%`,
                          color: ann.color,
                          fontSize: `${Math.max(9, ann.fontSize * scaleRef)}px`,
                          backgroundColor: ann.bgColor || 'transparent',
                        }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setSelectedAnnId(ann.id);
                          if (!isEditing && tool === 'select') {
                            const pt = getNormPt(e);
                            dragRef.current = { id: ann.id, startX: pt.x, startY: pt.y, origX: ann.x, origY: ann.y };
                          }
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setEditingTextId(ann.id);
                        }}
                        className={`absolute rounded px-1 py-0.5 leading-tight ${
                          isSel ? 'ring-2 ring-accent' : 'hover:ring-1 hover:ring-accent/50'
                        } ${isEditing ? 'cursor-text' : 'cursor-move select-none'}`}
                      >
                        {isEditing ? (
                          <textarea
                            autoFocus
                            value={ann.text}
                            rows={Math.max(1, ann.text.split('\n').length)}
                            onChange={(e) => editText(ann.id, e.target.value)}
                            onFocus={(e) => handleTextFocus(ann.id, e.currentTarget)}
                            onBlur={stopEditingText}
                            className="min-w-[80px] resize bg-transparent focus:outline-none"
                            style={{ color: ann.color, fontSize: 'inherit' }}
                          />
                        ) : (
                          <div className="whitespace-pre">{ann.text}</div>
                        )}
                      </div>
                    );
                  }

                  if (ann.type === 'note') {
                    return (
                      <div
                        key={ann.id}
                        data-ann-editor="true"
                        style={{
                          left: `${ann.x * 100}%`,
                          top: `${ann.y * 100}%`,
                          maxWidth: `${Math.max(120, 160 * scaleRef)}px`,
                        }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setSelectedAnnId(ann.id);
                          if (!isEditing && tool === 'select') {
                            const pt = getNormPt(e);
                            dragRef.current = { id: ann.id, startX: pt.x, startY: pt.y, origX: ann.x, origY: ann.y };
                          }
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setEditingTextId(ann.id);
                        }}
                        className={`absolute rounded-md border border-amber-400 bg-amber-100/95 p-2 text-amber-950 shadow-md ${
                          isSel ? 'ring-2 ring-accent' : ''
                        }`}
                      >
                        {isEditing ? (
                          <textarea
                            autoFocus
                            value={ann.text}
                            rows={3}
                            onChange={(e) => editText(ann.id, e.target.value)}
                            onFocus={(e) => handleTextFocus(ann.id, e.currentTarget)}
                            onBlur={stopEditingText}
                            className="w-36 resize bg-transparent text-xs focus:outline-none"
                          />
                        ) : (
                          <div className="whitespace-pre-wrap text-xs cursor-move">{ann.text}</div>
                        )}
                      </div>
                    );
                  }

                  if (ann.type === 'image') {
                    return (
                      <div
                        key={ann.id}
                        data-ann-editor="true"
                        style={{
                          left: `${ann.x * 100}%`,
                          top: `${ann.y * 100}%`,
                          width: `${ann.w * 100}%`,
                          height: `${ann.h * 100}%`,
                        }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setSelectedAnnId(ann.id);
                          if (tool === 'select') {
                            const pt = getNormPt(e);
                            dragRef.current = { id: ann.id, startX: pt.x, startY: pt.y, origX: ann.x, origY: ann.y };
                          }
                        }}
                        className={`absolute cursor-move ${
                          isSel ? 'ring-2 ring-accent ring-offset-1' : 'hover:ring-1 hover:ring-accent/40'
                        }`}
                      >
                        <img
                          src={ann.dataUrl}
                          alt="Stamp"
                          draggable={false}
                          className="h-full w-full object-contain pointer-events-none select-none"
                        />
                      </div>
                    );
                  }

                  return null;
                })}
              </div>
            </div>
          </div>
          </div>
        </div>
      </div>

      {/* Status Bar */}
      <div className="no-print flex items-center justify-between border-t border-line bg-surface px-4 py-1 text-[11px] text-ink-muted">
        <span>
          Page {activePage + 1} of {pages.length} · {annotations.length} annotation{annotations.length === 1 ? '' : 's'}
        </span>
        <span>Double-click text or notes to edit · Del removes selected · Save PDF flattens changes</span>
      </div>

      {/* Signature Modal */}
      <Modal open={showSigModal} onClose={() => setShowSigModal(false)} title="Draw Signature">
        <div className="p-5 space-y-4">
          <div className="overflow-hidden rounded-xl border border-line-strong bg-white">
            <canvas
              ref={sigCanvasRef}
              width={440}
              height={160}
              onPointerDown={startSig}
              onPointerMove={moveSig}
              onPointerUp={endSig}
              onPointerLeave={endSig}
              style={{ touchAction: 'none' }}
              className="w-full cursor-crosshair"
            />
          </div>
          <p className="text-xs text-ink-muted">Draw your signature above using your mouse, trackpad, or touch screen.</p>
          <div className="flex justify-between gap-2">
            <button onClick={clearSig} className="btn-secondary text-xs">
              Clear
            </button>
            <div className="flex gap-2">
              <button onClick={() => setShowSigModal(false)} className="btn-ghost text-xs">
                Cancel
              </button>
              <button onClick={insertSig} className="btn-primary text-xs">
                Place Signature
              </button>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
};
