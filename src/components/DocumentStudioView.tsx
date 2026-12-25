import React from 'react';
import {
  X,
  Plus,
  FolderOpen,
  FileText,
  Table2,
  FileCode2,
  Info,
  Sparkles,
} from 'lucide-react';
import type { OpenDocument } from '../types';
import { UNIVERSAL_ACCEPT, getDocKindBadgeColor, getDocKindLabel } from '../lib/fileDetect';
import { DropZone } from './ui/DropZone';
import { PdfEditor } from './editors/PdfEditor';
import { RichTextEditor } from './editors/RichTextEditor';
import { SpreadsheetEditor } from './editors/SpreadsheetEditor';
import { MarkdownEditor } from './editors/MarkdownEditor';
import { TextCodeEditor } from './editors/TextCodeEditor';
import { PresentationEditor } from './editors/PresentationEditor';
import { ImageEditor } from './editors/ImageEditor';

interface DocumentStudioViewProps {
  docs: OpenDocument[];
  activeDocId: string | null;
  onSelectDoc: (id: string) => void;
  onCloseDoc: (id: string) => void;
  onUpdateDoc: (id: string, patch: Partial<OpenDocument>) => void;
  onOpenFiles: (files: File[]) => void;
  onTriggerFilePicker: () => void;
  onNewDoc: (kind: 'docx' | 'spreadsheet' | 'markdown' | 'text') => void;
  onTrySample: (kind: 'pdf' | 'docx' | 'xlsx') => void;
  onOpenPdfInEditor: (bytes: Uint8Array, name: string) => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, desc?: string) => void;
  darkMode: boolean;
}

