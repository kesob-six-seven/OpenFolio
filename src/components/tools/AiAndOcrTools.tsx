import React, { useMemo, useRef, useState } from 'react';
import { PDFDocument } from 'pdf-lib';
import { createWorker } from 'tesseract.js';
import {
  ArrowLeft,
  Send,
  Sparkles,
  Loader2,
  Download,
  Copy,
  Columns2,
  FileText,
  Key,
} from 'lucide-react';
import type { ToolDefinition } from '../../data/toolsCatalog';
import { loadPdfDocument, renderPdfPageToCanvas } from '../../lib/pdfEngine';
import {
  answerQuestionLocal,
  extractFullPdfText,
  summarizeTextExtractive,
} from '../../lib/pdfAdvanced';
import { addTextPages, canvasBytes, drawInvisibleText } from '../../lib/pdfText';
import { diffLines } from '../../lib/cryptoAndDiff';
import { downloadBytes, downloadText, fileToUint8Array, stripExtension } from '../../lib/format';
import { DropZone } from '../ui/DropZone';
import { ToolIcon } from './ToolIcon';

interface AiAndOcrToolsProps {
  tool: ToolDefinition;
  onBack: () => void;
  onOpenPdfInEditor: (bytes: Uint8Array, name: string) => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, desc?: string) => void;
}

