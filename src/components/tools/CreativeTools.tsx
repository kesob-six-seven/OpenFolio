import React, { useEffect, useRef, useState } from 'react';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  ArrowLeft,
  Camera,
  Download,
  Loader2,
  Play,
  Square,
  Mic,
  MicOff,
  FileEdit,
  Plus,
  Trash2,
  CheckCircle2,
} from 'lucide-react';
import type { ToolDefinition } from '../../data/toolsCatalog';
import { loadPdfDocument, renderPdfPageToCanvas } from '../../lib/pdfEngine';
import {
  addPageNumbersToPdf,
  addWatermarkToPdf,
  bundleFilesToZip,
  extractFullPdfText,
  fillPdfFormFields,
  flattenPdfDoc,
  permanentlyRedactBoxes,
  plainTextToPdf,
  readPdfFormFields,
  rotatePdfAll,
  transformPdfColours,
  type PdfFormFieldInfo,
} from '../../lib/pdfAdvanced';
import { compressPdf, embedAnyImage, imagesToPdf } from '../../lib/pdfTools';
import { openPdf } from '../../lib/pdfLoad';
import { drawTextLine, drawUpright, wrapText } from '../../lib/pdfText';
import { downloadBlob, downloadBytes, downloadText, fileToDataUrl, fileToUint8Array, formatBytes, loadImage, sanitizeFilename, stripExtension, uid, uniqueName } from '../../lib/format';
import { DropZone } from '../ui/DropZone';
import { ToolIcon } from './ToolIcon';

interface CreativeToolsProps {
  tool: ToolDefinition;
  onBack: () => void;
  onOpenPdfInEditor: (bytes: Uint8Array, name: string) => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, desc?: string) => void;
}

