import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { FolderOpen, Sun, Moon, Command, Clock, Star, Trash2, ArrowLeft, UploadCloud, Loader2 } from 'lucide-react';
import type { AppView, OpenDocument, RecentFileMeta, ToastMessage } from './types';
import {
  ALL_TOOLS,
  TOOL_MAP,
  loadStarredToolIds,
  saveStarredToolIds,
  type ToolCategoryId,
  type ToolDefinition,
} from './data/toolsCatalog';
import { UNIVERSAL_ACCEPT, getDocKindBadgeColor, getDocKindLabel } from './lib/fileDetect';
import {
  clearRecentDocuments,
  deleteRecentDocument,
  listRecentFiles,
  loadRecentDocument,
  saveRecentDocument,
} from './lib/storage';
import { formatBytes, formatRelativeTime, uid } from './lib/format';
import { Sidebar } from './components/Sidebar';
import { HomeView } from './components/HomeView';
import { AboutView, ShortcutsView } from './components/tools/ResourceViews';
import { ToolIcon } from './components/tools/ToolIcon';
import { ToastContainer } from './components/ui/Toast';
import { CommandPalette } from './components/ui/CommandPalette';
import { ErrorBoundary } from './components/ui/ErrorBoundary';

// Each view is downloaded when it is first opened, so the start page stays fast
const ImagesToPdfView = lazy(() => import('./components/ImagesToPdfView').then((m) => ({ default: m.ImagesToPdfView })));
const PdfToImagesView = lazy(() => import('./components/PdfToImagesView').then((m) => ({ default: m.PdfToImagesView })));
const CompressPdfView = lazy(() => import('./components/CompressPdfView').then((m) => ({ default: m.CompressPdfView })));
const MergeOrganizeView = lazy(() => import('./components/MergeOrganizeView').then((m) => ({ default: m.MergeOrganizeView })));
const DocumentStudioView = lazy(() => import('./components/DocumentStudioView').then((m) => ({ default: m.DocumentStudioView })));
const GenericBatchPdfTool = lazy(() => import('./components/tools/GenericBatchPdfTool').then((m) => ({ default: m.GenericBatchPdfTool })));
const AiAndOcrTools = lazy(() => import('./components/tools/AiAndOcrTools').then((m) => ({ default: m.AiAndOcrTools })));
const CreativeTools = lazy(() => import('./components/tools/CreativeTools').then((m) => ({ default: m.CreativeTools })));
const BusinessTools = lazy(() => import('./components/tools/BusinessTools').then((m) => ({ default: m.BusinessTools })));
const CollabTools = lazy(() => import('./components/tools/CollabTools').then((m) => ({ default: m.CollabTools })));