export const AiAndOcrTools: React.FC<AiAndOcrToolsProps> = ({
  tool,
  onBack,
  onOpenPdfInEditor,
  onToast,
}) => {
  const [pdfName, setPdfName] = useState('');
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pages, setPages] = useState<{ pageNumber: number; text: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState('');

  // Chat state
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; text: string; citations?: { page: number; snippet: string }[] }[]>([]);
  const [input, setInput] = useState('');
  const [showApiConfig, setShowApiConfig] = useState(false);
  const [apiEndpoint, setApiEndpoint] = useState('https://api.openai.com/v1/chat/completions');
  const [apiKey, setApiKey] = useState('');
  const [apiModel, setApiModel] = useState('gpt-4o-mini');

  // Summarizer state
  const [sentenceCount, setSentenceCount] = useState(5);
  const [summary, setSummary] = useState<ReturnType<typeof summarizeTextExtractive> | null>(null);

  // OCR state
  const [ocrText, setOcrText] = useState('');
  const [ocrImageFiles, setOcrImageFiles] = useState<File[]>([]);
  const [ocrPdfResult, setOcrPdfResult] = useState<{ bytes: Uint8Array; name: string } | null>(null);
  const [ocrLang, setOcrLang] = useState('eng');

  // Compare state
  const [compareA, setCompareA] = useState<{ name: string; bytes: Uint8Array; text: string; pages: number } | null>(null);
  const [compareB, setCompareB] = useState<{ name: string; bytes: Uint8Array; text: string; pages: number } | null>(null);
  const [comparePage, setComparePage] = useState(1);
  const [compareMode, setCompareMode] = useState<'side' | 'diff' | 'text'>('side');
  const [visualUrls, setVisualUrls] = useState<{ a: string; b: string; diff: string } | null>(null);
  const diffCanvasRef = useRef<HTMLCanvasElement>(null);

  const loadSinglePdf = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setBusy(true);
    setSummary(null);
    setMessages([]);
    setOcrText('');
    setOcrPdfResult(null);
    try {
      if (tool.id === 'handwriting-to-pdf' && f.type.startsWith('image/')) {
        setOcrImageFiles(files);
        setPdfName(f.name);
        setPdfBytes(null);
        setBusy(false);
        return;
      }
      const bytes = await fileToUint8Array(f);
      setPdfName(f.name);
      setPdfBytes(bytes);
      setOcrImageFiles([]);
      const extracted = await extractFullPdfText(bytes);
      setPages(extracted.pages);
      if (tool.id === 'ai-summarizer') {
        const full = extracted.pages.map((p) => p.text).join('\n');
        setSummary(summarizeTextExtractive(full, sentenceCount));
      }
      if (tool.id === 'chat-pdf') {
        setMessages([
          {
            role: 'assistant',
            text: `Loaded "${f.name}" (${extracted.pages.length} page${extracted.pages.length > 1 ? 's' : ''}). Ask me anything about this document — answers cite exact pages locally with zero upload!`,
          },
        ]);
      }
      onToast('success', `Loaded ${f.name}`);
    } catch (e) {
      onToast('error', 'Failed to load file', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleChatSend = async () => {
    const q = input.trim();
    if (!q || pages.length === 0) return;
    setInput('');
    setMessages((m) => [...m, { role: 'user', text: q }]);

    if (apiKey.trim()) {
      setBusy(true);
      try {
        const context = pages.map((p) => `[Page ${p.pageNumber}]\n${p.text}`).join('\n\n').slice(0, 14000);
        const resp = await fetch(apiEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey.trim()}` },
          body: JSON.stringify({
            model: apiModel,
            messages: [
              { role: 'system', content: 'Answer concisely using only the provided PDF text. Cite page numbers.' },
              { role: 'user', content: `Document:\n${context}\n\nQuestion: ${q}` },
            ],
          }),
        });
        const data = (await resp.json()) as { choices?: { message?: { content?: string } }[]; error?: { message?: string } };
        if (data.error) throw new Error(data.error.message);
        const reply = data.choices?.[0]?.message?.content || 'No reply returned.';
        setMessages((m) => [...m, { role: 'assistant', text: reply }]);
      } catch (e) {
        const fallback = answerQuestionLocal(pages, q);
        setMessages((m) => [
          ...m,
          { role: 'assistant', text: `(API failed: ${(e as Error).message}. Showing local answer:)\n\n${fallback.answer}`, citations: fallback.citations },
        ]);
      } finally {
        setBusy(false);
      }
      return;
    }

    const res = answerQuestionLocal(pages, q);
    setMessages((m) => [...m, { role: 'assistant', text: res.answer, citations: res.citations }]);
  };

  const runOcr = async () => {
    if (!pdfBytes && ocrImageFiles.length === 0) {
      onToast('warning', 'Upload a scanned PDF or image first');
      return;
    }
    setBusy(true);
    setProgressText('Initializing local Tesseract OCR engine…');
    let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
    try {
      worker = await createWorker(ocrLang, 1, {
        logger: (m) => {
          if (m.status) setProgressText(`${m.status} ${m.progress ? `${Math.round(m.progress * 100)}%` : ''}`);
        },
      });

      const outDoc = await PDFDocument.create();
      const chunks: string[] = [];

      if (pdfBytes) {
        const pdf = await loadPdfDocument(pdfBytes);
        for (let i = 1; i <= pdf.numPages; i++) {
          setProgressText(`OCR scanning page ${i} of ${pdf.numPages}…`);
          const { canvas, baseWidth, baseHeight } = await renderPdfPageToCanvas(pdf, i, { scale: 2, background: '#ffffff' });
          const { data } = await worker.recognize(canvas, {}, { text: true, blocks: true });
          const text = data.text.trim();
          chunks.push(`--- Page ${i} ---\n${text}`);

          const emb = await outDoc.embedPng(await canvasBytes(canvas, 'image/png'));
          const page = outDoc.addPage([baseWidth, baseHeight]);
          page.drawImage(emb, { x: 0, y: 0, width: baseWidth, height: baseHeight });

          // Invisible text exactly over each recognised word, so it can be searched and selected
          const scale = canvas.width / baseWidth;
          const lines = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines));
          for (const line of lines) {
            const size = (line.bbox.y1 - line.bbox.y0) / scale;
            for (const [i, word] of line.words.entries()) {
              // The space reaches to the next word, so copied text keeps its word breaks
              const next = line.words[i + 1];
              const end = next ? Math.max(word.bbox.x1, next.bbox.x0) : word.bbox.x1;
              drawInvisibleText(page, next ? `${word.text} ` : word.text, {
                x: word.bbox.x0 / scale,
                y: baseHeight - line.bbox.y1 / scale + size * 0.2,
                width: (end - word.bbox.x0) / scale,
                size,
              });
            }
          }
        }
        await pdf.destroy();
      } else {
        for (let i = 0; i < ocrImageFiles.length; i++) {
          const f = ocrImageFiles[i];
          setProgressText(`OCR scanning image ${i + 1} of ${ocrImageFiles.length}…`);
          const { data } = await worker.recognize(f);
          const text = data.text.trim();
          chunks.push(`--- Page ${i + 1}: ${f.name} ---\n${text}`);

          await addTextPages(outDoc, text || '(No text recognised)');
        }
      }

      const foundText = chunks.some((c) => c.split('\n').slice(1).join('').trim());
      const outBytes = await outDoc.save({ useObjectStreams: true });
      const outName = `${stripExtension(pdfName || 'scanned')}_ocr.pdf`;
      setOcrText(chunks.join('\n\n'));
      setOcrPdfResult({ bytes: outBytes, name: outName });
      if (foundText) onToast('success', 'OCR complete!', 'Searchable PDF is ready to download.');
      else onToast('warning', 'No text was recognised', 'Check the language, or try a sharper scan.');
    } catch (e) {
      const reason = typeof e === 'string' ? e : ((e as Error)?.message ?? '');
      const offline = !reason || /network|fetch|importScripts/i.test(reason);
      onToast('error', 'OCR failed', offline ? 'The OCR engine could not be downloaded. Check your internet connection and try again.' : reason);
    } finally {
      if (worker) await worker.terminate();
      setBusy(false);
      setProgressText('');
    }
  };

  // Compare PDFs
  const loadCompareSide = async (side: 'a' | 'b', files: File[]) => {
    const f = files[0];
    if (!f) return;
    try {
      const bytes = await fileToUint8Array(f);
      const ex = await extractFullPdfText(bytes);
      const info = { name: f.name, bytes, text: ex.fullText, pages: ex.pages.length };
      if (side === 'a') setCompareA(info);
      else setCompareB(info);
      setComparePage(1);
      setVisualUrls(null);
      onToast('success', `Loaded PDF ${side.toUpperCase()}: ${f.name}`);
    } catch (e) {
      onToast('error', 'Failed to read PDF', (e as Error).message);
    }
  };

  const renderCompareVisuals = async (pg = comparePage) => {
    if (!compareA || !compareB) return;
    setBusy(true);
    try {
      const [pA, pB] = await Promise.all([loadPdfDocument(compareA.bytes), loadPdfDocument(compareB.bytes)]);
      const idxA = Math.min(pg, pA.numPages);
      const idxB = Math.min(pg, pB.numPages);
      const [rA, rB] = await Promise.all([
        renderPdfPageToCanvas(pA, idxA, { scale: 1.15, background: '#ffffff' }),
        renderPdfPageToCanvas(pB, idxB, { scale: 1.15, background: '#ffffff' }),
      ]);
      const w = Math.max(rA.width, rB.width);
      const h = Math.max(rA.height, rB.height);
      const diffC = document.createElement('canvas');
      diffC.width = w;
      diffC.height = h;
      const dCtx = diffC.getContext('2d')!;
      dCtx.fillStyle = '#ffffff';
      dCtx.fillRect(0, 0, w, h);

      const cA = document.createElement('canvas'); cA.width = w; cA.height = h; cA.getContext('2d')!.fillStyle = '#fff'; cA.getContext('2d')!.fillRect(0, 0, w, h); cA.getContext('2d')!.drawImage(rA.canvas, 0, 0);
      const cB = document.createElement('canvas'); cB.width = w; cB.height = h; cB.getContext('2d')!.fillStyle = '#fff'; cB.getContext('2d')!.fillRect(0, 0, w, h); cB.getContext('2d')!.drawImage(rB.canvas, 0, 0);

      const dA = cA.getContext('2d')!.getImageData(0, 0, w, h).data;
      const dB = cB.getContext('2d')!.getImageData(0, 0, w, h).data;
      const out = dCtx.createImageData(w, h);
      for (let i = 0; i < dA.length; i += 4) {
        const diff = Math.abs(dA[i] - dB[i]) + Math.abs(dA[i + 1] - dB[i + 1]) + Math.abs(dA[i + 2] - dB[i + 2]);
        if (diff > 35) {
          out.data[i] = 236; out.data[i + 1] = 72; out.data[i + 2] = 153; out.data[i + 3] = 255; // magenta highlight
        } else {
          out.data[i] = dB[i]; out.data[i + 1] = dB[i + 1]; out.data[i + 2] = dB[i + 2]; out.data[i + 3] = 255;
        }
      }
      dCtx.putImageData(out, 0, 0);
      await pA.destroy();
      await pB.destroy();
      setVisualUrls({ a: rA.canvas.toDataURL('image/jpeg', 0.85), b: rB.canvas.toDataURL('image/jpeg', 0.85), diff: diffC.toDataURL('image/jpeg', 0.85) });
      void diffCanvasRef;
    } catch (e) {
      onToast('error', 'Comparison failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const textDiff = useMemo(
    () => (compareA && compareB ? diffLines(compareA.text, compareB.text) : []),
    [compareA, compareB],
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 pb-24">
      <button onClick={onBack} className="btn-ghost mb-3 -ml-2 text-xs">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to Dashboard
      </button>

      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
          <ToolIcon name={tool.iconName} className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">{tool.title}</h1>
          <p className="mt-0.5 text-sm text-ink-secondary">{tool.description}</p>
        </div>
      </div>

      {/* === COMPARE PDFs === */}
      {tool.id === 'compare-pdfs' && (
        <div className="mt-6 space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <DropZone onFiles={(f) => void loadCompareSide('a', f)} accept=".pdf,application/pdf" compact title={compareA ? `PDF A: ${compareA.name}` : 'Drop Original PDF (A)'} subtitle={compareA ? `${compareA.pages} page(s)` : 'Baseline document'} />
            <DropZone onFiles={(f) => void loadCompareSide('b', f)} accept=".pdf,application/pdf" compact title={compareB ? `PDF B: ${compareB.name}` : 'Drop Updated PDF (B)'} subtitle={compareB ? `${compareB.pages} page(s)` : 'Revised document'} />
          </div>

          {compareA && compareB && (
            <div className="space-y-4">
              <div className="panel flex flex-wrap items-center justify-between gap-2 p-3">
                <div className="flex gap-1 rounded-lg border border-line bg-canvas p-0.5 text-xs">
                  {([['side', 'Side-by-Side'], ['diff', 'Pixel Diff'], ['text', 'Text Diff']] as const).map(([m, label]) => (
                    <button key={m} onClick={() => { setCompareMode(m); if (m !== 'text') void renderCompareVisuals(comparePage); }} className={`rounded-md px-3 py-1 font-medium ${compareMode === m ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'}`}>
                      {label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <button onClick={() => { const np = Math.max(1, comparePage - 1); setComparePage(np); void renderCompareVisuals(np); }} className="btn-secondary py-1 px-2 text-xs">Prev</button>
                  <span>Page {comparePage} / {Math.max(compareA.pages, compareB.pages)}</span>
                  <button onClick={() => { const np = Math.min(Math.max(compareA.pages, compareB.pages), comparePage + 1); setComparePage(np); void renderCompareVisuals(np); }} className="btn-secondary py-1 px-2 text-xs">Next</button>
                  <button onClick={() => void renderCompareVisuals(comparePage)} disabled={busy} className="btn-primary py-1.5 px-3 text-xs">
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Columns2 className="h-3.5 w-3.5" />} Compare Page
                  </button>
                </div>
              </div>

              {compareMode === 'text' ? (
                <div className="panel max-h-[540px] overflow-auto p-4 font-mono text-xs space-y-0.5">
                  {textDiff.map((ln, i) => (
                    <div key={i} className={`px-2 py-0.5 rounded ${ln.type === 'add' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : ln.type === 'remove' ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 line-through' : 'text-ink-secondary'}`}>
                      {ln.type === 'add' ? '+ ' : ln.type === 'remove' ? '- ' : '  '}{ln.text || ' '}
                    </div>
                  ))}
                </div>
              ) : visualUrls ? (
                compareMode === 'diff' ? (
                  <div className="panel p-4 text-center">
                    <div className="mb-2 text-xs text-ink-muted">Changed pixels are highlighted in <span className="font-semibold text-pink-500">magenta</span></div>
                    <img src={visualUrls.diff} alt="Visual diff" className="mx-auto max-h-[640px] rounded border border-line bg-white shadow" />
                  </div>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="panel p-3"><div className="mb-1.5 text-center text-xs font-medium text-ink-muted">A: {compareA.name}</div><img src={visualUrls.a} alt="A" className="mx-auto rounded border border-line bg-white" /></div>
                    <div className="panel p-3"><div className="mb-1.5 text-center text-xs font-medium text-ink-muted">B: {compareB.name}</div><img src={visualUrls.b} alt="B" className="mx-auto rounded border border-line bg-white" /></div>
                  </div>
                )
              ) : (
                <div className="panel py-12 text-center text-sm text-ink-muted">Click <strong>Compare Page</strong> to render visual side-by-side &amp; magenta pixel diff.</div>
              )}
            </div>
          )}
        </div>
      )}

      {/* === CHAT / SUMMARIZER / OCR === */}
      {tool.id !== 'compare-pdfs' && (
        <div className="mt-6 space-y-5">
          <DropZone
            onFiles={(f) => void loadSinglePdf(f)}
            multiple={tool.id === 'handwriting-to-pdf'}
            compact={!!pdfBytes || ocrImageFiles.length > 0}
            accept={tool.id === 'handwriting-to-pdf' ? '.pdf,image/*' : '.pdf,application/pdf'}
            title={pdfName ? `Loaded: ${pdfName}` : tool.id === 'handwriting-to-pdf' ? 'Drop handwritten page images or PDF' : 'Drop a PDF to analyze'}
            subtitle="100% private client-side processing"
          />

          {/* AI Summarizer */}
          {tool.id === 'ai-summarizer' && pdfBytes && summary && (
            <div className="panel p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <Sparkles className="h-4 w-4 text-accent" /> On-Device Extractive Summary
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-ink-muted">{summary.wordCount} words · ~{summary.readMins} min read</span>
                  <select
                    value={sentenceCount}
                    onChange={(e) => {
                      const n = parseInt(e.target.value, 10);
                      setSentenceCount(n);
                      setSummary(summarizeTextExtractive(pages.map((p) => p.text).join('\n'), n));
                    }}
                    className="input-field py-1 text-xs"
                  >
                    <option value={3}>Short (3 points)</option>
                    <option value={5}>Balanced (5 points)</option>
                    <option value={8}>Detailed (8 points)</option>
                  </select>
                </div>
              </div>
              <div className="rounded-xl border border-line bg-canvas p-4 text-sm leading-relaxed text-ink">
                {summary.summary}
              </div>
              <div>
                <div className="label-sm mb-2">Key Takeaways</div>
                <ul className="space-y-1.5 list-disc pl-5 text-sm text-ink-secondary">
                  {summary.bullets.map((b, i) => <li key={i}>{b}</li>)}
                </ul>
              </div>
              <div>
                <div className="label-sm mb-2">Top Keywords</div>
                <div className="flex flex-wrap gap-1.5">
                  {summary.keywords.map((k) => <span key={k} className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-medium text-accent">{k}</span>)}
                </div>
              </div>
              <button onClick={() => downloadText(`Summary of ${pdfName}\n\n${summary.bullets.map((b) => `- ${b}`).join('\n')}`, `${stripExtension(pdfName)}_summary.txt`)} className="btn-secondary text-xs">
                <Download className="h-3.5 w-3.5" /> Export Summary .txt
              </button>
            </div>
          )}

          {/* Chat with PDF */}
          {tool.id === 'chat-pdf' && pdfBytes && (
            <div className="panel flex flex-col h-[540px]">
              <div className="flex items-center justify-between border-b border-line px-4 py-2.5 text-xs">
                <span className="font-semibold text-ink">{apiKey ? `Connected: ${apiModel}` : 'Mode: Offline Local Citations (Zero Upload)'}</span>
                <button onClick={() => setShowApiConfig((v) => !v)} className="inline-flex items-center gap-1 text-accent hover:underline">
                  <Key className="h-3.5 w-3.5" /> {showApiConfig ? 'Hide API Key' : 'Optional BYO API Key'}
                </button>
              </div>
              {showApiConfig && (
                <div className="grid gap-2 border-b border-line bg-canvas p-3 text-xs sm:grid-cols-3">
                  <input value={apiEndpoint} onChange={(e) => setApiEndpoint(e.target.value)} placeholder="OpenAI-compatible endpoint" className="input-field py-1 text-xs" />
                  <input value={apiModel} onChange={(e) => setApiModel(e.target.value)} placeholder="Model (e.g. gpt-4o-mini)" className="input-field py-1 text-xs" />
                  <input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="API key (stored in memory only)" className="input-field py-1 text-xs" />
                </div>
              )}
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {messages.map((m, i) => (
                  <div key={i} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                    <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap ${m.role === 'user' ? 'bg-accent text-white' : 'bg-canvas border border-line text-ink'}`}>
                      {m.text}
                    </div>
                    {m.citations && m.citations.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {Array.from(new Set(m.citations.map((c) => c.page))).map((pg) => (
                          <span key={pg} className="rounded bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold text-accent">p.{pg}</span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <div className="flex gap-2 border-t border-line p-3">
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') void handleChatSend(); }}
                  placeholder="Ask a question about this PDF…"
                  className="input-field flex-1"
                />
                <button onClick={() => void handleChatSend()} disabled={busy} className="btn-primary">
                  <Send className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {/* OCR (Searchable PDF / Handwriting to PDF) */}
          {(tool.id === 'searchable-ocr' || tool.id === 'handwriting-to-pdf') && (pdfBytes || ocrImageFiles.length > 0) && (
            <div className="panel p-5 space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <select value={ocrLang} onChange={(e) => setOcrLang(e.target.value)} className="input-field py-1.5 text-xs">
                  <option value="eng">English (eng)</option>
                  <option value="hin">Hindi (hin)</option>
                  <option value="spa">Spanish (spa)</option>
                  <option value="fra">French (fra)</option>
                  <option value="deu">German (deu)</option>
                </select>
                <button onClick={() => void runOcr()} disabled={busy} className="btn-primary">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  {busy ? progressText || 'Running OCR…' : 'Run Local Tesseract OCR'}
                </button>
                {ocrPdfResult && (
                  <>
                    <button onClick={() => downloadBytes(ocrPdfResult.bytes, ocrPdfResult.name, 'application/pdf')} className="btn-secondary">
                      <Download className="h-4 w-4" /> Download Searchable PDF
                    </button>
                    <button onClick={() => onOpenPdfInEditor(ocrPdfResult.bytes, ocrPdfResult.name)} className="btn-ghost text-accent">
                      <FileText className="h-4 w-4" /> Open in Editor
                    </button>
                  </>
                )}
              </div>
              <p className="text-xs text-ink-muted">First OCR run fetches the language data (~4–15 MB) inside your browser from Tesseract CDN; all images and text stay 100% on your device.</p>

              {ocrText && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="label-sm">Recognized Text</span>
                    <button onClick={() => { void navigator.clipboard.writeText(ocrText); onToast('info', 'Copied OCR text'); }} className="inline-flex items-center gap-1 text-xs text-accent hover:underline"><Copy className="h-3.5 w-3.5" /> Copy</button>
                  </div>
                  <textarea readOnly value={ocrText} rows={10} className="input-field w-full font-mono text-xs" />
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
