import React from 'react';
import { ShieldCheck, Cpu, HardDrive, ArrowLeft, Keyboard } from 'lucide-react';

export const AboutView: React.FC<{ onBack: () => void; toolCount: number }> = ({ onBack, toolCount }) => (
  <div className="mx-auto max-w-4xl px-4 py-8 sm:px-8 pb-24 space-y-6">
    <button onClick={onBack} className="btn-ghost -ml-2 text-xs">
      <ArrowLeft className="h-3.5 w-3.5" /> Back to Dashboard
    </button>
    <div>
      <h1 className="font-serif text-3xl font-medium text-ink">About OpenFolio</h1>
      <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
        OpenFolio is a free, MIT-licensed open-source document &amp; PDF workspace featuring{' '}
        <strong className="text-ink">{toolCount} local tools</strong> with zero watermarks, zero sign-ups, and zero server uploads.
      </p>
    </div>
    <div className="grid gap-4 sm:grid-cols-3">
      <div className="panel p-4">
        <ShieldCheck className="h-5 w-5 text-accent" />
        <h3 className="mt-2 text-sm font-semibold text-ink">100% Private</h3>
        <p className="mt-1 text-xs text-ink-secondary">Every file stays inside browser memory or your local IndexedDB recent history.</p>
      </div>
      <div className="panel p-4">
        <Cpu className="h-5 w-5 text-accent" />
        <h3 className="mt-2 text-sm font-semibold text-ink">Real Client Engines</h3>
        <p className="mt-1 text-xs text-ink-secondary">pdf-lib, pdf.js, Tesseract.js OCR, TipTap, mammoth, docx, SheetJS, JSZip &amp; WebRTC.</p>
      </div>
      <div className="panel p-4">
        <HardDrive className="h-5 w-5 text-accent" />
        <h3 className="mt-2 text-sm font-semibold text-ink">Offline Ready</h3>
        <p className="mt-1 text-xs text-ink-secondary">No cloud lock-in, no daily quotas, and no artificial file caps or watermarks.</p>
      </div>
    </div>
    <div className="panel p-5 space-y-2 text-xs text-ink-secondary leading-relaxed">
      <h3 className="text-sm font-semibold text-ink">Format &amp; Feature Honesty</h3>
      <ul className="list-disc pl-5 space-y-1">
        <li><strong className="text-ink">PDF Editing:</strong> Annotations, highlights, shapes, text boxes (with optional whiteout), signatures, and page reordering/rotation are flattened into a real PDF on save.</li>
        <li><strong className="text-ink">Redaction:</strong> Uses true raster burn-in so underlying text cannot be copied or recovered.</li>
        <li><strong className="text-ink">OCR:</strong> Downloads Tesseract language data (~4–15 MB) on first run; your documents never leave the browser.</li>
        <li><strong className="text-ink">ODT / PPTX / legacy .doc:</strong> Open in editable content mode rather than exact pixel-for-pixel Office layout.</li>
      </ul>
    </div>
  </div>
);

export const ShortcutsView: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const groups = [
    {
      title: 'Global Navigation',
      items: [
        { keys: ['Ctrl', 'K'], label: 'Open Command Palette (search all tools)' },
        { keys: ['Ctrl', 'O'], label: 'Open any local file directly in the editor' },
        { keys: ['Esc'], label: 'Close active dialog or command palette' },
      ],
    },
    {
      title: 'PDF Viewer & Annotator',
      items: [
        { keys: ['Ctrl', 'Z'], label: 'Undo annotations, page moves, rotations and deletions' },
        { keys: ['Ctrl', 'Y'], label: 'Redo' },
        { keys: ['Delete'], label: 'Remove selected annotation' },
        { keys: ['Double-Click'], label: 'Edit placed text box or sticky note inline' },
      ],
    },
    {
      title: 'Document & Spreadsheet Editors',
      items: [
        { keys: ['Ctrl', 'B / I / U'], label: 'Bold, Italic, Underline in rich-text editor' },
        { keys: ['Double-Click Tab'], label: 'Rename spreadsheet worksheet tab' },
        { keys: ['=SUM(B2:E2)'], label: 'Live formulas: SUM, AVERAGE, MIN, MAX, COUNT, ROUND, IF and more' },
      ],
    },
    {
      title: 'Tips & Drag-and-Drop',
      items: [
        { keys: ['Drop Anywhere'], label: 'Drag any file onto the window to open it instantly' },
        { keys: ['Drop Images'], label: 'Drop multiple images on Dashboard to launch Images → PDF' },
        { keys: ['Chain Tools'], label: 'Use "Send to…" after PDF tools to run another step with zero re-upload' },
      ],
    },
  ];

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-8 pb-24 space-y-6">
      <button onClick={onBack} className="btn-ghost -ml-2 text-xs">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to Dashboard
      </button>
      <div>
        <div className="flex items-center gap-2 text-accent text-xs font-semibold uppercase tracking-wider">
          <Keyboard className="h-4 w-4" /> Reference
        </div>
        <h1 className="mt-1 font-serif text-3xl font-medium text-ink">Keyboard Shortcuts &amp; Tips</h1>
        <p className="mt-1 text-sm text-ink-secondary">Work faster across PDF, Word, Spreadsheet, Markdown, and Image tools.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {groups.map((g) => (
          <div key={g.title} className="panel p-5 space-y-3">
            <h2 className="text-sm font-semibold text-ink">{g.title}</h2>
            <div className="space-y-2.5">
              {g.items.map((it) => (
                <div key={it.label} className="flex items-center justify-between gap-3 text-xs">
                  <span className="text-ink-secondary">{it.label}</span>
                  <div className="flex shrink-0 items-center gap-1">
                    {it.keys.map((k) => (
                      <kbd key={k} className="rounded border border-line bg-canvas px-1.5 py-0.5 text-[10px] font-semibold text-ink">
                        {k}
                      </kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
