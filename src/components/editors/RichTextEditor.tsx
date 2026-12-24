import React, { useEffect, useRef, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import TextStyle from '@tiptap/extension-text-style';
import Color from '@tiptap/extension-color';
import Highlight from '@tiptap/extension-highlight';
import Link from '@tiptap/extension-link';
import ImageExt from '@tiptap/extension-image';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableHeader from '@tiptap/extension-table-header';
import TableCell from '@tiptap/extension-table-cell';
import Placeholder from '@tiptap/extension-placeholder';
import {
  Undo2,
  Redo2,
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  List,
  ListOrdered,
  Quote,
  Code,
  Link as LinkIcon,
  ImagePlus,
  Table as TableIcon,
  Highlighter,
  Minus,
  Download,
  FileDown,
  FileText,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import type { OpenDocument } from '../../types';
import {
  exportHtmlToDocx,
  exportHtmlToPdf,
  exportStandaloneHtml,
} from '../../lib/officeEngine';
import { countWords, downloadBytes, downloadText, stripExtension } from '../../lib/format';

interface RichTextEditorProps {
  doc: OpenDocument;
  onChange: (patch: Partial<OpenDocument>) => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, desc?: string) => void;
}

export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  doc,
  onChange,
  onToast,
}) => {
  const [exporting, setExporting] = useState<string | null>(null);
  const [wordCount, setWordCount] = useState(0);
  const [charCount, setCharCount] = useState(0);
  const imgInputRef = useRef<HTMLInputElement>(null);
  const lastDocIdRef = useRef<string>(doc.id);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4] },
      }),
      Underline,
      TextStyle,
      Color,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Link.configure({
        openOnClick: false,
        autolink: true,
        HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' },
      }),
      ImageExt.configure({ allowBase64: true }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      Placeholder.configure({ placeholder: 'Start writing your document…' }),
    ],
    content: doc.html || '<p></p>',
    editorProps: {
      attributes: {
        class: 'doc-prose min-h-[760px] focus:outline-none',
      },
    },
    onUpdate: ({ editor: ed }) => {
      const html = ed.getHTML();
      const plain = ed.getText();
      setWordCount(countWords(plain));
      setCharCount(plain.length);
      onChange({ html, dirty: true, updatedAt: Date.now() });
    },
  });

  useEffect(() => {
    if (editor && lastDocIdRef.current !== doc.id) {
      lastDocIdRef.current = doc.id;
      editor.commands.setContent(doc.html || '<p></p>', false);
    }
    if (editor) {
      const plain = editor.getText();
      setWordCount(countWords(plain));
      setCharCount(plain.length);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.id, editor]);

  if (!editor) return null;

  const baseName = stripExtension(doc.name);

  const handleSetLink = () => {
    const prev = editor.getAttributes('link').href as string | undefined;
    const url = window.prompt('Enter URL (leave empty to remove link):', prev || 'https://');
    if (url === null) return;
    if (url.trim() === '') {
      editor.chain().focus().unsetLink().run();
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: url.trim() }).run();
  };

  const handleInsertImage = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const src = reader.result as string;
      editor.chain().focus().setImage({ src }).run();
    };
    reader.readAsDataURL(file);
  };

  const handleExportDocx = async () => {
    setExporting('docx');
    try {
      const bytes = await exportHtmlToDocx(editor.getHTML(), baseName);
      downloadBytes(
        bytes,
        `${baseName}.docx`,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      );
      onChange({ dirty: false, bytes, originalSize: bytes.byteLength });
      onToast('success', 'Saved DOCX', `${baseName}.docx`);
    } catch (e) {
      onToast('error', 'Failed to export DOCX', (e as Error).message);
    } finally {
      setExporting(null);
    }
  };

  const handleExportPdf = async () => {
    setExporting('pdf');
    try {
      const bytes = await exportHtmlToPdf(editor.getHTML(), baseName);
      downloadBytes(bytes, `${baseName}.pdf`, 'application/pdf');
      onToast('success', 'Exported PDF', `${baseName}.pdf`);
    } catch (e) {
      onToast('error', 'PDF export failed', (e as Error).message);
    } finally {
      setExporting(null);
    }
  };

  const currentHeading = editor.isActive('heading', { level: 1 })
    ? '1'
    : editor.isActive('heading', { level: 2 })
      ? '2'
      : editor.isActive('heading', { level: 3 })
        ? '3'
        : editor.isActive('heading', { level: 4 })
          ? '4'
          : '0';

  const inTable = editor.isActive('table');

  return (
    <div className="flex h-full flex-col">
      {/* Formatting & Export Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-0.5">
          <button
            onClick={() => editor.chain().focus().undo().run()}
            disabled={!editor.can().undo()}
            className="toolbar-btn"
            title="Undo (Ctrl+Z)"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            onClick={() => editor.chain().focus().redo().run()}
            disabled={!editor.can().redo()}
            className="toolbar-btn"
            title="Redo (Ctrl+Y)"
          >
            <Redo2 className="h-4 w-4" />
          </button>

          <span className="mx-1 h-4 w-px bg-line" />

          <select
            value={currentHeading}
            onChange={(e) => {
              const v = parseInt(e.target.value, 10);
              if (v === 0) editor.chain().focus().setParagraph().run();
              else editor.chain().focus().toggleHeading({ level: v as 1 | 2 | 3 | 4 }).run();
            }}
            className="h-8 rounded-md border border-line bg-canvas px-2 text-xs font-medium text-ink focus:border-accent focus:outline-none"
            aria-label="Text style"
          >
            <option value="0">Normal</option>
            <option value="1">Heading 1</option>
            <option value="2">Heading 2</option>
            <option value="3">Heading 3</option>
            <option value="4">Heading 4</option>
          </select>

          <span className="mx-1 h-4 w-px bg-line" />

          <button
            onClick={() => editor.chain().focus().toggleBold().run()}
            className={`toolbar-btn ${editor.isActive('bold') ? 'toolbar-btn-active' : ''}`}
            title="Bold (Ctrl+B)"
          >
            <Bold className="h-4 w-4" />
          </button>
          <button
            onClick={() => editor.chain().focus().toggleItalic().run()}
            className={`toolbar-btn ${editor.isActive('italic') ? 'toolbar-btn-active' : ''}`}
            title="Italic (Ctrl+I)"
          >
            <Italic className="h-4 w-4" />
          </button>
          <button
            onClick={() => editor.chain().focus().toggleUnderline().run()}
            className={`toolbar-btn ${editor.isActive('underline') ? 'toolbar-btn-active' : ''}`}
            title="Underline (Ctrl+U)"
          >
            <UnderlineIcon className="h-4 w-4" />
          </button>
          <button
            onClick={() => editor.chain().focus().toggleStrike().run()}
            className={`toolbar-btn ${editor.isActive('strike') ? 'toolbar-btn-active' : ''}`}
            title="Strikethrough"
          >
            <Strikethrough className="h-4 w-4" />
          </button>

          <label className="toolbar-btn cursor-pointer" title="Text color">
            <span className="text-xs font-bold underline decoration-2" style={{ textDecorationColor: editor.getAttributes('textStyle').color || '#0f766e' }}>
              A
            </span>
            <input
              type="color"
              className="sr-only"
              onChange={(e) => editor.chain().focus().setColor(e.target.value).run()}
            />
          </label>
          <button
            onClick={() => editor.chain().focus().toggleHighlight({ color: '#fef08a' }).run()}
            className={`toolbar-btn ${editor.isActive('highlight') ? 'toolbar-btn-active' : ''}`}
            title="Highlight"
          >
            <Highlighter className="h-4 w-4" />
          </button>

          <span className="mx-1 h-4 w-px bg-line" />

          <button
            onClick={() => editor.chain().focus().setTextAlign('left').run()}
            className={`toolbar-btn ${editor.isActive({ textAlign: 'left' }) ? 'toolbar-btn-active' : ''}`}
            title="Align left"
          >
            <AlignLeft className="h-4 w-4" />
          </button>
          <button
            onClick={() => editor.chain().focus().setTextAlign('center').run()}
            className={`toolbar-btn ${editor.isActive({ textAlign: 'center' }) ? 'toolbar-btn-active' : ''}`}
            title="Align center"
          >
            <AlignCenter className="h-4 w-4" />
          </button>
          <button
            onClick={() => editor.chain().focus().setTextAlign('right').run()}
            className={`toolbar-btn ${editor.isActive({ textAlign: 'right' }) ? 'toolbar-btn-active' : ''}`}
            title="Align right"
          >
            <AlignRight className="h-4 w-4" />
          </button>
          <button
            onClick={() => editor.chain().focus().setTextAlign('justify').run()}
            className={`toolbar-btn ${editor.isActive({ textAlign: 'justify' }) ? 'toolbar-btn-active' : ''}`}
            title="Justify"
          >
            <AlignJustify className="h-4 w-4" />
          </button>

          <span className="mx-1 h-4 w-px bg-line" />

          <button
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            className={`toolbar-btn ${editor.isActive('bulletList') ? 'toolbar-btn-active' : ''}`}
            title="Bullet list"
          >
            <List className="h-4 w-4" />
          </button>
          <button
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
            className={`toolbar-btn ${editor.isActive('orderedList') ? 'toolbar-btn-active' : ''}`}
            title="Numbered list"
          >
            <ListOrdered className="h-4 w-4" />
          </button>
          <button
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
            className={`toolbar-btn ${editor.isActive('blockquote') ? 'toolbar-btn-active' : ''}`}
            title="Blockquote"
          >
            <Quote className="h-4 w-4" />
          </button>
          <button
            onClick={() => editor.chain().focus().toggleCodeBlock().run()}
            className={`toolbar-btn ${editor.isActive('codeBlock') ? 'toolbar-btn-active' : ''}`}
            title="Code block"
          >
            <Code className="h-4 w-4" />
          </button>
          <button
            onClick={() => editor.chain().focus().setHorizontalRule().run()}
            className="toolbar-btn"
            title="Horizontal divider"
          >
            <Minus className="h-4 w-4" />
          </button>

          <span className="mx-1 h-4 w-px bg-line" />

          <button
            onClick={handleSetLink}
            className={`toolbar-btn ${editor.isActive('link') ? 'toolbar-btn-active' : ''}`}
            title="Insert link"
          >
            <LinkIcon className="h-4 w-4" />
          </button>
          <button
            onClick={() => imgInputRef.current?.click()}
            className="toolbar-btn"
            title="Insert image"
          >
            <ImagePlus className="h-4 w-4" />
          </button>
          <input
            ref={imgInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleInsertImage(f);
              e.target.value = '';
            }}
          />
          <button
            onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
            className="toolbar-btn"
            title="Insert 3×3 table"
          >
            <TableIcon className="h-4 w-4" />
          </button>
        </div>

        {/* Export actions */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => {
              downloadText(exportStandaloneHtml(editor.getHTML(), baseName), `${baseName}.html`, 'text/html;charset=utf-8');
              onToast('success', 'Exported HTML');
            }}
            className="btn-secondary py-1.5 px-2.5 text-xs"
          >
            <FileText className="h-3.5 w-3.5" /> .html
          </button>
          <button
            onClick={() => {
              downloadText(editor.getText(), `${baseName}.txt`, 'text/plain;charset=utf-8');
              onToast('success', 'Exported TXT');
            }}
            className="btn-secondary py-1.5 px-2.5 text-xs"
          >
            .txt
          </button>
          <button
            onClick={() => void handleExportDocx()}
            disabled={!!exporting}
            className="btn-secondary py-1.5 px-2.5 text-xs"
          >
            {exporting === 'docx' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            Save .docx
          </button>
          <button
            onClick={() => void handleExportPdf()}
            disabled={!!exporting}
            className="btn-primary py-1.5 px-2.5 text-xs"
          >
            {exporting === 'pdf' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
            Export PDF
          </button>
        </div>
      </div>

      {/* Contextual Table Bar */}
      {inTable && (
        <div className="no-print flex flex-wrap items-center gap-1.5 border-b border-line bg-accent-soft/50 px-3 py-1 text-xs">
          <span className="font-semibold text-accent mr-1">Table:</span>
          <button onClick={() => editor.chain().focus().addRowAfter().run()} className="inline-flex items-center gap-1 rounded px-2 py-0.5 hover:bg-surface">
            <Plus className="h-3 w-3" /> Row
          </button>
          <button onClick={() => editor.chain().focus().addColumnAfter().run()} className="inline-flex items-center gap-1 rounded px-2 py-0.5 hover:bg-surface">
            <Plus className="h-3 w-3" /> Column
          </button>
          <button onClick={() => editor.chain().focus().deleteRow().run()} className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-rose-600 hover:bg-surface">
            <Trash2 className="h-3 w-3" /> Row
          </button>
          <button onClick={() => editor.chain().focus().deleteColumn().run()} className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-rose-600 hover:bg-surface">
            <Trash2 className="h-3 w-3" /> Column
          </button>
          <button onClick={() => editor.chain().focus().deleteTable().run()} className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-rose-600 hover:bg-surface">
            Delete table
          </button>
        </div>
      )}

      {/* Paper Sheet Canvas */}
      <div className="flex-1 overflow-y-auto bg-canvas canvas-dots px-4 py-8 sm:px-8">
        <div className="mx-auto max-w-[816px] rounded-xl border border-line bg-white px-8 py-12 shadow-paper sm:px-14 sm:py-16">
          <EditorContent editor={editor} />
        </div>
      </div>

      {/* Status Bar */}
      <div className="no-print flex items-center justify-between border-t border-line bg-surface px-4 py-1 text-[11px] text-ink-muted">
        <span>
          {wordCount} word{wordCount === 1 ? '' : 's'} · {charCount} characters
        </span>
        <span>Rich-Text Paper Mode · Exports real .docx &amp; PDF</span>
      </div>
    </div>
  );
};