export function App() {
  const [activeView, setActiveView] = useState<AppView>('home');
  const [activeCategory, setActiveCategory] = useState<ToolCategoryId | 'all'>('all');
  const [activeTool, setActiveTool] = useState<ToolDefinition | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('openfolio_theme');
      if (saved) return saved === 'dark';
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true;
    } catch {
      return true;
    }
  });

  const [openDocs, setOpenDocs] = useState<OpenDocument[]>([]);
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [recentFiles, setRecentFiles] = useState<RecentFileMeta[]>([]);
  const [starredIds, setStarredIds] = useState<string[]>(() => loadStarredToolIds());
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [pendingImages, setPendingImages] = useState<File[]>([]);
  const [chainedPdf, setChainedPdf] = useState<{ bytes: Uint8Array; name: string } | null>(null);
  const [globalDrag, setGlobalDrag] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try { localStorage.setItem('openfolio_theme', darkMode ? 'dark' : 'light'); } catch { /* ignore */ }
  }, [darkMode]);

  const refreshRecent = useCallback(async () => {
    setRecentFiles(await listRecentFiles());
  }, []);

  useEffect(() => { void refreshRecent(); }, [refreshRecent]);

  const addToast = useCallback((type: ToastMessage['type'], title: string, description?: string) => {
    const id = uid('toast');
    setToasts((prev) => [...prev.slice(-3), { id, type, title, description }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4200);
  }, []);

  const dismissToast = useCallback((id: string) => setToasts((prev) => prev.filter((t) => t.id !== id)), []);

  /** Version of each open document that was last copied to Recent files */
  const storedDocs = useRef(new Map<string, OpenDocument>());

  // Keep a private copy of edits, so that a closed tab or a crash does not lose work
  useEffect(() => {
    const changed = openDocs.filter((d) => storedDocs.current.get(d.id) !== d);
    if (changed.length === 0) return;
    const timer = setTimeout(() => {
      for (const d of changed) storedDocs.current.set(d.id, d);
      void Promise.all(changed.map(saveRecentDocument)).then(refreshRecent);
    }, 1200);
    return () => clearTimeout(timer);
  }, [openDocs, refreshRecent]);

  const hasUnsaved = openDocs.some((d) => d.dirty);
  useEffect(() => {
    if (!hasUnsaved) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasUnsaved]);

  const openDocumentObj = useCallback(
    (doc: OpenDocument) => {
      setOpenDocs((prev) => (prev.some((d) => d.id === doc.id) ? prev : [...prev, doc]));
      setActiveDocId(doc.id);
      setActiveView('editor');
      storedDocs.current.set(doc.id, doc);
      void saveRecentDocument(doc).then(refreshRecent);
    },
    [refreshRecent],
  );

  const handleOpenFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      const allImages = files.length > 1 && files.every((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|svg|avif)$/i.test(f.name));
      if (allImages && activeView === 'home') {
        setPendingImages(files);
        setActiveView('img-to-pdf');
        addToast('info', `Loaded ${files.length} images into Images → PDF`);
        return;
      }
      let lastId: string | null = null;
      let opened = 0;
      for (const file of files) {
        try {
          const { loadFileAsOpenDocument } = await import('./lib/openFile');
          const doc = await loadFileAsOpenDocument(file);
          setOpenDocs((prev) => [...prev, doc]);
          lastId = doc.id;
          opened++;
          storedDocs.current.set(doc.id, doc);
          void saveRecentDocument(doc).then(refreshRecent);
        } catch (e) {
          addToast('error', `Could not open ${file.name}`, (e as Error).message);
        }
      }
      if (lastId) {
        setActiveDocId(lastId);
        setActiveView('editor');
        addToast('success', `Opened ${opened} file${opened > 1 ? 's' : ''}`);
      }
    },
    [activeView, addToast, refreshRecent],
  );

  const handleOpenTool = useCallback((tool: ToolDefinition) => {
    setActiveTool(tool);
    if (tool.runner === 'core-editor') setActiveView('editor');
    else if (tool.runner === 'core-img-to-pdf') setActiveView('img-to-pdf');
    else if (tool.runner === 'core-pdf-to-img') setActiveView('pdf-to-img');
    else if (tool.runner === 'core-compress') setActiveView('compress');
    else if (tool.runner === 'core-merge') setActiveView('merge');
    else setActiveView('tool');
  }, []);

  const handleNavigate = useCallback((view: AppView) => {
    if (view === 'home') setActiveCategory('all');
    setActiveView(view);
  }, []);

  const handleSelectCategory = useCallback((cat: ToolCategoryId) => {
    setActiveCategory(cat);
    setActiveView('home');
    setTimeout(() => document.getElementById('all-tools-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 40);
  }, []);

  const handleToggleStar = useCallback((toolId: string) => {
    setStarredIds((prev) => {
      const next = prev.includes(toolId) ? prev.filter((id) => id !== toolId) : [...prev, toolId];
      saveStarredToolIds(next);
      return next;
    });
  }, []);

  const handleChainPdf = useCallback(
    (bytes: Uint8Array, name: string, targetToolId: string) => {
      const target = TOOL_MAP.get(targetToolId);
      if (!target) return;
      setChainedPdf({ bytes, name });
      setActiveTool(target);
      if (target.runner === 'core-compress') setActiveView('compress');
      else if (target.runner === 'core-pdf-to-img') setActiveView('pdf-to-img');
      else setActiveView('tool');
      addToast('info', `Sent to ${target.title}`, name);
    },
    [addToast],
  );

  const handleOpenPdfInEditor = useCallback(
    (bytes: Uint8Array, name: string) => {
      openDocumentObj({
        id: uid('doc'), name, kind: 'pdf', ext: 'pdf', mimeType: 'application/pdf',
        originalSize: bytes.byteLength, bytes, dirty: false, updatedAt: Date.now(),
      });
      addToast('success', 'Opened in PDF Editor', name);
    },
    [openDocumentObj, addToast],
  );

  const handleUpdateDoc = useCallback((id: string, patch: Partial<OpenDocument>) => {
    setOpenDocs((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  }, []);

  const handleCloseDoc = useCallback(async (id: string) => {
    const doc = openDocs.find((d) => d.id === id);
    if (!doc) return;
    const stored = storedDocs.current.get(id) === doc && !doc.dirty ? true : await saveRecentDocument(doc);
    if (doc.dirty) {
      const outcome = stored
        ? 'A copy with your changes stays in Recent files on this device.'
        : 'Your changes will be lost.';
      if (!window.confirm(`"${doc.name}" has changes you have not downloaded yet.\n\n${outcome}\n\nClose it?`)) return;
    }
    storedDocs.current.delete(id);
    setOpenDocs((prev) => prev.filter((d) => d.id !== id));
    setActiveDocId((active) => {
      if (active !== id) return active;
      const rest = openDocs.filter((d) => d.id !== id);
      return rest.length > 0 ? rest[rest.length - 1].id : null;
    });
    void refreshRecent();
  }, [openDocs, refreshRecent]);

  const handleNewDoc = useCallback(async (kind: 'docx' | 'spreadsheet' | 'markdown' | 'text') => {
    try {
      const { createBlankDoc } = await import('./lib/sampleDocs');
      openDocumentObj(createBlankDoc(kind));
    } catch (e) {
      addToast('error', 'Could not create document', (e as Error).message);
    }
  }, [openDocumentObj, addToast]);

  const handleTrySample = useCallback(async (kind: 'pdf' | 'docx' | 'xlsx') => {
    try {
      const { createSampleDocxDoc, createSamplePdfDoc, createSampleSpreadsheetDoc } = await import('./lib/sampleDocs');
      const doc = kind === 'pdf' ? await createSamplePdfDoc() : kind === 'docx' ? await createSampleDocxDoc() : createSampleSpreadsheetDoc();
      openDocumentObj(doc);
      addToast('success', `Loaded ${doc.name}`);
    } catch (e) {
      addToast('error', 'Failed to generate sample', (e as Error).message);
    }
  }, [openDocumentObj, addToast]);

  const handleReopenRecent = useCallback(async (id: string) => {
    const existing = openDocs.find((d) => d.id === id);
    if (existing) { setActiveDocId(existing.id); setActiveView('editor'); return; }
    const doc = await loadRecentDocument(id);
    if (!doc) { addToast('warning', 'File no longer cached locally'); await deleteRecentDocument(id); void refreshRecent(); return; }
    openDocumentObj(doc);
  }, [openDocs, openDocumentObj, addToast, refreshRecent]);

  // Global shortcuts: Ctrl+K, Ctrl+O
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaletteOpen((p) => !p); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') { e.preventDefault(); fileInputRef.current?.click(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Global drag-and-drop overlay (drop any file anywhere on OpenFolio!)
  useEffect(() => {
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types?.includes('Files');
    const hide = () => setGlobalDrag(false);
    const onOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setGlobalDrag(true);
    };
    const onLeave = (e: DragEvent) => {
      // No related target: the pointer left the window
      if (!e.relatedTarget) hide();
    };
    const onDrop = (e: DragEvent) => {
      // Only intercept if a nested dropzone didn't already handle it
      if (!e.defaultPrevented && e.dataTransfer?.files?.length) {
        e.preventDefault();
        void handleOpenFiles(Array.from(e.dataTransfer.files));
      }
    };
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('dragend', hide);
    window.addEventListener('drop', onDrop);
    // Capture phase: drop zones stop the event before it would bubble up to the window
    window.addEventListener('drop', hide, true);
    return () => {
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('dragend', hide);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('drop', hide, true);
    };
  }, [handleOpenFiles]);

  const topTitle =
    activeView === 'home' ? 'Dashboard'
      : activeView === 'recent' ? 'Recent files'
        : activeView === 'starred' ? 'Starred'
          : activeView === 'editor' ? 'Document Editor'
            : activeView === 'shortcuts' ? 'Shortcuts & Tips'
              : activeView === 'about' ? 'About OpenFolio'
                : activeView === 'tool' && activeTool ? activeTool.title
                  : activeView === 'img-to-pdf' ? 'Images → PDF'
                    : activeView === 'pdf-to-img' ? 'PDF → Images'
                      : activeView === 'compress' ? 'Compress PDF'
                        : 'Merge & Organize';

  const isEditorFullHeight = activeView === 'editor' && openDocs.length > 0;
  const starredTools = ALL_TOOLS.filter((t) => starredIds.includes(t.id));

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-canvas text-ink">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={UNIVERSAL_ACCEPT}
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          if (files.length > 0) void handleOpenFiles(files);
          e.target.value = '';
        }}
      />

      <Sidebar
        activeView={activeView}
        activeCategory={activeCategory}
        onNavigate={handleNavigate}
        onSelectCategory={handleSelectCategory}
        openDocCount={openDocs.length}
        starredCount={starredIds.length}
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((d) => !d)}
        onOpenPalette={() => setPaletteOpen(true)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
      />

      <div className="flex flex-1 min-w-0 flex-col overflow-hidden">
        <header className="no-print flex h-14 shrink-0 items-center justify-between border-b border-line bg-surface/90 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="truncate text-sm font-semibold text-ink">{topTitle}</span>
            <span className="hidden sm:inline-flex items-center rounded-full border border-line bg-canvas px-2 py-0.5 text-[10px] font-medium text-ink-muted">
              100% Local
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button onClick={() => setPaletteOpen(true)} className="btn-ghost md:hidden p-2" aria-label="Search"><Command className="h-4 w-4" /></button>
            <button onClick={() => fileInputRef.current?.click()} className="btn-secondary py-1.5 px-3 text-xs">
              <FolderOpen className="h-3.5 w-3.5" /> Open file
            </button>
            <button onClick={() => setDarkMode((d) => !d)} className="btn-ghost p-2" title={darkMode ? 'Light mode' : 'Dark mode'}>
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className={`flex-1 min-h-0 ${isEditorFullHeight ? 'overflow-hidden' : 'overflow-y-auto'}`}>
          <ErrorBoundary key={activeView === 'tool' ? activeTool?.id : activeView}>
          <Suspense fallback={<div className="flex h-full min-h-[40vh] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-accent" aria-label="Loading" /></div>}>
          {activeView === 'home' && (
            <HomeView
              activeCategory={activeCategory}
              onSelectCategory={setActiveCategory}
              onOpenTool={handleOpenTool}
              onOpenFiles={(f) => void handleOpenFiles(f)}
              onNewDoc={(kind) => void handleNewDoc(kind)}
              onTrySample={(k) => void handleTrySample(k)}
              starredIds={starredIds}
              onToggleStar={handleToggleStar}
              onOpenPalette={() => setPaletteOpen(true)}
            />
          )}

          {activeView === 'recent' && (
            <div className="mx-auto max-w-4xl px-4 py-8 sm:px-8 pb-24">
              <div className="flex items-center justify-between mb-5">
                <div>
                  <h1 className="text-2xl font-bold text-ink flex items-center gap-2"><Clock className="h-5 w-5 text-accent" /> Recent files</h1>
                  <p className="text-sm text-ink-secondary">Stored privately on your device inside browser IndexedDB.</p>
                </div>
                {recentFiles.length > 0 && (
                  <button onClick={async () => { await clearRecentDocuments(); setRecentFiles([]); addToast('info', 'Cleared recent files'); }} className="btn-ghost text-xs hover:text-rose-500">Clear all</button>
                )}
              </div>
              {recentFiles.length === 0 ? (
                <div className="panel py-16 text-center text-sm text-ink-muted">No recent files yet. Open any PDF, DOCX, XLSX, or image to see it here.</div>
              ) : (
                <div className="divide-y divide-line rounded-xl border border-line bg-surface">
                  {recentFiles.map((f) => (
                    <div key={f.id} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-canvas/70">
                      <button onClick={() => void handleReopenRecent(f.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                        <span className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase ${getDocKindBadgeColor(f.kind)}`}>{getDocKindLabel(f.kind, f.ext)}</span>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium text-ink">{f.name}</div>
                          <div className="text-xs text-ink-muted">{formatBytes(f.size)} · {formatRelativeTime(f.updatedAt)}</div>
                        </div>
                      </button>
                      <button onClick={async () => { await deleteRecentDocument(f.id); void refreshRecent(); }} className="rounded p-1.5 text-ink-muted hover:text-rose-500"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeView === 'starred' && (
            <div className="mx-auto max-w-5xl px-4 py-8 sm:px-8 pb-24">
              <h1 className="text-2xl font-bold text-ink flex items-center gap-2"><Star className="h-5 w-5 text-amber-400 fill-current" /> Starred Tools</h1>
              <p className="mt-1 text-sm text-ink-secondary">Hover over any tool on the Dashboard and click the star icon to pin it here.</p>
              {starredTools.length === 0 ? (
                <div className="panel mt-6 py-16 text-center text-sm text-ink-muted">No starred tools yet.</div>
              ) : (
                <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {starredTools.map((t) => (
                    <div key={t.id} onClick={() => handleOpenTool(t)} className="panel flex cursor-pointer items-start gap-3 p-4 hover:border-accent/50 transition">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent"><ToolIcon name={t.iconName} className="h-4 w-4" /></div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-sm font-semibold text-ink">{t.title}</span>
                          <button onClick={(e) => { e.stopPropagation(); handleToggleStar(t.id); }} className="text-amber-400"><Star className="h-3.5 w-3.5 fill-current" /></button>
                        </div>
                        <p className="mt-0.5 text-xs text-ink-muted">{t.description}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeView === 'shortcuts' && <ShortcutsView onBack={() => setActiveView('home')} />}
          {activeView === 'about' && <AboutView onBack={() => setActiveView('home')} toolCount={ALL_TOOLS.length} />}

          {activeView === 'img-to-pdf' && (
            <div className="relative">
              <button onClick={() => setActiveView('home')} className="btn-ghost ml-4 mt-3 text-xs sm:ml-8"><ArrowLeft className="h-3.5 w-3.5" /> Back to Dashboard</button>
              <ImagesToPdfView initialFiles={pendingImages} onConsumeInitialFiles={() => setPendingImages([])} onOpenPdfInEditor={handleOpenPdfInEditor} onToast={addToast} />
            </div>
          )}
          {activeView === 'pdf-to-img' && (
            <div>
              <button onClick={() => setActiveView('home')} className="btn-ghost ml-4 mt-3 text-xs sm:ml-8"><ArrowLeft className="h-3.5 w-3.5" /> Back to Dashboard</button>
              <PdfToImagesView initialPdf={chainedPdf} onConsumeInitialPdf={() => setChainedPdf(null)} onToast={addToast} />
            </div>
          )}
          {activeView === 'compress' && (
            <div>
              <button onClick={() => setActiveView('home')} className="btn-ghost ml-4 mt-3 text-xs sm:ml-8"><ArrowLeft className="h-3.5 w-3.5" /> Back to Dashboard</button>
              <CompressPdfView initialPdf={chainedPdf} onConsumeInitialPdf={() => setChainedPdf(null)} onOpenPdfInEditor={handleOpenPdfInEditor} onToast={addToast} />
            </div>
          )}
          {activeView === 'merge' && (
            <div>
              <button onClick={() => setActiveView('home')} className="btn-ghost ml-4 mt-3 text-xs sm:ml-8"><ArrowLeft className="h-3.5 w-3.5" /> Back to Dashboard</button>
              <MergeOrganizeView onOpenPdfInEditor={handleOpenPdfInEditor} onToast={addToast} />
            </div>
          )}

          {activeView === 'editor' && (
            <DocumentStudioView
              docs={openDocs} activeDocId={activeDocId} onSelectDoc={setActiveDocId} onCloseDoc={(id) => void handleCloseDoc(id)}
              onUpdateDoc={handleUpdateDoc} onOpenFiles={(f) => void handleOpenFiles(f)}
              onTriggerFilePicker={() => fileInputRef.current?.click()} onNewDoc={(kind) => void handleNewDoc(kind)}
              onTrySample={(k) => void handleTrySample(k)} onOpenPdfInEditor={handleOpenPdfInEditor}
              onToast={addToast} darkMode={darkMode}
            />
          )}

          {activeView === 'tool' && activeTool && activeTool.runner === 'generic-pdf' && (
            <GenericBatchPdfTool
              key={activeTool.id}
              tool={activeTool}
              initialPdf={chainedPdf}
              onConsumeInitialPdf={() => setChainedPdf(null)}
              onBack={() => setActiveView('home')}
              onOpenPdfInEditor={handleOpenPdfInEditor}
              onChainPdf={handleChainPdf}
              onToast={addToast}
            />
          )}
          {activeView === 'tool' && activeTool && activeTool.runner === 'ai-ocr' && (
            <AiAndOcrTools key={activeTool.id} tool={activeTool} onBack={() => setActiveView('home')} onOpenPdfInEditor={handleOpenPdfInEditor} onToast={addToast} />
          )}
          {activeView === 'tool' && activeTool && activeTool.runner === 'creative' && (
            <CreativeTools key={activeTool.id} tool={activeTool} onBack={() => setActiveView('home')} onOpenPdfInEditor={handleOpenPdfInEditor} onToast={addToast} />
          )}
          {activeView === 'tool' && activeTool && activeTool.runner === 'business' && (
            <BusinessTools key={activeTool.id} tool={activeTool} onBack={() => setActiveView('home')} onToast={addToast} />
          )}
          {activeView === 'tool' && activeTool && activeTool.runner === 'collab' && (
            <CollabTools key={activeTool.id} tool={activeTool} onBack={() => setActiveView('home')} onToast={addToast} />
          )}
          </Suspense>
          </ErrorBoundary>
        </main>
      </div>

      <CommandPalette
        open={paletteOpen} onClose={() => setPaletteOpen(false)} onOpenTool={handleOpenTool}
        onOpenFile={() => fileInputRef.current?.click()} onNewDoc={(kind) => void handleNewDoc(kind)}
        darkMode={darkMode} onToggleDark={() => setDarkMode((d) => !d)}
      />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      {/* Global Drag-and-Drop Overlay */}
      {globalDrag && (
        <div className="pointer-events-none fixed inset-0 z-[90] flex items-center justify-center bg-canvas/80 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-accent bg-surface px-12 py-10 shadow-2xl">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-soft text-accent">
              <UploadCloud className="h-7 w-7" />
            </div>
            <div className="text-lg font-semibold text-ink">Drop to open in OpenFolio</div>
            <div className="text-xs text-ink-secondary">PDF, DOCX, ODT, XLSX, CSV, PPTX, Markdown, code, or images</div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
