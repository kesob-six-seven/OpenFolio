import React, { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Star,
  Sparkles,
  FileText,
  Table2,
  FileCode2,
  ShieldCheck,
} from 'lucide-react';
import {
  ALL_TOOLS,
  TOOL_CATEGORIES,
  type ToolCategoryId,
  type ToolDefinition,
} from '../data/toolsCatalog';
import { UNIVERSAL_ACCEPT } from '../lib/fileDetect';
import { DropZone } from './ui/DropZone';
import { ToolIcon } from './tools/ToolIcon';

interface HomeViewProps {
  activeCategory: ToolCategoryId | 'all';
  onSelectCategory: (cat: ToolCategoryId | 'all') => void;
  onOpenTool: (tool: ToolDefinition) => void;
  onOpenFiles: (files: File[]) => void;
  onNewDoc: (kind: 'docx' | 'spreadsheet' | 'markdown' | 'text') => void;
  onTrySample: (kind: 'pdf' | 'docx' | 'xlsx') => void;
  starredIds: string[];
  onToggleStar: (toolId: string) => void;
  onOpenPalette: () => void;
}

const START_WITH_IDS = [
  'edit-pdf',
  'sign-pdf',
  'merge-pdfs',
  'compress-pdf',
  'split-pdf',
  'pdf-to-word',
  'images-to-pdf',
  'scan-document',
];