export const DocumentStudioView: React.FC<DocumentStudioViewProps> = ({
  docs,
  activeDocId,
  onSelectDoc,
  onCloseDoc,
  onUpdateDoc,
  onOpenFiles,
  onTriggerFilePicker,
  onNewDoc,
  onTrySample,
  onOpenPdfInEditor,
  onToast,
  darkMode,
}) => {
  const activeDoc = docs.find((d) => d.id === activeDocId) ?? docs[0] ?? null;

  if (!activeDoc) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-8 pb-24 md:pb-12">
        <div className="text-center">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Document Viewer &amp; Editor</h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Open any PDF, Word (.docx / .odt), Excel (.xlsx / .csv / .ods), PowerPoint (.pptx), Markdown, HTML, JSON, code, or image to view and edit right here.
          </p>
        </div>

        <div className="mt-6">
          <DropZone
            onFiles={onOpenFiles}
            multiple
            accept={UNIVERSAL_ACCEPT}
            title="Drop any document to open & edit"
            subtitle="Supports multi-tab editing — open several files side-by-side"
          />
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <button onClick={() => onNewDoc('docx')} className="panel flex items-center gap-3 p-4 text-left hover:border-accent/50 transition">
            <FileText className="h-5 w-5 text-blue-500" />
            <div>
              <div className="text-sm font-semibold text-ink">New Document</div>
              <div className="text-xs text-ink-muted">Word (.docx) rich editor</div>
            </div>
          </button>
          <button onClick={() => onNewDoc('spreadsheet')} className="panel flex items-center gap-3 p-4 text-left hover:border-accent/50 transition">
            <Table2 className="h-5 w-5 text-emerald-500" />
            <div>
              <div className="text-sm font-semibold text-ink">New Spreadsheet</div>
              <div className="text-xs text-ink-muted">Excel (.xlsx) with formulas</div>
            </div>
          </button>
          <button onClick={() => onNewDoc('markdown')} className="panel flex items-center gap-3 p-4 text-left hover:border-accent/50 transition">
            <FileCode2 className="h-5 w-5 text-teal-500" />
            <div>
              <div className="text-sm font-semibold text-ink">New Markdown</div>
              <div className="text-xs text-ink-muted">Live split preview</div>
            </div>
          </button>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-xs text-ink-muted">
          <Sparkles className="h-3.5 w-3.5 text-accent" />
          <span>Try a sample file:</span>
          <button onClick={() => onTrySample('pdf')} className="font-medium text-accent hover:underline">Sample PDF</button>
          <span>·</span>
          <button onClick={() => onTrySample('docx')} className="font-medium text-accent hover:underline">Sample DOCX</button>
          <span>·</span>
          <button onClick={() => onTrySample('xlsx')} className="font-medium text-accent hover:underline">Sample XLSX</button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col pb-14 md:pb-0">
      {/* Multi-Tab Bar */}
      <div className="no-print flex items-center border-b border-line bg-canvas px-2 pt-1.5">
        <div className="flex flex-1 min-w-0 items-center gap-1 overflow-x-auto">
          {docs.map((d) => {
            const isAct = d.id === activeDoc.id;
            return (
              <div
                key={d.id}
                className={`group flex shrink-0 items-center gap-1.5 rounded-t-lg border border-b-0 px-2.5 py-1.5 text-xs transition ${
                  isAct
                    ? 'border-line bg-surface font-medium text-ink shadow-sm'
                    : 'border-transparent text-ink-secondary hover:bg-subtle hover:text-ink'
                }`}
              >
                <button
                  onClick={() => onSelectDoc(d.id)}
                  className="flex items-center gap-1.5 max-w-[170px]"
                >
                  <span
                    className={`rounded border px-1 py-0.5 text-[9px] font-bold uppercase leading-none ${getDocKindBadgeColor(
                      d.kind,
                    )}`}
                  >
                    {getDocKindLabel(d.kind, d.ext)}
                  </span>
                  <span className="truncate">{d.name}</span>
                  {d.dirty && (
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" title="Unsaved changes" />
                  )}
                </button>
                <button
                  onClick={() => onCloseDoc(d.id)}
                  className="rounded p-0.5 text-ink-muted hover:bg-subtle hover:text-ink"
                  aria-label={`Close ${d.name}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>

        {/* Pinned tab actions so they never scroll offscreen */}
        <div className="mb-1 ml-2 flex shrink-0 items-center gap-0.5 border-l border-line pl-2">
          <button
            onClick={onTriggerFilePicker}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-ink-muted hover:bg-subtle hover:text-ink"
            title="Open another file (Ctrl+O)"
          >
            <FolderOpen className="h-3.5 w-3.5" /> Open
          </button>
          <button
            onClick={() => onNewDoc('docx')}
            className="inline-flex items-center gap-0.5 rounded-md px-2 py-1 text-xs font-medium text-ink-muted hover:bg-subtle hover:text-ink"
            title="New blank document"
          >
            <Plus className="h-3.5 w-3.5" /> New
          </button>
        </div>
      </div>

      {/* Format Fidelity Notice */}
      {activeDoc.notice && (
        <div className="no-print flex items-center justify-between gap-2 border-b border-line bg-accent-soft/60 px-4 py-1.5 text-xs text-ink-secondary">
          <span className="flex items-center gap-2">
            <Info className="h-3.5 w-3.5 shrink-0 text-accent" />
            {activeDoc.notice}
          </span>
          <button
            onClick={() => onUpdateDoc(activeDoc.id, { notice: undefined })}
            className="rounded p-0.5 text-ink-muted hover:text-ink"
            aria-label="Dismiss notice"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Active Editor Surface */}
      <div className="flex-1 min-h-0 overflow-hidden">
        {activeDoc.kind === 'pdf' && (
          <PdfEditor
            key={activeDoc.id}
            doc={activeDoc}
            onChange={(patch) => onUpdateDoc(activeDoc.id, patch)}
            onToast={onToast}
          />
        )}
        {(activeDoc.kind === 'docx' || activeDoc.kind === 'odt') && (
          <RichTextEditor
            key={activeDoc.id}
            doc={activeDoc}
            onChange={(patch) => onUpdateDoc(activeDoc.id, patch)}
            onToast={onToast}
          />
        )}
        {activeDoc.kind === 'spreadsheet' && (
          <SpreadsheetEditor
            key={activeDoc.id}
            doc={activeDoc}
            onChange={(patch) => onUpdateDoc(activeDoc.id, patch)}
            onToast={onToast}
          />
        )}
        {activeDoc.kind === 'pptx' && (
          <PresentationEditor
            key={activeDoc.id}
            doc={activeDoc}
            onChange={(patch) => onUpdateDoc(activeDoc.id, patch)}
            onToast={onToast}
          />
        )}
        {activeDoc.kind === 'markdown' && (
          <MarkdownEditor
            key={activeDoc.id}
            doc={activeDoc}
            onChange={(patch) => onUpdateDoc(activeDoc.id, patch)}
            onToast={onToast}
            darkMode={darkMode}
          />
        )}
        {(activeDoc.kind === 'html' || activeDoc.kind === 'text') && (
          <TextCodeEditor
            key={activeDoc.id}
            doc={activeDoc}
            onChange={(patch) => onUpdateDoc(activeDoc.id, patch)}
            onToast={onToast}
          />
        )}
        {activeDoc.kind === 'image' && (
          <ImageEditor
            key={activeDoc.id}
            doc={activeDoc}
            onChange={(patch) => onUpdateDoc(activeDoc.id, patch)}
            onOpenPdfInEditor={onOpenPdfInEditor}
            onToast={onToast}
          />
        )}
      </div>
    </div>
  );
};
