import React, { useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  Download,
  FileDown,
  Eye,
  Code2,
  Search,
  Sparkles,
  Minimize2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Replace,
} from 'lucide-react';
import type { OpenDocument } from '../../types';
import { exportHtmlToPdf } from '../../lib/officeEngine';
import { countWords, downloadBytes, downloadText, stripExtension } from '../../lib/format';

interface TextCodeEditorProps {
  doc: OpenDocument;
  onChange: (patch: Partial<OpenDocument>) => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, desc?: string) => void;
}

export const TextCodeEditor: React.FC<TextCodeEditorProps> = ({ doc, onChange, onToast }) => {
  const text = doc.text ?? '';
  const isHtml = doc.kind === 'html' || ['html', 'htm'].includes(doc.ext);
  const isJson = doc.ext === 'json';
  const [previewHtml, setPreviewHtml] = useState(isHtml);
  const [showFind, setShowFind] = useState(false);
  const [findTerm, setFindTerm] = useState('');
  const [replaceTerm, setReplaceTerm] = useState('');
  const [exporting, setExporting] = useState(false);
  const [wrap, setWrap] = useState(true);

  const lineCount = useMemo(() => text.split('\n').length, [text]);
  const jsonStatus = useMemo(() => {
    if (!isJson) return null;
    try {
      JSON.parse(text);
      return { valid: true, message: 'Valid JSON' };
    } catch (e) {
      return { valid: false, message: (e as Error).message };
    }
  }, [isJson, text]);

  const sanitizedHtml = useMemo(
    () => (isHtml ? DOMPurify.sanitize(text, { WHOLE_DOCUMENT: false }) : ''),
    [isHtml, text],
  );

  const handleFormatJson = () => {
    try {
      const pretty = JSON.stringify(JSON.parse(text), null, 2);
      onChange({ text: pretty, dirty: true, updatedAt: Date.now() });
      onToast('success', 'JSON formatted');
    } catch (e) {
      onToast('error', 'Invalid JSON', (e as Error).message);
    }
  };

  const handleMinifyJson = () => {
    try {
      const min = JSON.stringify(JSON.parse(text));
      onChange({ text: min, dirty: true, updatedAt: Date.now() });
      onToast('success', 'JSON minified');
    } catch (e) {
      onToast('error', 'Invalid JSON', (e as Error).message);
    }
  };

  const handleReplaceAll = () => {
    if (!findTerm) return;
    const parts = text.split(findTerm);
    const count = parts.length - 1;
    if (count === 0) {
      onToast('info', 'No matches found');
      return;
    }
    onChange({ text: parts.join(replaceTerm), dirty: true, updatedAt: Date.now() });
    onToast('success', `Replaced ${count} occurrence${count > 1 ? 's' : ''}`);
  };

  const handleExportPdf = async () => {
    setExporting(true);
    try {
      const body = isHtml
        ? sanitizedHtml
        : `<pre style="white-space:pre-wrap;font-family:'JetBrains Mono',monospace;font-size:12px;line-height:1.5;background:#f8fafc;color:#0f172a;border:1px solid #e2e8f0;padding:20px;border-radius:6px;">${text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')}</pre>`;
      const bytes = await exportHtmlToPdf(body, stripExtension(doc.name));
      downloadBytes(bytes, `${stripExtension(doc.name)}.pdf`, 'application/pdf');
      onToast('success', 'Exported PDF');
    } catch (e) {
      onToast('error', 'Export failed', (e as Error).message);
    } finally {
      setExporting(false);
    }
  };

  const matchCount = useMemo(() => {
    if (!findTerm) return 0;
    return text.split(findTerm).length - 1;
  }, [text, findTerm]);

  return (
    <div className="flex h-full flex-col">
      {/* Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => setShowFind((s) => !s)}
            className={`toolbar-btn px-2 gap-1 text-xs ${showFind ? 'toolbar-btn-active' : ''}`}
          >
            <Search className="h-3.5 w-3.5" /> Find &amp; Replace
          </button>
          <button
            onClick={() => setWrap((w) => !w)}
            className={`toolbar-btn px-2 text-xs ${wrap ? 'toolbar-btn-active' : ''}`}
          >
            Wrap
          </button>
          {isJson && (
            <>
              <button onClick={handleFormatJson} className="toolbar-btn px-2 gap-1 text-xs">
                <Sparkles className="h-3.5 w-3.5" /> Prettify
              </button>
              <button onClick={handleMinifyJson} className="toolbar-btn px-2 gap-1 text-xs">
                <Minimize2 className="h-3.5 w-3.5" /> Minify
              </button>
              {jsonStatus && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    jsonStatus.valid
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                      : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                  }`}
                  title={jsonStatus.message}
                >
                  {jsonStatus.valid ? <CheckCircle2 className="h-3 w-3" /> : <AlertCircle className="h-3 w-3" />}
                  {jsonStatus.valid ? 'Valid JSON' : 'Syntax error'}
                </span>
              )}
            </>
          )}
          {isHtml && (
            <div className="flex rounded-lg border border-line bg-canvas p-0.5">
              <button
                onClick={() => setPreviewHtml(false)}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium ${
                  !previewHtml ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'
                }`}
              >
                <Code2 className="h-3.5 w-3.5" /> Source
              </button>
              <button
                onClick={() => setPreviewHtml(true)}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium ${
                  previewHtml ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'
                }`}
              >
                <Eye className="h-3.5 w-3.5" /> Split Preview
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              downloadText(text, doc.name, doc.mimeType || 'text/plain;charset=utf-8');
              onChange({ dirty: false });
              onToast('success', 'File saved', doc.name);
            }}
            className="btn-secondary py-1.5 px-2.5 text-xs"
          >
            <Download className="h-3.5 w-3.5" /> Download
          </button>
          <button
            onClick={() => void handleExportPdf()}
            disabled={exporting}
            className="btn-primary py-1.5 px-2.5 text-xs"
          >
            {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
            PDF
          </button>
        </div>
      </div>

      {/* Find & Replace Bar */}
      {showFind && (
        <div className="no-print flex flex-wrap items-center gap-2 border-b border-line bg-canvas px-3 py-2 text-xs">
          <input
            value={findTerm}
            onChange={(e) => setFindTerm(e.target.value)}
            placeholder="Find…"
            className="input-field py-1 px-2.5 text-xs w-44"
          />
          <input
            value={replaceTerm}
            onChange={(e) => setReplaceTerm(e.target.value)}
            placeholder="Replace with…"
            className="input-field py-1 px-2.5 text-xs w-44"
          />
          <button onClick={handleReplaceAll} className="btn-secondary py-1 px-2.5 text-xs">
            <Replace className="h-3 w-3" /> Replace all
          </button>
          {findTerm && <span className="text-ink-muted">{matchCount} match{matchCount === 1 ? '' : 'es'}</span>}
        </div>
      )}

      {/* Editor */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        <div className={`${isHtml && previewHtml ? 'w-1/2 border-r border-line' : 'w-full'} flex min-h-0 overflow-auto bg-surface`}>
          {/* Gutter */}
          <div
            aria-hidden
            className="select-none border-r border-line bg-canvas/60 px-2.5 py-4 text-right font-mono text-[12px] leading-[1.6] text-ink-muted"
          >
            {Array.from({ length: Math.min(lineCount, 5000) }, (_, i) => (
              <div key={i}>{i + 1}</div>
            ))}
          </div>
          <textarea
            value={text}
            onChange={(e) => onChange({ text: e.target.value, dirty: true, updatedAt: Date.now() })}
            spellCheck={!isJson}
            className={`flex-1 resize-none bg-transparent p-4 font-mono text-[13px] leading-[1.6] text-ink focus:outline-none ${
              wrap ? 'whitespace-pre-wrap' : 'whitespace-pre overflow-x-auto'
            }`}
          />
        </div>

        {isHtml && previewHtml && (
          <div className="w-1/2 overflow-auto bg-canvas p-5">
            <iframe
              title="HTML Preview"
              sandbox=""
              srcDoc={sanitizedHtml}
              className="h-full min-h-[400px] w-full rounded-xl border border-line bg-white shadow-sm"
            />
          </div>
        )}
      </div>

      {/* Status bar */}
      <div className="no-print flex items-center justify-between border-t border-line bg-surface px-4 py-1 text-[11px] text-ink-muted">
        <span>{lineCount} lines · {countWords(text)} words · {text.length} bytes</span>
        <span className="uppercase">{doc.ext || 'txt'}</span>
      </div>
    </div>
  );
};
