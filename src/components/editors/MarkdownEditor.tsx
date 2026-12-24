import React, { useMemo, useRef, useState } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import {
  Bold,
  Italic,
  Heading1,
  Heading2,
  List,
  ListOrdered,
  Quote,
  Code,
  Link as LinkIcon,
  Table as TableIcon,
  Download,
  FileDown,
  FileText,
  Columns2,
  Eye,
  Edit3,
  Loader2,
} from 'lucide-react';
import type { OpenDocument } from '../../types';
import { exportHtmlToDocx, exportHtmlToPdf, exportStandaloneHtml } from '../../lib/officeEngine';
import { countWords, downloadBytes, downloadText, stripExtension } from '../../lib/format';

interface MarkdownEditorProps {
  doc: OpenDocument;
  onChange: (patch: Partial<OpenDocument>) => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, desc?: string) => void;
  darkMode: boolean;
}

marked.setOptions({ gfm: true, breaks: true });

export const MarkdownEditor: React.FC<MarkdownEditorProps> = ({
  doc,
  onChange,
  onToast,
  darkMode,
}) => {
  const [viewMode, setViewMode] = useState<'edit' | 'split' | 'preview'>('split');
  const [exporting, setExporting] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const text = doc.text ?? '';
  const renderedHtml = useMemo(() => {
    const raw = marked.parse(text) as string;
    return DOMPurify.sanitize(raw);
  }, [text]);

  const insertWrap = (before: string, after = '', placeholder = 'text') => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = text.slice(start, end) || placeholder;
    const next = text.slice(0, start) + before + selected + after + text.slice(end);
    onChange({ text: next, dirty: true, updatedAt: Date.now() });
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + before.length, start + before.length + selected.length);
    }, 10);
  };

  const baseName = stripExtension(doc.name);

  const handleExportPdf = async () => {
    setExporting('pdf');
    try {
      const pdfBytes = await exportHtmlToPdf(renderedHtml, baseName);
      downloadBytes(pdfBytes, `${baseName}.pdf`, 'application/pdf');
      onToast('success', 'Exported PDF', `${baseName}.pdf`);
    } catch (e) {
      onToast('error', 'PDF export failed', (e as Error).message);
    } finally {
      setExporting(null);
    }
  };

  const handleExportDocx = async () => {
    setExporting('docx');
    try {
      const bytes = await exportHtmlToDocx(renderedHtml, baseName);
      downloadBytes(
        bytes,
        `${baseName}.docx`,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      );
      onToast('success', 'Exported DOCX', `${baseName}.docx`);
    } catch (e) {
      onToast('error', 'DOCX export failed', (e as Error).message);
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="flex h-full flex-col">
      {/* Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-3 py-2">
        <div className="flex flex-wrap items-center gap-0.5">
          <button onClick={() => insertWrap('**', '**', 'bold')} className="toolbar-btn" title="Bold"><Bold className="h-4 w-4" /></button>
          <button onClick={() => insertWrap('*', '*', 'italic')} className="toolbar-btn" title="Italic"><Italic className="h-4 w-4" /></button>
          <button onClick={() => insertWrap('\n# ', '', 'Heading')} className="toolbar-btn" title="Heading 1"><Heading1 className="h-4 w-4" /></button>
          <button onClick={() => insertWrap('\n## ', '', 'Heading')} className="toolbar-btn" title="Heading 2"><Heading2 className="h-4 w-4" /></button>
          <span className="mx-1 h-4 w-px bg-line" />
          <button onClick={() => insertWrap('\n- ', '', 'List item')} className="toolbar-btn" title="Bullet list"><List className="h-4 w-4" /></button>
          <button onClick={() => insertWrap('\n1. ', '', 'Item')} className="toolbar-btn" title="Numbered list"><ListOrdered className="h-4 w-4" /></button>
          <button onClick={() => insertWrap('\n> ', '', 'Quote')} className="toolbar-btn" title="Quote"><Quote className="h-4 w-4" /></button>
          <button onClick={() => insertWrap('`', '`', 'code')} className="toolbar-btn" title="Inline code"><Code className="h-4 w-4" /></button>
          <button onClick={() => insertWrap('[', '](https://example.com)', 'link text')} className="toolbar-btn" title="Link"><LinkIcon className="h-4 w-4" /></button>
          <button
            onClick={() => insertWrap('\n| Col A | Col B |\n| --- | --- |\n| Val 1 | Val 2 |\n', '', '')}
            className="toolbar-btn"
            title="Insert table"
          >
            <TableIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* View mode toggle */}
          <div className="flex rounded-lg border border-line bg-canvas p-0.5">
            {(
              [
                ['edit', Edit3, 'Edit'],
                ['split', Columns2, 'Split'],
                ['preview', Eye, 'Preview'],
              ] as const
            ).map(([m, Icon, label]) => (
              <button
                key={m}
                onClick={() => setViewMode(m)}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition ${
                  viewMode === m ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </div>

          <button
            onClick={() => {
              downloadText(text, doc.name.endsWith('.md') ? doc.name : `${baseName}.md`, 'text/markdown;charset=utf-8');
              onChange({ dirty: false });
              onToast('success', 'Saved Markdown', doc.name);
            }}
            className="btn-secondary py-1.5 px-2.5 text-xs"
          >
            <Download className="h-3.5 w-3.5" /> .md
          </button>
          <button
            onClick={() => {
              downloadText(exportStandaloneHtml(renderedHtml, baseName), `${baseName}.html`, 'text/html;charset=utf-8');
              onToast('success', 'Exported HTML');
            }}
            className="btn-secondary py-1.5 px-2.5 text-xs"
          >
            <FileText className="h-3.5 w-3.5" /> .html
          </button>
          <button
            onClick={() => void handleExportDocx()}
            disabled={!!exporting}
            className="btn-secondary py-1.5 px-2.5 text-xs"
          >
            {exporting === 'docx' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
            .docx
          </button>
          <button
            onClick={() => void handleExportPdf()}
            disabled={!!exporting}
            className="btn-primary py-1.5 px-2.5 text-xs"
          >
            {exporting === 'pdf' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
            PDF
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {(viewMode === 'edit' || viewMode === 'split') && (
          <textarea
            ref={textareaRef}
            value={text}
            onChange={(e) => onChange({ text: e.target.value, dirty: true, updatedAt: Date.now() })}
            spellCheck
            placeholder="Start typing Markdown…"
            className={`${
              viewMode === 'split' ? 'w-1/2 border-r border-line' : 'w-full'
            } h-full resize-none bg-surface p-5 font-mono text-[13.5px] leading-relaxed text-ink focus:outline-none`}
          />
        )}
        {(viewMode === 'preview' || viewMode === 'split') && (
          <div className={`${viewMode === 'split' ? 'w-1/2' : 'w-full'} h-full overflow-y-auto bg-canvas p-6 sm:p-10`}>
            <div
              className={`doc-prose mx-auto max-w-3xl rounded-xl border border-line bg-surface p-8 shadow-paper ${
                darkMode ? 'doc-prose-dark' : ''
              }`}
              dangerouslySetInnerHTML={{ __html: renderedHtml }}
            />
          </div>
        )}
      </div>

      {/* Status bar */}
      <div className="no-print flex items-center justify-between border-t border-line bg-surface px-4 py-1 text-[11px] text-ink-muted">
        <span>{countWords(text)} words · {text.length} chars · {text.split('\n').length} lines</span>
        <span>GFM Markdown · Live sanitized preview</span>
      </div>
    </div>
  );
};