const LATEX_ESCAPES: Record<string, string> = {
  '\\': '\\textbackslash{}', '{': '\\{', '}': '\\}', '$': '\\$', '&': '\\&', '%': '\\%', '#': '\\#', '_': '\\_',
  '~': '\\textasciitilde{}', '^': '\\textasciicircum{}',
};
const escapeLatex = (text: string) => text.replace(/[\\{}$&%#_~^]/g, (c) => LATEX_ESCAPES[c]);
/** Keeps line breaks; blank lines start a new paragraph (LaTeX rejects "\\\\" on an empty line) */
const latexParagraphs = (text: string) =>
  text.split(/\n\s*\n/).map((para) => para.trim().split('\n').map(escapeLatex).join('\\\\\n')).filter(Boolean).join('\n\n');

/** Pointer position in canvas pixels, whatever size the canvas is displayed at */
const canvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
  const c = e.currentTarget;
  const r = c.getBoundingClientRect();
  return { x: ((e.clientX - r.left) * c.width) / r.width, y: ((e.clientY - r.top) * c.height) / r.height };
};

export const CreativeTools: React.FC<CreativeToolsProps> = ({
  tool,
  onBack,
  onOpenPdfInEditor,
  onToast,
}) => {
  const [busy, setBusy] = useState(false);

  /** Runs a task with the busy state on, and reports any failure to the user */
  const run = async (failTitle: string, task: () => Promise<void>) => {
    setBusy(true);
    try {
      await task();
    } catch (e) {
      onToast('error', failTitle, (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // Shared PDF state
  const [pdfName, setPdfName] = useState('');
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);

  // === Scan Document ===
  const videoRef = useRef<HTMLVideoElement>(null);
  const [camActive, setCamActive] = useState(false);
  const [scans, setScans] = useState<{ id: string; url: string; enhanced: boolean }[]>([]);
  const [scanFilter, setScanFilter] = useState<'color' | 'bw' | 'high-contrast'>('bw');

  // === Workflow Builder ===
  const [wfSteps, setWfSteps] = useState<{ id: string; type: 'compress' | 'rotate90' | 'watermark' | 'page-numbers' | 'grayscale' | 'flatten'; param?: string }[]>([
    { id: uid('wf'), type: 'compress' },
    { id: uid('wf'), type: 'page-numbers' },
  ]);

  // === Thumbmark Maker ===
  const [thumbSrc, setThumbSrc] = useState<string | null>(null);
  const [thumbOut, setThumbOut] = useState<string | null>(null);
  const [thumbThreshold, setThumbThreshold] = useState(145);
  const [thumbColor, setThumbColor] = useState('#1d4ed8');

  // === Handwriting ===
  const [hwText, setHwText] = useState('Dear Friend,\n\nThese handwritten notes were generated 100% locally inside your browser using OpenFolio!\n\n- Crisp lined paper texture\n- Choose ink color & pen style\n- Export straight to PDF');
  const [hwFont, setHwFont] = useState<'Caveat' | 'Kalam'>('Caveat');
  const [hwPaper, setHwPaper] = useState<'lined' | 'grid' | 'plain'>('lined');
  const [hwInk, setHwInk] = useState('#1e3a8a');

  // === Fill PDF Form ===
  const [formFields, setFormFields] = useState<PdfFormFieldInfo[]>([]);
  const [formValues, setFormValues] = useState<Record<string, string | boolean>>({});
  const [flattenForm, setFlattenForm] = useState(true);

  // === Interactive Redact PDF ===
  const [redactPageUrl, setRedactPageUrl] = useState<string | null>(null);
  const [redactPageCount, setRedactPageCount] = useState(0);
  const [redactPage, setRedactPage] = useState(1);
  const [redactBoxes, setRedactBoxes] = useState<Map<number, { x: number; y: number; w: number; h: number }[]>>(new Map());
  const redactStart = useRef<{ x: number; y: number } | null>(null);
  const [redactDraft, setRedactDraft] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  // === Sign PDF ===
  const sigCanvasRef = useRef<HTMLCanvasElement>(null);
  const sigDown = useRef(false);
  const [typedSig, setTypedSig] = useState('Your Name');
  const [sigMode, setSigMode] = useState<'draw' | 'type'>('draw');

  // === Resume Builder ===
  const [resume, setResume] = useState({
    name: 'Aarav Sharma',
    role: 'Full-Stack Software Engineer',
    email: 'aarav@example.com',
    phone: '+91 98765 43210',
    location: 'Bengaluru, India',
    summary: 'Product-focused engineer specializing in fast, local-first web applications and clean architecture.',
    experience: 'Senior Software Engineer · Acme Labs (2023–Present)\nBuilt client-side document engine processing 100K+ PDFs/month.\n\nSoftware Engineer · Nova Tech (2021–2023)\nShipped collaborative workspace features reducing latency by 42%.',
    education: 'B.Tech in Computer Science · NIT Surathkal (2017–2021)',
    skills: 'TypeScript, React, Vite, PDF Internals, WebRTC, PostgreSQL, Tailwind CSS',
    template: 'modern' as 'classic' | 'modern' | 'minimal',
  });

  // === PDF to Audio / Audio to PDF ===
  const [audioText, setAudioText] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const [rate, setRate] = useState(1);
  const [transcript, setTranscript] = useState('');
  const [recording, setRecording] = useState(false);
  const recogRef = useRef<{ stop: () => void } | null>(null);

  // === Batch Image Compressor ===
  const [imgQueue, setImgQueue] = useState<{ id: string; name: string; dataUrl: string; origSize: number; width: number; height: number }[]>([]);
  const [imgFormat, setImgFormat] = useState<'image/webp' | 'image/jpeg' | 'image/png'>('image/webp');
  const [imgQuality, setImgQuality] = useState(0.78);
  const [imgMaxWidth, setImgMaxWidth] = useState(1600);
  const [imgResults, setImgResults] = useState<{ name: string; origSize: number; newSize: number; dataUrl: string; bytes: Uint8Array; width: number; height: number }[]>([]);

  useEffect(() => {
    const video = videoRef.current;
    return () => {
      window.speechSynthesis?.cancel();
      if (video?.srcObject) (video.srcObject as MediaStream).getTracks().forEach((t) => t.stop());
      recogRef.current?.stop();
    };
  }, []);

  /* ---- Scan Camera ---- */
  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setCamActive(true);
      }
    } catch (e) {
      onToast('error', 'Camera unavailable', 'Upload scan photos below instead.');
      void e;
    }
  };

  const stopCamera = () => {
    if (videoRef.current?.srcObject) {
      (videoRef.current.srcObject as MediaStream).getTracks().forEach((t) => t.stop());
      videoRef.current.srcObject = null;
    }
    setCamActive(false);
  };

  const applyScanFilter = (source: HTMLCanvasElement, filter: typeof scanFilter): string => {
    if (filter === 'color') return source.toDataURL('image/jpeg', 0.9);
    const ctx = source.getContext('2d')!;
    const img = ctx.getImageData(0, 0, source.width, source.height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const v = filter === 'high-contrast' ? (lum > 140 ? 255 : 0) : Math.min(255, Math.max(0, (lum - 128) * 1.45 + 148));
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    ctx.putImageData(img, 0, 0);
    return source.toDataURL('image/jpeg', 0.9);
  };

  const captureFrame = () => {
    const v = videoRef.current;
    if (!v) return;
    const c = document.createElement('canvas');
    c.width = v.videoWidth || 1280;
    c.height = v.videoHeight || 720;
    c.getContext('2d')!.drawImage(v, 0, 0);
    setScans((s) => [...s, { id: uid('sc'), url: applyScanFilter(c, scanFilter), enhanced: true }]);
    onToast('success', 'Captured scan page');
  };

  const addScanFiles = (files: File[]) =>
    run('Could not add photo', async () => {
      for (const f of files) {
        const img = await loadImage(await fileToDataUrl(f), f.name);
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext('2d')!;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0);
        setScans((prev) => [...prev, { id: uid('sc'), url: applyScanFilter(c, scanFilter), enhanced: true }]);
      }
    });

  /* ---- Thumbmark ---- */
  const processThumbmark = (src: string, thresh: number, ink: string) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = Math.min(600, img.naturalWidth);
      c.height = Math.round((c.width / img.naturalWidth) * img.naturalHeight);
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0, c.width, c.height);
      const id = ctx.getImageData(0, 0, c.width, c.height);
      const d = id.data;
      const r = parseInt(ink.slice(1, 3), 16);
      const g = parseInt(ink.slice(3, 5), 16);
      const b = parseInt(ink.slice(5, 7), 16);
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        if (lum < thresh) {
          d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = Math.min(d[i + 3], (thresh - lum) * 3.5);
        } else {
          d[i + 3] = 0;
        }
      }
      ctx.putImageData(id, 0, 0);
      setThumbOut(c.toDataURL('image/png'));
    };
    img.onerror = () => {
      setThumbSrc(null);
      setThumbOut(null);
      onToast('error', 'Could not read this image');
    };
    img.src = src;
  };

  useEffect(() => {
    if (thumbSrc) processThumbmark(thumbSrc, thumbThreshold, thumbColor);
  }, [thumbSrc, thumbThreshold, thumbColor]);

  /* ---- Handwriting PDF ---- */
  const exportHandwritingPdf = async () => {
    setBusy(true);
    try {
      const w = 1240;
      const h = 1754; // A4 @ 150 DPI
      const marginX = 110;
      const lineGap = 52;
      const maxPerPage = 27;

      const drawSheetBg = (ctx: CanvasRenderingContext2D) => {
        ctx.fillStyle = '#fffdf8';
        ctx.fillRect(0, 0, w, h);
        if (hwPaper === 'lined') {
          ctx.strokeStyle = '#d6e3f0';
          ctx.lineWidth = 2;
          for (let y = 180; y < h - 80; y += lineGap) {
            ctx.beginPath(); ctx.moveTo(60, y); ctx.lineTo(w - 60, y); ctx.stroke();
          }
          ctx.strokeStyle = '#f2b8b5';
          ctx.beginPath(); ctx.moveTo(marginX - 18, 0); ctx.lineTo(marginX - 18, h); ctx.stroke();
        } else if (hwPaper === 'grid') {
          ctx.strokeStyle = '#e5e7eb';
          ctx.lineWidth = 1.5;
          for (let y = 60; y < h; y += 44) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
          for (let x = 60; x < w; x += 44) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
        }
      };

      // The page must not be drawn before the handwriting font has arrived
      await document.fonts.load(`44px "${hwFont}"`, hwText);
      const tmpC = document.createElement('canvas');
      const tmpCtx = tmpC.getContext('2d')!;
      tmpCtx.font = `44px "${hwFont}", cursive`;

      const lines: string[] = [];
      for (const para of hwText.split('\n')) {
        if (!para.trim()) { lines.push(''); continue; }
        let cur = '';
        for (const word of para.trim().split(/\s+/)) {
          const test = cur ? `${cur} ${word}` : word;
          if (tmpCtx.measureText(test).width <= w - marginX - 90) { cur = test; continue; }
          if (cur) lines.push(cur);
          cur = '';
          // Break words that are wider than the page
          for (const ch of Array.from(word)) {
            if (cur && tmpCtx.measureText(cur + ch).width > w - marginX - 90) { lines.push(cur); cur = ''; }
            cur += ch;
          }
        }
        if (cur) lines.push(cur);
      }

      const items = [];
      for (let start = 0; start < Math.max(1, lines.length); start += maxPerPage) {
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const ctx = c.getContext('2d')!;
        drawSheetBg(ctx);
        ctx.font = `44px "${hwFont}", cursive`;
        ctx.fillStyle = hwInk;
        lines.slice(start, start + maxPerPage).forEach((ln, idx) => {
          const jitter = Math.sin(idx * 2.3 + start) * 1.6;
          ctx.fillText(ln, marginX + jitter, 174 + idx * lineGap);
        });
        items.push({ id: uid('hw'), name: `hw_${start}.png`, dataUrl: c.toDataURL('image/png'), width: w, height: h, rotation: 0, size: 1 });
      }
      const bytes = await imagesToPdf(items, { pageSize: 'a4', orientation: 'portrait', marginPt: 0, fitMode: 'contain', quality: 0.9 });
      downloadBytes(bytes, 'handwritten_notes.pdf', 'application/pdf');
      onToast('success', 'Handwritten PDF downloaded!');
    } catch (e) {
      onToast('error', 'Failed to generate handwritten PDF', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  /* ---- Redact PDF ---- */
  const showRedactPage = async (bytes: Uint8Array, p: number) => {
    const pdf = await loadPdfDocument(bytes);
    try {
      const { canvas } = await renderPdfPageToCanvas(pdf, p, { scale: 1.25, background: '#ffffff' });
      setRedactPage(p);
      setRedactPageCount(pdf.numPages);
      setRedactPageUrl(canvas.toDataURL('image/png'));
    } finally {
      await pdf.destroy();
    }
  };

  const loadRedactPdf = (files: File[]) =>
    run('Could not open PDF', async () => {
      const bytes = await fileToUint8Array(files[0]);
      await showRedactPage(bytes, 1);
      setPdfBytes(bytes); setPdfName(files[0].name); setRedactBoxes(new Map());
    });

  const switchRedactPage = (p: number) =>
    run('Could not show this page', async () => {
      if (pdfBytes) await showRedactPage(pdfBytes, p);
    });

  /* ---- Resume PDF & LaTeX ---- */
  const exportResumePdf = () =>
    run('Failed to create resume PDF', async () => {
      const doc = await PDFDocument.create();
      const bold = await doc.embedFont(StandardFonts.HelveticaBold);
      const reg = await doc.embedFont(StandardFonts.Helvetica);
      const modern = resume.template === 'modern';
      const accent = modern ? rgb(0.06, 0.46, 0.43) : rgb(0.12, 0.12, 0.15);
      const ink = rgb(0.2, 0.2, 0.22);
      const [pageW, pageH, left, textW] = [595.28, 841.89, 48, 499];
      let page = doc.addPage([pageW, pageH]);

      const contact = [resume.email, resume.phone, resume.location].filter((v) => v.trim()).join(' | ');
      const header = [
        ...wrapText(resume.name, bold, 24, textW).map((text) => ({ text, size: 24, font: bold, step: 24 })),
        ...wrapText(resume.role, reg, 12, textW).map((text) => ({ text, size: 12, font: reg, step: 19 })),
        ...wrapText(contact, reg, 9.5, textW).map((text) => ({ text, size: 9.5, font: reg, step: 17 })),
      ].filter((l) => l.text);
      const headerH = 38 + header.reduce((sum, l) => sum + l.step, 0);
      if (modern) page.drawRectangle({ x: 0, y: pageH - headerH, width: pageW, height: headerH, color: accent });
      let y = pageH - 22;
      for (const l of header) {
        y -= l.step;
        await drawTextLine(page, l.text, { x: left, y, size: l.size, font: l.font, color: modern ? rgb(1, 1, 1) : rgb(0.08, 0.08, 0.1) });
      }
      y = pageH - headerH - 32;

      const need = (space: number) => {
        if (y - space >= 48) return;
        page = doc.addPage([pageW, pageH]);
        y = pageH - 60;
      };
      const sections = [
        ['Summary', resume.summary], ['Experience', resume.experience], ['Education', resume.education], ['Skills', resume.skills],
      ].filter(([, content]) => content.trim());
      for (const [heading, content] of sections) {
        need(52);
        page.drawText(heading.toUpperCase(), { x: left, y, size: 10.5, font: bold, color: accent });
        y -= 6;
        page.drawLine({ start: { x: left, y }, end: { x: left + textW, y }, thickness: 1, color: accent });
        y -= 16;
        for (const line of wrapText(content, reg, 10, textW)) {
          if (!line) { y -= 8; continue; }
          need(0);
          await drawTextLine(page, line, { x: left, y, size: 10, font: reg, color: ink });
          y -= 14;
        }
        y -= 14;
      }
      downloadBytes(await doc.save({ useObjectStreams: true }), `${sanitizeFilename(resume.name.trim().replace(/\s+/g, '_'))}_Resume.pdf`, 'application/pdf');
      onToast('success', 'Resume PDF downloaded!');
    });

  const exportResumeTex = () => {
    const tex = `\\documentclass[11pt,a4paper]{article}
\\usepackage[margin=0.7in]{geometry}
\\begin{document}
{\\Huge \\textbf{${escapeLatex(resume.name)}}}\\\\
{\\large ${escapeLatex(resume.role)}}\\\\
${escapeLatex(resume.email)} $|$ ${escapeLatex(resume.phone)} $|$ ${escapeLatex(resume.location)}
\\section*{Summary}
${escapeLatex(resume.summary)}
\\section*{Experience}
${latexParagraphs(resume.experience)}
\\section*{Education}
${escapeLatex(resume.education)}
\\section*{Skills}
${escapeLatex(resume.skills)}
\\end{document}`;
    downloadText(tex, `${sanitizeFilename(resume.name.trim().replace(/\s+/g, '_'))}_Resume.tex`, 'text/plain;charset=utf-8');
    onToast('success', 'Exported LaTeX (.tex) source');
  };

  /* ---- Workflow Runner ---- */
  const runWorkflow = async () => {
    if (!pdfBytes) { onToast('warning', 'Upload a PDF first'); return; }
    setBusy(true);
    try {
      let cur = pdfBytes;
      for (const step of wfSteps) {
        if (step.type === 'compress') cur = (await compressPdf(cur, { mode: 'raster', scale: 1.3, quality: 0.65, grayscale: false, stripMetadata: true })).bytes;
        if (step.type === 'rotate90') cur = await rotatePdfAll(cur, 90);
        if (step.type === 'watermark') cur = await addWatermarkToPdf(cur, { text: step.param || 'DRAFT', opacity: 0.25, angle: 40, fontSize: 42, color: '#dc2626' });
        if (step.type === 'page-numbers') cur = await addPageNumbersToPdf(cur, { format: 'n-of-t', position: 'bottom-center', startAt: 1, fontSize: 10 });
        if (step.type === 'grayscale') cur = await transformPdfColours(cur, 'grayscale');
        if (step.type === 'flatten') cur = await flattenPdfDoc(cur, true);
      }
      const name = `${stripExtension(pdfName)}_workflow.pdf`;
      downloadBytes(cur, name, 'application/pdf');
      onToast('success', `Executed ${wfSteps.length} workflow step(s)!`, name);
    } catch (e) {
      onToast('error', 'Workflow failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  /* ---- Audio to PDF live dictation ---- */
  const toggleMic = () => {
    if (recording) {
      recogRef.current?.stop();
      setRecording(false);
      return;
    }
    interface Recognition {
      continuous: boolean;
      interimResults: boolean;
      lang: string;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: (e: { error: string }) => void;
      onend: () => void;
      start: () => void;
      stop: () => void;
    }
    const speech = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    const SR = speech.SpeechRecognition || speech.webkitSpeechRecognition;
    if (!SR) {
      onToast('warning', 'Speech Recognition not supported in this browser', 'Try Chrome/Edge or paste/type your transcript below.');
      return;
    }
    const r = new SR();
    r.continuous = true;
    r.interimResults = true;
    r.lang = 'en-US';
    // Continue after what is already there instead of replacing it
    const before = transcript.trim() ? `${transcript.trim()} ` : '';
    r.onresult = (ev) => {
      let out = before;
      for (let i = 0; i < ev.results.length; i++) out += ev.results[i][0].transcript + ' ';
      setTranscript(out.trim());
    };
    r.onerror = (ev) => {
      if (ev.error === 'no-speech' || ev.error === 'aborted') return;
      onToast('error', 'Dictation stopped', ev.error === 'not-allowed' ? 'Microphone access was not allowed.' : `Reason: ${ev.error}`);
    };
    r.onend = () => setRecording(false);
    r.start();
    recogRef.current = r;
    setRecording(true);
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-8 pb-24">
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

      <div className="mt-6 space-y-5">
        {/* SCAN DOCUMENT */}
        {tool.id === 'scan-document' && (
          <div className="space-y-4">
            <div className="panel p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-1.5 text-xs">
                  {(['bw', 'high-contrast', 'color'] as const).map((f) => (
                    <button key={f} onClick={() => setScanFilter(f)} className={`rounded-lg border px-2.5 py-1 font-medium capitalize ${scanFilter === f ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-canvas'}`}>
                      {f === 'bw' ? 'Enhanced Scan' : f === 'high-contrast' ? 'Sharp B&W' : 'Original Color'}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  {camActive ? (
                    <>
                      <button onClick={captureFrame} className="btn-primary py-1.5 text-xs"><Camera className="h-3.5 w-3.5" /> Capture Page</button>
                      <button onClick={stopCamera} className="btn-secondary py-1.5 text-xs">Stop Camera</button>
                    </>
                  ) : (
                    <button onClick={() => void startCamera()} className="btn-primary py-1.5 text-xs"><Camera className="h-3.5 w-3.5" /> Start Camera</button>
                  )}
                </div>
              </div>
              <video ref={videoRef} playsInline muted className={`w-full max-h-80 rounded-xl bg-black object-contain ${camActive ? '' : 'hidden'}`} />
              <DropZone onFiles={(f) => void addScanFiles(f)} multiple compact accept="image/*" title="Or drop document photos to scan & enhance" subtitle="Applies crisp document filter automatically" />
            </div>
            {scans.length > 0 && (
              <div className="panel p-4 space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-sm font-semibold">{scans.length} scanned page(s)</span>
                  <button
                    disabled={busy}
                    onClick={() => void run('Could not create PDF', async () => {
                      const bytes = await imagesToPdf(scans.map((s) => ({ id: s.id, name: s.id, dataUrl: s.url, width: 1200, height: 1600, rotation: 0, size: 1 })), { pageSize: 'a4', orientation: 'auto', marginPt: 16, fitMode: 'contain', quality: 0.88 });
                      downloadBytes(bytes, 'scanned_document.pdf', 'application/pdf');
                      onToast('success', 'Saved scanned PDF');
                    })}
                    className="btn-primary py-1.5 text-xs"
                  >
                    <Download className="h-3.5 w-3.5" /> Export Scanned PDF
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {scans.map((s, i) => (
                    <div key={s.id} className="relative rounded-lg border border-line bg-canvas p-1.5">
                      <img src={s.url} alt={`Scan ${i + 1}`} className="h-36 w-full object-contain rounded bg-white" />
                      <button onClick={() => setScans((p) => p.filter((x) => x.id !== s.id))} className="absolute right-2 top-2 rounded bg-black/60 px-1.5 text-xs text-white">×</button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* WORKFLOW BUILDER */}
        {tool.id === 'workflow-builder' && (
          <div className="space-y-4">
            <DropZone onFiles={(f) => void run('Could not read file', async () => { setPdfBytes(await fileToUint8Array(f[0])); setPdfName(f[0].name); })} compact={!!pdfBytes} accept=".pdf,application/pdf" title={pdfName ? `Loaded: ${pdfName}` : 'Drop a PDF to run your pipeline'} subtitle="Chain operations in order — executes 100% locally" />
            <div className="panel p-5 space-y-3">
              <div className="flex flex-wrap gap-1.5 text-xs">
                <span className="label-sm mr-2 self-center">Add step:</span>
                {([['compress', 'Compress'], ['rotate90', 'Rotate 90°'], ['watermark', 'Watermark'], ['page-numbers', 'Page Numbers'], ['grayscale', 'Grayscale'], ['flatten', 'Flatten']] as const).map(([t, label]) => (
                  <button key={t} onClick={() => setWfSteps((s) => [...s, { id: uid('wf'), type: t, param: t === 'watermark' ? 'CONFIDENTIAL' : undefined }])} className="btn-secondary py-1 px-2.5 text-xs">
                    <Plus className="h-3 w-3" /> {label}
                  </button>
                ))}
              </div>
              <div className="space-y-2">
                {wfSteps.map((st, idx) => (
                  <div key={st.id} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-canvas px-3 py-2 text-xs">
                    <span className="font-semibold text-accent">{idx + 1}. {st.type}</span>
                    {st.type === 'watermark' && (
                      <input value={st.param || ''} onChange={(e) => setWfSteps((arr) => arr.map((x) => (x.id === st.id ? { ...x, param: e.target.value } : x)))} className="input-field py-0.5 text-xs" placeholder="Watermark text" />
                    )}
                    <button onClick={() => setWfSteps((arr) => arr.filter((x) => x.id !== st.id))} className="text-ink-muted hover:text-rose-500"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                ))}
              </div>
              <button onClick={() => void runWorkflow()} disabled={busy || wfSteps.length === 0} className="btn-primary">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Run Pipeline &amp; Download
              </button>
            </div>
          </div>
        )}

        {/* SIGN PDF */}
        {tool.id === 'sign-pdf' && (
          <div className="space-y-4">
            <DropZone onFiles={(f) => void run('Could not read file', async () => { setPdfBytes(await fileToUint8Array(f[0])); setPdfName(f[0].name); })} compact={!!pdfBytes} accept=".pdf,application/pdf" title={pdfName ? `Loaded: ${pdfName}` : 'Drop a PDF to sign'} subtitle="Or create your signature and open directly in PDF Editor to position anywhere" />
            <div className="panel p-5 space-y-4">
              <div className="flex gap-2 text-xs">
                <button onClick={() => setSigMode('draw')} className={`rounded-lg border px-3 py-1.5 font-medium ${sigMode === 'draw' ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-canvas'}`}>Draw Signature</button>
                <button onClick={() => setSigMode('type')} className={`rounded-lg border px-3 py-1.5 font-medium ${sigMode === 'type' ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-canvas'}`}>Type Signature</button>
              </div>
              {sigMode === 'draw' ? (
                <div className="overflow-hidden rounded-xl border border-line-strong bg-white max-w-lg">
                  <canvas
                    ref={sigCanvasRef}
                    width={500}
                    height={160}
                    style={{ touchAction: 'none' }}
                    onPointerDown={(e) => { const ctx = e.currentTarget.getContext('2d')!; const pt = canvasPoint(e); e.currentTarget.setPointerCapture(e.pointerId); sigDown.current = true; ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(pt.x, pt.y); }}
                    onPointerMove={(e) => { if (!sigDown.current) return; const ctx = e.currentTarget.getContext('2d')!; const pt = canvasPoint(e); ctx.lineTo(pt.x, pt.y); ctx.stroke(); }}
                    onPointerUp={() => { sigDown.current = false; }}
                    onPointerCancel={() => { sigDown.current = false; }}
                    className="w-full cursor-crosshair"
                  />
                </div>
              ) : (
                <div className="space-y-2 max-w-lg">
                  <input value={typedSig} onChange={(e) => setTypedSig(e.target.value)} className="input-field w-full" placeholder="Type your full name" />
                  <div className="rounded-xl border border-line bg-white px-6 py-6 text-4xl text-slate-900" style={{ fontFamily: '"Caveat", cursive' }}>{typedSig}</div>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {sigMode === 'draw' && <button onClick={() => sigCanvasRef.current?.getContext('2d')?.clearRect(0, 0, 500, 160)} className="btn-secondary text-xs">Clear</button>}
                <button
                  onClick={() => void run('Could not sign PDF', async () => {
                    let dataUrl = '';
                    if (sigMode === 'draw' && sigCanvasRef.current) {
                      const c = sigCanvasRef.current;
                      const drawn = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 0);
                      if (!drawn) { onToast('warning', 'Draw your signature first'); return; }
                      dataUrl = c.toDataURL('image/png');
                    } else {
                      if (!typedSig.trim()) { onToast('warning', 'Type your name first'); return; }
                      const font = '72px "Caveat", cursive';
                      await document.fonts.load(font, typedSig);
                      const c = document.createElement('canvas');
                      const ctx = c.getContext('2d')!; ctx.font = font;
                      c.width = Math.ceil(ctx.measureText(typedSig).width) + 40; c.height = 140;
                      ctx.font = font; ctx.fillStyle = '#0f172a'; ctx.fillText(typedSig, 20, 95);
                      dataUrl = c.toDataURL('image/png');
                    }
                    if (!pdfBytes) {
                      const a = document.createElement('a'); a.href = dataUrl; a.download = 'signature.png'; a.click();
                      onToast('success', 'Saved signature PNG');
                      return;
                    }
                    const doc = await openPdf(pdfBytes);
                    const image = await embedAnyImage(doc, dataUrl);
                    const last = doc.getPages()[doc.getPageCount() - 1];
                    await drawUpright(last, ({ width: pageW }) => {
                      const fit = Math.min(Math.min(170, pageW * 0.4) / image.width, 60 / image.height);
                      const [w, h] = [image.width * fit, image.height * fit];
                      last.drawImage(image, { x: pageW - w - 40, y: 48, width: w, height: h });
                    });
                    downloadBytes(await doc.save({ useObjectStreams: true }), `${stripExtension(pdfName)}_signed.pdf`, 'application/pdf');
                    onToast('success', 'Signed PDF downloaded!');
                  })}
                  disabled={busy}
                  className="btn-primary text-xs"
                >
                  <Download className="h-3.5 w-3.5" /> {pdfBytes ? 'Stamp Last Page & Download' : 'Download Signature PNG'}
                </button>
                {pdfBytes && <button onClick={() => onOpenPdfInEditor(pdfBytes, pdfName)} className="btn-secondary text-xs"><FileEdit className="h-3.5 w-3.5" /> Position Interactively</button>}
              </div>
            </div>
          </div>
        )}

        {/* THUMBMARK MAKER */}
        {tool.id === 'thumbmark-maker' && (
          <div className="space-y-4">
            <DropZone onFiles={(f) => void run('Could not read file', async () => setThumbSrc(await fileToDataUrl(f[0])))} compact={!!thumbSrc} accept="image/*" title="Upload a thumbprint photo" subtitle="Removes background into a crisp transparent PNG for official forms" />
            {thumbSrc && (
              <div className="panel p-5 space-y-4">
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <div className="flex-1 min-w-[200px]">
                    <label className="label-sm mb-1 block">Threshold ({thumbThreshold})</label>
                    <input type="range" min={50} max={235} value={thumbThreshold} onChange={(e) => setThumbThreshold(parseInt(e.target.value, 10))} className="w-full accent-[#0f766e]" />
                  </div>
                  <div>
                    <label className="label-sm mb-1 block">Ink color</label>
                    <div className="flex gap-1.5">
                      {['#1d4ed8', '#0f172a', '#b91c1c', '#0f766e'].map((c) => (
                        <button key={c} onClick={() => setThumbColor(c)} style={{ backgroundColor: c }} className={`h-6 w-6 rounded-full border ${thumbColor === c ? 'ring-2 ring-accent border-white' : 'border-black/20'}`} />
                      ))}
                    </div>
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border border-line bg-canvas p-3 text-center"><div className="label-sm mb-2">Original Photo</div><img src={thumbSrc} alt="Original" className="mx-auto max-h-56 rounded" /></div>
                  <div className="rounded-xl border border-line p-3 text-center" style={{ background: 'repeating-conic-gradient(#e5e7eb 0% 25%, #fff 0% 50%) 50% / 16px 16px' }}>
                    <div className="label-sm mb-2 bg-surface/90 inline-block px-2 py-0.5 rounded">Transparent PNG</div>
                    {thumbOut && <img src={thumbOut} alt="Processed" className="mx-auto max-h-56" />}
                  </div>
                </div>
                {thumbOut && (
                  <button onClick={() => { const a = document.createElement('a'); a.href = thumbOut; a.download = 'thumbmark_transparent.png'; a.click(); onToast('success', 'Downloaded transparent thumbmark PNG'); }} className="btn-primary text-xs">
                    <Download className="h-3.5 w-3.5" /> Download Transparent PNG
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* TEXT / PDF TO HANDWRITING */}
        {(tool.id === 'text-to-handwriting' || tool.id === 'pdf-to-handwriting') && (
          <div className="space-y-4">
            {tool.id === 'pdf-to-handwriting' && (
              <DropZone
                onFiles={(f) => void run('Could not read PDF', async () => {
                  const ex = await extractFullPdfText(await fileToUint8Array(f[0]));
                  const text = ex.pages.map((p) => p.text).join('\n\n').trim();
                  if (!text) { onToast('warning', 'No text found in this PDF', 'It looks scanned. Run Searchable PDF (OCR) first.'); return; }
                  setHwText(text);
                  onToast('success', `Extracted text from ${ex.pages.length} page(s)`);
                })}
                compact
                accept=".pdf,application/pdf"
                title="Drop a PDF to load its text"
                subtitle="Or edit the handwritten text directly below"
              />
            )}
            <div className="panel p-5 space-y-4">
              <div className="flex flex-wrap gap-3 text-xs">
                <select value={hwFont} onChange={(e) => setHwFont(e.target.value as 'Caveat' | 'Kalam')} className="input-field py-1.5">
                  <option value="Caveat">Caveat (Cursive)</option>
                  <option value="Kalam">Kalam (Neat Print)</option>
                </select>
                <select value={hwPaper} onChange={(e) => setHwPaper(e.target.value as 'lined' | 'grid' | 'plain')} className="input-field py-1.5">
                  <option value="lined">Lined Notebook</option>
                  <option value="grid">Grid Paper</option>
                  <option value="plain">Plain Paper</option>
                </select>
                <div className="flex items-center gap-1.5">
                  {['#1e3a8a', '#18181b', '#0f766e', '#991b1b'].map((c) => (
                    <button key={c} onClick={() => setHwInk(c)} style={{ backgroundColor: c }} className={`h-5 w-5 rounded-full border ${hwInk === c ? 'ring-2 ring-accent border-white' : 'border-black/20'}`} />
                  ))}
                </div>
              </div>
              <textarea
                value={hwText}
                onChange={(e) => setHwText(e.target.value)}
                rows={8}
                style={{ fontFamily: `"${hwFont}", cursive`, color: hwInk, fontSize: '22px', lineHeight: '1.55' }}
                className="w-full rounded-xl border border-line bg-[#fffdf8] p-6 focus:border-accent focus:outline-none"
              />
              <button onClick={() => void exportHandwritingPdf()} disabled={busy} className="btn-primary">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Export Handwritten PDF
              </button>
            </div>
          </div>
        )}

        {/* FILL PDF FORM */}
        {tool.id === 'fill-form' && (
          <div className="space-y-4">
            <DropZone
              onFiles={(f) => void run('Could not read this form', async () => {
                const bytes = await fileToUint8Array(f[0]);
                const fields = await readPdfFormFields(bytes);
                setPdfBytes(bytes); setPdfName(f[0].name);
                setFormFields(fields);
                const init: Record<string, string | boolean> = {};
                fields.forEach((fd) => { init[fd.name] = fd.value; });
                setFormValues(init);
                onToast('info', fields.length ? `Found ${fields.length} fillable field(s)` : 'No fillable fields in this PDF');
              })}
              compact={!!pdfBytes}
              accept=".pdf,application/pdf"
              title={pdfName ? `Loaded: ${pdfName}` : 'Drop a fillable PDF form'}
              subtitle="Reads real AcroForm text inputs, checkboxes & dropdowns"
            />
            {pdfBytes && (
              <div className="panel p-5 space-y-4">
                {formFields.length === 0 ? (
                  <div className="space-y-2 text-sm text-ink-secondary">
                    <p>No interactive AcroForm fields were found in this PDF. You can still type answers directly onto the page inside the PDF Editor!</p>
                    <button onClick={() => onOpenPdfInEditor(pdfBytes, pdfName)} className="btn-primary text-xs"><FileEdit className="h-3.5 w-3.5" /> Open in PDF Editor</button>
                  </div>
                ) : (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {formFields.map((fd) => (
                        <div key={fd.name}>
                          <label className="label-sm mb-1 block">{fd.name}</label>
                          {fd.type === 'checkbox' ? (
                            <input type="checkbox" checked={Boolean(formValues[fd.name])} onChange={(e) => setFormValues({ ...formValues, [fd.name]: e.target.checked })} className="h-4 w-4 accent-[#0f766e]" />
                          ) : fd.type === 'dropdown' ? (
                            <select value={String(formValues[fd.name] || '')} onChange={(e) => setFormValues({ ...formValues, [fd.name]: e.target.value })} className="input-field w-full">
                              <option value="">— none —</option>
                              {(fd.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
                            </select>
                          ) : fd.type === 'multiline' ? (
                            <textarea rows={3} value={String(formValues[fd.name] || '')} onChange={(e) => setFormValues({ ...formValues, [fd.name]: e.target.value })} className="input-field w-full" />
                          ) : (
                            <input value={String(formValues[fd.name] || '')} onChange={(e) => setFormValues({ ...formValues, [fd.name]: e.target.value })} className="input-field w-full" />
                          )}
                        </div>
                      ))}
                    </div>
                    <label className="flex items-center gap-2 text-xs text-ink-secondary">
                      <input type="checkbox" checked={flattenForm} onChange={(e) => setFlattenForm(e.target.checked)} className="accent-[#0f766e]" />
                      Flatten answers permanently so every viewer displays them
                    </label>
                    <button
                      onClick={() => void run('Could not fill this form', async () => {
                        const { bytes, failed } = await fillPdfFormFields(pdfBytes, formValues, flattenForm);
                        downloadBytes(bytes, `${stripExtension(pdfName)}_filled.pdf`, 'application/pdf');
                        if (failed.length > 0) onToast('warning', 'Saved, but some answers could not be written', failed.join(', '));
                        else onToast('success', 'Saved filled PDF form!');
                      })}
                      disabled={busy}
                      className="btn-primary"
                    >
                      <Download className="h-4 w-4" /> Save Filled PDF
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {/* INTERACTIVE REDACT PDF */}
        {tool.id === 'redact-pdf' && (
          <div className="space-y-4">
            <DropZone onFiles={(f) => void loadRedactPdf(f)} compact={!!pdfBytes} accept=".pdf,application/pdf" title={pdfName ? `Loaded: ${pdfName}` : 'Drop a PDF to redact'} subtitle="Drag black boxes over sensitive info — raster-burns permanently on export" />
            {redactPageUrl && (
              <div className="panel p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <button onClick={() => void switchRedactPage(Math.max(1, redactPage - 1))} disabled={busy || redactPage <= 1} className="btn-secondary py-1 px-2 text-xs">Prev</button>
                    <span>Page {redactPage} / {redactPageCount}</span>
                    <button onClick={() => void switchRedactPage(Math.min(redactPageCount, redactPage + 1))} disabled={busy || redactPage >= redactPageCount} className="btn-secondary py-1 px-2 text-xs">Next</button>
                    <button onClick={() => setRedactBoxes((m) => { const n = new Map(m); n.delete(redactPage); return n; })} className="btn-ghost py-1 text-xs text-rose-500">Clear Page Boxes</button>
                  </div>
                  <button
                    onClick={() => void run('Redaction failed', async () => {
                        if (!pdfBytes) return;
                        if (redactBoxes.size === 0) { onToast('warning', 'Draw at least one box first'); return; }
                        const out = await permanentlyRedactBoxes(pdfBytes, redactBoxes);
                        downloadBytes(out, `${stripExtension(pdfName)}_redacted.pdf`, 'application/pdf');
                        onToast('success', 'Permanently redacted PDF saved!', 'Underlying text is completely unrecoverable.');
                    })}
                    disabled={busy}
                    className="btn-primary py-1.5 text-xs"
                  >
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} Burn &amp; Download Redacted PDF
                  </button>
                </div>
                <div className="overflow-auto rounded-lg border border-line bg-canvas p-4">
                  <div
                    className="relative mx-auto w-fit cursor-crosshair select-none shadow-paper"
                    style={{ touchAction: 'none' }}
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      const r = e.currentTarget.getBoundingClientRect();
                      const pt = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
                      redactStart.current = pt;
                      setRedactDraft({ x: pt.x, y: pt.y, w: 0, h: 0 });
                    }}
                    onPointerMove={(e) => {
                      if (!redactStart.current) return;
                      const r = e.currentTarget.getBoundingClientRect();
                      const clamp = (v: number) => Math.max(0, Math.min(1, v));
                      const pt = { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) };
                      setRedactDraft({ x: Math.min(redactStart.current.x, pt.x), y: Math.min(redactStart.current.y, pt.y), w: Math.abs(pt.x - redactStart.current.x), h: Math.abs(pt.y - redactStart.current.y) });
                    }}
                    onPointerUp={() => {
                      if (redactDraft && redactDraft.w > 0.004 && redactDraft.h > 0.004) {
                        setRedactBoxes((prev) => {
                          const next = new Map(prev);
                          next.set(redactPage, [...(next.get(redactPage) ?? []), redactDraft]);
                          return next;
                        });
                      }
                      redactStart.current = null;
                      setRedactDraft(null);
                    }}
                  >
                    <img src={redactPageUrl} alt="Redact preview" draggable={false} className="max-h-[680px] block bg-white" />
                    {(redactBoxes.get(redactPage) ?? []).map((b, i) => (
                      <div key={i} className="absolute bg-black" style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }} />
                    ))}
                    {redactDraft && (
                      <div className="absolute bg-black/70 ring-2 ring-rose-500" style={{ left: `${redactDraft.x * 100}%`, top: `${redactDraft.y * 100}%`, width: `${redactDraft.w * 100}%`, height: `${redactDraft.h * 100}%` }} />
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* RESUME BUILDER */}
        {tool.id === 'resume-builder' && (
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="panel p-5 space-y-3 text-xs">
              <div className="flex gap-1.5">
                {(['modern', 'classic', 'minimal'] as const).map((t) => (
                  <button key={t} onClick={() => setResume({ ...resume, template: t })} className={`rounded-lg border px-3 py-1.5 capitalize font-medium ${resume.template === t ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-canvas'}`}>{t}</button>
                ))}
              </div>
              <input value={resume.name} onChange={(e) => setResume({ ...resume, name: e.target.value })} placeholder="Full Name" className="input-field w-full" />
              <input value={resume.role} onChange={(e) => setResume({ ...resume, role: e.target.value })} placeholder="Role / Title" className="input-field w-full" />
              <div className="grid grid-cols-3 gap-2">
                <input value={resume.email} onChange={(e) => setResume({ ...resume, email: e.target.value })} placeholder="Email" className="input-field" />
                <input value={resume.phone} onChange={(e) => setResume({ ...resume, phone: e.target.value })} placeholder="Phone" className="input-field" />
                <input value={resume.location} onChange={(e) => setResume({ ...resume, location: e.target.value })} placeholder="Location" className="input-field" />
              </div>
              <textarea value={resume.summary} onChange={(e) => setResume({ ...resume, summary: e.target.value })} rows={3} placeholder="Summary" className="input-field w-full" />
              <textarea value={resume.experience} onChange={(e) => setResume({ ...resume, experience: e.target.value })} rows={5} placeholder="Experience" className="input-field w-full" />
              <input value={resume.education} onChange={(e) => setResume({ ...resume, education: e.target.value })} placeholder="Education" className="input-field w-full" />
              <input value={resume.skills} onChange={(e) => setResume({ ...resume, skills: e.target.value })} placeholder="Skills (comma-separated)" className="input-field w-full" />
              <div className="flex gap-2 pt-2">
                <button onClick={() => void exportResumePdf()} disabled={busy} className="btn-primary text-xs"><Download className="h-3.5 w-3.5" /> Export PDF</button>
                <button onClick={exportResumeTex} className="btn-secondary text-xs">Export LaTeX (.tex)</button>
              </div>
            </div>
            <div className="rounded-xl border border-line bg-white text-zinc-900 shadow-paper overflow-hidden">
              <div className={`px-7 py-6 ${resume.template === 'modern' ? 'bg-teal-700 text-white' : 'border-b border-zinc-200'}`}>
                <div className="text-2xl font-bold">{resume.name}</div>
                <div className="text-sm opacity-90">{resume.role}</div>
                <div className="mt-1 text-xs opacity-80">{resume.email} · {resume.phone} · {resume.location}</div>
              </div>
              <div className="p-7 space-y-4 text-xs leading-relaxed">
                <div><div className="font-bold uppercase tracking-wider text-teal-700 border-b border-teal-700/30 pb-0.5 mb-1.5">Summary</div><p>{resume.summary}</p></div>
                <div><div className="font-bold uppercase tracking-wider text-teal-700 border-b border-teal-700/30 pb-0.5 mb-1.5">Experience</div><p className="whitespace-pre-wrap">{resume.experience}</p></div>
                <div><div className="font-bold uppercase tracking-wider text-teal-700 border-b border-teal-700/30 pb-0.5 mb-1.5">Education</div><p>{resume.education}</p></div>
                <div><div className="font-bold uppercase tracking-wider text-teal-700 border-b border-teal-700/30 pb-0.5 mb-1.5">Skills</div><p>{resume.skills}</p></div>
              </div>
            </div>
          </div>
        )}

        {/* PDF TO AUDIO */}
        {tool.id === 'pdf-to-audio' && (
          <div className="space-y-4">
            <DropZone
              onFiles={(f) => void run('Could not read PDF', async () => {
                const ex = await extractFullPdfText(await fileToUint8Array(f[0]));
                const text = ex.pages.map((p) => p.text).join('\n\n').trim();
                if (!text) { onToast('warning', 'No text found in this PDF', 'It looks scanned. Run Searchable PDF (OCR) first.'); return; }
                window.speechSynthesis?.cancel();
                setSpeaking(false);
                setPdfName(f[0].name);
                setAudioText(text);
                onToast('success', `Loaded ${ex.pages.length} page(s) for speech playback`);
              })}
              compact={!!audioText}
              accept=".pdf,application/pdf"
              title={pdfName ? `Loaded: ${pdfName}` : 'Drop a PDF to listen aloud'}
              subtitle="Uses your browser’s built-in SpeechSynthesis engine (100% private)"
            />
            {audioText && (
              <div className="panel p-5 space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    onClick={() => {
                      if (!window.speechSynthesis) { onToast('error', 'This browser cannot read text aloud'); return; }
                      window.speechSynthesis.cancel();
                      // Browsers stop silently in the middle of long texts, so queue short pieces
                      const parts = audioText.match(/[^.!?।\n]{1,200}(?:[.!?।\n]+|(?=\s)|$)|\S{1,200}/g) ?? [audioText];
                      parts.filter((t) => t.trim()).forEach((part, i, all) => {
                        const u = new SpeechSynthesisUtterance(part);
                        u.rate = rate;
                        if (i === all.length - 1) u.onend = () => setSpeaking(false);
                        u.onerror = (ev) => { if (ev.error !== 'canceled' && ev.error !== 'interrupted') setSpeaking(false); };
                        window.speechSynthesis.speak(u);
                      });
                      setSpeaking(true);
                    }}
                    className="btn-primary text-xs"
                  >
                    <Play className="h-3.5 w-3.5" /> Read Aloud
                  </button>
                  <button onClick={() => { window.speechSynthesis?.cancel(); setSpeaking(false); }} className="btn-secondary text-xs">
                    <Square className="h-3.5 w-3.5" /> Stop
                  </button>
                  <label className="text-xs text-ink-secondary flex items-center gap-2">
                    Speed: <strong>{rate.toFixed(1)}×</strong>
                    <input type="range" min={0.6} max={2} step={0.1} value={rate} onChange={(e) => setRate(parseFloat(e.target.value))} className="accent-[#0f766e]" />
                  </label>
                  {speaking && <span className="text-xs text-accent font-medium animate-pulse">Speaking…</span>}
                </div>
                <textarea readOnly value={audioText} rows={10} className="input-field w-full text-xs" />
              </div>
            )}
          </div>
        )}

        {/* AUDIO TO PDF */}
        {tool.id === 'audio-to-pdf' && (
          <div className="panel p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <button onClick={toggleMic} className={recording ? 'btn-secondary border-rose-500 text-rose-500 text-xs' : 'btn-primary text-xs'}>
                {recording ? <><MicOff className="h-4 w-4" /> Stop Dictation</> : <><Mic className="h-4 w-4" /> Start Live Dictation</>}
              </button>
              <button
                onClick={() => void run('Could not create PDF', async () => {
                  if (!transcript.trim()) { onToast('warning', 'Dictate or enter text first'); return; }
                  const out = await plainTextToPdf(transcript, 'Audio Transcript');
                  downloadBytes(out, 'audio_transcript.pdf', 'application/pdf');
                  onToast('success', 'Saved transcript PDF!');
                })}
                className="btn-secondary text-xs"
              >
                <Download className="h-3.5 w-3.5" /> Export Transcript to PDF
              </button>
              {recording && <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-500"><CheckCircle2 className="h-3.5 w-3.5 animate-pulse" /> Listening…</span>}
            </div>
            <textarea value={transcript} onChange={(e) => setTranscript(e.target.value)} rows={10} placeholder="Click Start Live Dictation (Chrome/Edge) or paste your audio transcript here, then export to PDF…" className="input-field w-full text-sm" />
          </div>
        )}

        {/* BATCH IMAGE COMPRESSOR */}
        {tool.id === 'image-compressor' && (
          <div className="space-y-4">
            <DropZone
              onFiles={(files) => void run('Could not add images', async () => {
                const results = await Promise.allSettled(
                  files.map(async (f) => {
                    const dataUrl = await fileToDataUrl(f);
                    const img = await loadImage(dataUrl, f.name);
                    return { id: uid('ic'), name: f.name, dataUrl, origSize: f.size, width: img.naturalWidth, height: img.naturalHeight };
                  }),
                );
                const loaded = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
                const broken = files.filter((_, i) => results[i].status === 'rejected').map((f) => f.name);
                setImgQueue((prev) => [...prev, ...loaded]);
                setImgResults([]);
                if (loaded.length) onToast('success', `Added ${loaded.length} image(s)`);
                if (broken.length) onToast('error', `Could not read ${broken.length} file(s)`, broken.join(', '));
              })}
              multiple
              compact={imgQueue.length > 0}
              accept="image/*"
              title={imgQueue.length ? `Add more images (${imgQueue.length} queued)` : 'Drop PNG, JPG, or WebP images to compress'}
              subtitle="Bulk resize, convert format, download ZIP, or turn directly into a PDF"
            />

            {imgQueue.length > 0 && (
              <div className="panel p-5 space-y-4">
                <div className="grid gap-4 sm:grid-cols-3 text-xs">
                  <div>
                    <label className="label-sm mb-1.5 block">Output Format</label>
                    <div className="grid grid-cols-3 gap-1">
                      {([['image/webp', 'WebP'], ['image/jpeg', 'JPEG'], ['image/png', 'PNG']] as const).map(([m, label]) => (
                        <button key={m} onClick={() => { setImgFormat(m); setImgResults([]); }} className={`rounded-lg border px-2 py-1.5 font-medium ${imgFormat === m ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-canvas'}`}>{label}</button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="label-sm mb-1.5 block">Max Width</label>
                    <select value={imgMaxWidth} onChange={(e) => { setImgMaxWidth(parseInt(e.target.value, 10)); setImgResults([]); }} className="input-field w-full py-1.5 text-xs">
                      <option value={0}>Keep original size</option>
                      <option value={1920}>1920 px (Full HD)</option>
                      <option value={1600}>1600 px</option>
                      <option value={1280}>1280 px (Web)</option>
                      <option value={800}>800 px (Email)</option>
                    </select>
                  </div>
                  <div>
                    <label className="label-sm mb-1.5 block">Quality ({imgFormat === 'image/png' ? 'Lossless' : `${Math.round(imgQuality * 100)}%`})</label>
                    <input type="range" min={0.3} max={0.95} step={0.05} disabled={imgFormat === 'image/png'} value={imgQuality} onChange={(e) => { setImgQuality(parseFloat(e.target.value)); setImgResults([]); }} className="w-full accent-[#0f766e]" />
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => void run('Compression failed', async () => {
                        const ext = imgFormat === 'image/webp' ? 'webp' : imgFormat === 'image/jpeg' ? 'jpg' : 'png';
                        const out = [];
                        const names = new Set<string>();
                        for (const item of imgQueue) {
                          const img = await loadImage(item.dataUrl, item.name);
                          // SVG files may have no size of their own
                          const natW = img.naturalWidth || 800;
                          const natH = img.naturalHeight || 600;
                          const scale = imgMaxWidth > 0 ? Math.min(1, imgMaxWidth / natW) : 1;
                          const c = document.createElement('canvas');
                          c.width = Math.max(1, Math.round(natW * scale));
                          c.height = Math.max(1, Math.round(natH * scale));
                          const ctx = c.getContext('2d')!;
                          if (imgFormat === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
                          ctx.drawImage(img, 0, 0, c.width, c.height);
                          const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error(`Could not convert ${item.name}.`))), imgFormat, imgFormat === 'image/png' ? undefined : imgQuality));
                          out.push({
                            name: uniqueName(names, `${stripExtension(item.name)}.${ext}`),
                            origSize: item.origSize,
                            newSize: blob.size,
                            dataUrl: c.toDataURL(imgFormat, imgFormat === 'image/png' ? undefined : imgQuality),
                            bytes: new Uint8Array(await blob.arrayBuffer()),
                            width: c.width,
                            height: c.height,
                          });
                        }
                        setImgResults(out);
                        const savedPct = Math.round(((out.reduce((s, r) => s + r.origSize, 0) - out.reduce((s, r) => s + r.newSize, 0)) / Math.max(1, out.reduce((s, r) => s + r.origSize, 0))) * 100);
                        onToast('success', `Compressed ${out.length} image(s)`, savedPct > 0 ? `Saved ${savedPct}% overall` : 'Optimized output ready');
                    })}
                    disabled={busy}
                    className="btn-primary text-xs"
                  >
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} Compress {imgQueue.length} Image(s)
                  </button>
                  <button onClick={() => { setImgQueue([]); setImgResults([]); }} className="btn-ghost text-xs">Clear</button>
                </div>

                {imgResults.length > 0 && (
                  <div className="space-y-3 border-t border-line pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span>
                        Total: <strong>{formatBytes(imgResults.reduce((s, r) => s + r.origSize, 0))}</strong> →{' '}
                        <strong className="text-accent">{formatBytes(imgResults.reduce((s, r) => s + r.newSize, 0))}</strong>
                      </span>
                      <div className="flex gap-2">
                        <button
                          onClick={() => void run('Could not create ZIP', async () => {
                            const zip = await bundleFilesToZip(imgResults.map((r) => ({ name: r.name, bytes: r.bytes })));
                            downloadBlob(zip, 'compressed_images.zip');
                          })}
                          className="btn-secondary py-1.5 text-xs"
                        >
                          Download ZIP
                        </button>
                        <button
                          onClick={() => void run('Could not create PDF', async () => {
                            const pdfBytes = await imagesToPdf(
                              imgResults.map((r) => ({ id: uid('im'), name: r.name, dataUrl: r.dataUrl, width: r.width, height: r.height, rotation: 0, size: r.newSize })),
                              { pageSize: 'a4', orientation: 'auto', marginPt: 18, fitMode: 'contain', quality: 0.88 },
                            );
                            onOpenPdfInEditor(pdfBytes, 'compressed_images.pdf');
                          })}
                          className="btn-primary py-1.5 text-xs"
                        >
                          Turn into PDF
                        </button>
                      </div>
                    </div>
                    <div className="divide-y divide-line rounded-lg border border-line bg-canvas text-xs">
                      {imgResults.map((r) => (
                        <div key={r.name} className="flex items-center justify-between gap-3 px-3 py-2">
                          <span className="truncate font-medium text-ink">{r.name} ({r.width}×{r.height})</span>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="text-ink-muted">{formatBytes(r.origSize)} → <strong className="text-accent">{formatBytes(r.newSize)}</strong></span>
                            <button onClick={() => downloadBytes(r.bytes, r.name, imgFormat)} className="text-accent hover:underline">Save</button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