export const HomeView: React.FC<HomeViewProps> = ({
  activeCategory,
  onSelectCategory,
  onOpenTool,
  onOpenFiles,
  onNewDoc,
  onTrySample,
  starredIds,
  onToggleStar,
  onOpenPalette,
}) => {
  const [searchQuery, setSearchQuery] = useState('');

  const startWithTools = useMemo(
    () =>
      START_WITH_IDS.map((id) => ALL_TOOLS.find((t) => t.id === id)).filter(
        (t): t is ToolDefinition => !!t,
      ),
    [],
  );

  const filteredTools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ALL_TOOLS.filter((t) => {
      if (activeCategory !== 'all' && t.category !== activeCategory) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    });
  }, [activeCategory, searchQuery]);

  const categoriesToRender = useMemo(() => {
    const q = searchQuery.trim();
    return TOOL_CATEGORIES.filter((c) => {
      if (activeCategory !== 'all' && c.id !== activeCategory) return false;
      return filteredTools.some((t) => t.category === c.id) || !q;
    });
  }, [activeCategory, filteredTools, searchQuery]);

  return (
    <div className="mx-auto max-w-[1120px] px-4 py-10 sm:px-8 sm:py-14 pb-24 md:pb-16">
      {/* === CLEAN MINIMAL HERO === */}
      <div className="max-w-3xl mx-auto text-center">
        <div className="space-y-5 flex flex-col items-center">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/80 px-3 py-1 text-[11px] font-medium text-ink-secondary shadow-sm">
            <ShieldCheck className="h-3.5 w-3.5 text-accent" />
            <span>Open source · 100% browser-local · Zero uploads</span>
          </div>

          <div>
            <h1 className="font-serif text-4xl font-medium tracking-tight text-ink sm:text-[50px] sm:leading-[1.08]">
              Every PDF &amp; Document Tool,
              <br />
              Quietly in Your Browser
            </h1>
            <p className="mt-3.5 max-w-xl mx-auto text-sm leading-relaxed text-ink-secondary sm:text-[15.5px]">
              Edit, merge, split, compress, OCR, sign, and convert PDFs, DOCX, XLSX, PPTX, ODT,
              Markdown &amp; images — <span className="text-ink font-medium">free, no watermark, works offline.</span>
            </p>
          </div>

          {/* Inline Search Tools */}
          <div className="relative w-full max-w-lg">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search all ${ALL_TOOLS.length} tools…`}
              className="w-full rounded-2xl border border-line bg-surface py-3.5 pl-11 pr-20 text-sm text-ink placeholder:text-ink-muted shadow-soft transition focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
            <button
              onClick={onOpenPalette}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg border border-line bg-canvas px-2 py-0.5 text-[10px] font-medium text-ink-muted hover:text-ink"
            >
              Ctrl K
            </button>
          </div>
        </div>
      </div>

      {/* === "START WITH" 8-CARD QUICK GRID === */}
      {!searchQuery.trim() && activeCategory === 'all' && (
        <div className="mt-12">
          <h2 className="mb-3.5 text-xs font-medium uppercase tracking-wider text-ink-muted">Quick start</h2>
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
            {startWithTools.map((tool, idx) => {
              const isHero = idx === 0;
              return (
                <button
                  key={tool.id}
                  onClick={() => onOpenTool(tool)}
                  className={`group flex flex-col justify-between rounded-2xl border p-5 text-left transition-all hover:-translate-y-0.5 min-h-[120px] ${
                    isHero
                      ? 'border-transparent bg-accent text-white shadow-soft hover:bg-accent-hover'
                      : 'border-line bg-surface text-ink shadow-soft hover:border-accent/40 hover:shadow-md'
                  }`}
                >
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${
                      isHero
                        ? 'bg-white/15 text-white'
                        : 'bg-subtle text-ink-secondary group-hover:bg-accent-soft group-hover:text-accent'
                    }`}
                  >
                    <ToolIcon name={tool.iconName} className="h-4 w-4" />
                  </div>
                  <div className="mt-5 text-[13.5px] font-semibold leading-snug">{tool.title}</div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* === UNIVERSAL DROPZONE + CREATE BLANK / SAMPLES === */}
      {!searchQuery.trim() && activeCategory === 'all' && (
        <div className="mt-7 grid gap-4 lg:grid-cols-[1fr_340px]">
          <DropZone
            onFiles={onOpenFiles}
            multiple
            compact
            accept={UNIVERSAL_ACCEPT}
            title="Drop any PDF, DOCX, ODT, XLSX, CSV, PPTX, Markdown, code, or image"
            subtitle="Auto-opens inside our multi-tab Document Viewer & Editor — drop multiple images to build a PDF"
          />
          <div className="panel flex flex-col justify-between gap-3 p-4">
            <div>
              <div className="label-sm mb-2 flex items-center gap-1.5">
                <Plus className="h-3.5 w-3.5 text-accent" /> Create blank document
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button onClick={() => onNewDoc('docx')} className="btn-secondary py-1.5 px-2.5 text-xs"><FileText className="h-3.5 w-3.5 text-blue-500" /> DOCX</button>
                <button onClick={() => onNewDoc('spreadsheet')} className="btn-secondary py-1.5 px-2.5 text-xs"><Table2 className="h-3.5 w-3.5 text-emerald-500" /> XLSX</button>
                <button onClick={() => onNewDoc('markdown')} className="btn-secondary py-1.5 px-2.5 text-xs"><FileCode2 className="h-3.5 w-3.5 text-teal-500" /> MD</button>
              </div>
            </div>
            <div className="border-t border-line pt-2.5">
              <div className="label-sm mb-1.5 flex items-center gap-1">
                <Sparkles className="h-3 w-3 text-accent" /> Try sample files
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <button onClick={() => onTrySample('pdf')} className="font-medium text-accent hover:underline">Sample PDF</button>
                <span className="text-line-strong">·</span>
                <button onClick={() => onTrySample('docx')} className="font-medium text-accent hover:underline">Sample DOCX</button>
                <span className="text-line-strong">·</span>
                <button onClick={() => onTrySample('xlsx')} className="font-medium text-accent hover:underline">Sample XLSX</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* === PROFESSIONAL PDF TOOLS (ALL 71 TOOLS + CATEGORY FILTER PILLS) === */}
      <div className="mt-12" id="all-tools-section">
        <div className="flex flex-col gap-1">
          <h2 className="text-2xl font-bold tracking-tight text-ink">Professional PDF Tools</h2>
          <p className="text-xs text-ink-secondary sm:text-sm">
            All-in-one free PDF &amp; document toolkit. {ALL_TOOLS.length} tools, no watermark, no sign-up, works offline.
          </p>
        </div>

        {/* Category Filter Pills */}
        <div className="mt-4 flex gap-1.5 overflow-x-auto pb-2">
          <button
            onClick={() => onSelectCategory('all')}
            className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
              activeCategory === 'all'
                ? 'border-transparent bg-ink text-surface dark:bg-white dark:text-zinc-950'
                : 'border-line bg-surface text-ink-secondary hover:border-line-strong hover:text-ink'
            }`}
          >
            All ({ALL_TOOLS.length})
          </button>
          {TOOL_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              onClick={() => onSelectCategory(cat.id)}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                activeCategory === cat.id
                  ? 'border-transparent bg-ink text-surface dark:bg-white dark:text-zinc-950'
                  : 'border-line bg-surface text-ink-secondary hover:border-line-strong hover:text-ink'
              }`}
            >
              {cat.shortLabel}
            </button>
          ))}
        </div>

        {/* Grouped 3-Column Tool Grid */}
        <div className="mt-6 space-y-9">
          {categoriesToRender.length === 0 ? (
            <div className="panel py-12 text-center text-sm text-ink-muted">
              No tools matched &ldquo;{searchQuery}&rdquo;. Try searching another keyword.
            </div>
          ) : (
            categoriesToRender.map((cat) => {
              const catTools = filteredTools.filter((t) => t.category === cat.id);
              if (catTools.length === 0) return null;
              return (
                <section key={cat.id} className="border-t border-line pt-5 first:border-t-0 first:pt-0">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-ink-secondary">{cat.label}</h3>
                    <span className="text-[11px] text-ink-muted tabular-nums">
                      {catTools.length} {catTools.length === 1 ? 'tool' : 'tools'}
                    </span>
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {catTools.map((tool) => {
                      const isStarred = starredIds.includes(tool.id);
                      return (
                        <div
                          key={tool.id}
                          onClick={() => onOpenTool(tool)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onOpenTool(tool);
                            }
                          }}
                          className="group flex cursor-pointer items-start gap-3 rounded-xl border border-transparent bg-transparent p-3.5 transition-all hover:border-line hover:bg-surface hover:shadow-sm"
                        >
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-ink-secondary transition group-hover:border-accent/40 group-hover:text-accent">
                            <ToolIcon name={tool.iconName} className="h-4 w-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-[13.5px] font-semibold text-ink leading-snug">
                                {tool.title}
                              </span>
                              <div className="flex shrink-0 items-center gap-1 opacity-0 transition group-hover:opacity-100">
                                {tool.shortcuts?.map((k) => (
                                  <kbd
                                    key={k}
                                    className="rounded border border-line bg-canvas px-1 py-0.5 text-[9px] font-semibold text-ink-muted"
                                  >
                                    {k}
                                  </kbd>
                                ))}
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleStar(tool.id);
                                  }}
                                  className={`rounded p-0.5 hover:bg-subtle ${
                                    isStarred ? 'text-amber-400 opacity-100' : 'text-ink-muted hover:text-amber-400'
                                  }`}
                                  title={isStarred ? 'Remove star' : 'Star tool'}
                                >
                                  <Star className={`h-3.5 w-3.5 ${isStarred ? 'fill-current' : ''}`} />
                                </button>
                              </div>
                            </div>
                            <p className="mt-0.5 text-xs leading-relaxed text-ink-muted line-clamp-2">
                              {tool.description}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })
          )}
        </div>
      </div>

      {/* === MINIMAL FOOTER === */}
      <footer className="mt-16 border-t border-line pt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between text-xs text-ink-muted">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-accent" />
          <span>
            <strong className="text-ink font-medium">OpenFolio</strong> · {ALL_TOOLS.length} local tools · Zero uploads · MIT License
          </span>
        </div>
        <span className="text-[11px]">Built for calm, private document work</span>
      </footer>
    </div>
  );
};
