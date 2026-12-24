export type ToolCategoryId =
  | 'scan-workflow'
  | 'page-management'
  | 'edit-annotate'
  | 'create-to-pdf'
  | 'convert-other'
  | 'security-privacy'
  | 'ai-tools'
  | 'business'
  | 'collaborate';

export type ToolRunner =
  | 'core-editor'
  | 'core-img-to-pdf'
  | 'core-pdf-to-img'
  | 'core-compress'
  | 'core-merge'
  | 'generic-pdf'
  | 'ai-ocr'
  | 'creative'
  | 'business'
  | 'collab';

export interface ToolCategory {
  id: ToolCategoryId;
  label: string;
  shortLabel: string;
}

export interface ToolDefinition {
  id: string;
  title: string;
  description: string;
  category: ToolCategoryId;
  runner: ToolRunner;
  iconName: string;
  shortcuts?: string[];
  featured?: boolean;
  /** Optional accept string hint */
  accept?: string;
}

export const TOOL_CATEGORIES: ToolCategory[] = [
  { id: 'scan-workflow', label: 'Scan & Workflow', shortLabel: 'Scan & Workflow' },
  { id: 'page-management', label: 'Page Management', shortLabel: 'Page Management' },
  { id: 'edit-annotate', label: 'Edit & Annotate', shortLabel: 'Edit & Annotate' },
  { id: 'create-to-pdf', label: 'Create & Convert → PDF', shortLabel: 'Convert → PDF' },
  { id: 'convert-other', label: 'Convert → Other', shortLabel: 'Convert → Other' },
  { id: 'security-privacy', label: 'Security & Privacy', shortLabel: 'Security & Privacy' },
  { id: 'ai-tools', label: 'AI Tools', shortLabel: 'AI Tools' },
  { id: 'business', label: 'Business', shortLabel: 'Business' },
  { id: 'collaborate', label: 'Collaborate & Share', shortLabel: 'Collaborate & Share' },
];

export const ALL_TOOLS: ToolDefinition[] = [
  // === Scan & Workflow (2) ===
  {
    id: 'scan-document',
    title: 'Scan Document',
    description: 'Use your camera or photos to scan any document, enhance clarity, and export as PDF.',
    category: 'scan-workflow',
    runner: 'creative',
    iconName: 'Camera',
    featured: true,
  },
  {
    id: 'workflow-builder',
    title: 'PDF Workflow Builder',
    description: 'Upload once, chain multiple operations in sequence — compress, watermark, rotate, number.',
    category: 'scan-workflow',
    runner: 'creative',
    iconName: 'Workflow',
  },

  // === Page Management (17 — covers every tool in screenshots!) ===
  {
    id: 'merge-pdfs',
    title: 'Merge PDFs',
    description: 'Combine multiple PDFs into one document with drag & drop reordering.',
    category: 'page-management',
    runner: 'core-merge',
    iconName: 'Files',
    featured: true,
  },
  {
    id: 'alternate-mix',
    title: 'Alternate & Mix PDF',
    description: 'Interleave pages of two or more PDFs, one page from each in turn.',
    category: 'page-management',
    runner: 'generic-pdf',
    iconName: 'Layers',
  },
  {
    id: 'compress-pdf',
    title: 'Compress PDF',
    description: 'Reduce PDF file size while maintaining crisp readability — lossless or JPEG mode.',
    category: 'page-management',
    runner: 'core-compress',
    iconName: 'Minimize2',
    featured: true,
  },
  {
    id: 'why-so-big',
    title: 'Why Is My PDF So Big?',
    description: 'Analyze what takes up space — images, streams, fonts, metadata — and get optimization tips.',
    category: 'page-management',
    runner: 'generic-pdf',
    iconName: 'BarChart3',
  },
  {
    id: 'split-pdf',
    title: 'Split PDF',
    description: 'Separate a PDF into individual pages (ZIP) or extract specific page ranges.',
    category: 'page-management',
    runner: 'generic-pdf',
    iconName: 'Scissors',
    featured: true,
  },
  {
    id: 'split-by-text',
    title: 'Split PDF by Text',
    description: 'Start a new PDF at every page containing a phrase you choose.',
    category: 'page-management',
    runner: 'generic-pdf',
    iconName: 'Scissors',
  },
  {
    id: 'split-by-bookmarks',
    title: 'Split PDF by Bookmarks',
    description: 'Turn each chapter or bookmarked outline section into its own PDF file.',
    category: 'page-management',
    runner: 'generic-pdf',
    iconName: 'Bookmark',
  },
  {
    id: 'split-in-half',
    title: 'Split PDF in Half',
    description: 'Cut a PDF into two files or slice every page down the middle for book scans.',
    category: 'page-management',
    runner: 'generic-pdf',
    iconName: 'SplitSquareHorizontal',
  },
  {
    id: 'split-by-size',
    title: 'Split PDF by Size',
    description: 'Break a large PDF into parts that each stay under a chosen file size limit.',
    category: 'page-management',
    runner: 'generic-pdf',
    iconName: 'Scissors',
  },
  {
    id: 'delete-pages',
    title: 'Delete PDF Pages',
    description: 'Remove pages by clicking thumbnails or typing a range — blank pages detected for you.',
    category: 'page-management',
    runner: 'generic-pdf',
    iconName: 'Trash2',
  },
  {
    id: 'extract-pages',
    title: 'Extract PDF Pages',
    description: 'Pick specific pages visually or by range and save them as a new PDF.',
    category: 'page-management',
    runner: 'generic-pdf',
    iconName: 'FileOutput',
  },
  {
    id: 'organize-pages',
    title: 'Organize Pages',
    description: 'Rotate, delete, reorder, or rearrange PDF pages visually.',
    category: 'page-management',
    runner: 'core-merge',
    iconName: 'LayoutGrid',
  },
  {
    id: 'rotate-pdf',
    title: 'Rotate PDF',
    description: 'Rotate individual pages or the entire PDF — 90°, 180°, or 270° locally.',
    category: 'page-management',
    runner: 'generic-pdf',
    iconName: 'RotateCw',
  },
  {
    id: 'flip-pdf',
    title: 'Flip PDF',
    description: 'Mirror every page of a PDF horizontally, vertically, or both.',
    category: 'page-management',
    runner: 'generic-pdf',
    iconName: 'FlipHorizontal',
  },
  {
    id: 'n-up-pdf',
    title: 'Multiple Pages Per Sheet',
    description: 'Place 2, 4, 6, 9, or 16 PDF pages onto a single sheet to save paper.',
    category: 'page-management',
    runner: 'generic-pdf',
    iconName: 'Grid2x2',
  },
  {
    id: 'crop-resize',
    title: 'Crop & Resize',
    description: 'Crop margins or resize PDF pages to standard sizes (A4, Letter, Legal, A5).',
    category: 'page-management',
    runner: 'generic-pdf',
    iconName: 'Crop',
  },
  {
    id: 'pdf-to-zip',
    title: 'PDF to ZIP',
    description: 'Bundle one or multiple PDFs into a single compressed ZIP archive.',
    category: 'page-management',
    runner: 'generic-pdf',
    iconName: 'FileArchive',
  },

  // === Edit & Annotate (14) ===
  {
    id: 'edit-pdf',
    title: 'Edit PDF & Add Signature',
    description: 'Annotate text, highlight, draw, place shapes, stamps, and digital signatures on any PDF.',
    category: 'edit-annotate',
    runner: 'core-editor',
    iconName: 'Pencil',
    featured: true,
  },
  {
    id: 'sign-pdf',
    title: 'Sign PDF',
    description: 'Draw, type, or upload your signature and place it anywhere on your PDF.',
    category: 'edit-annotate',
    runner: 'creative',
    iconName: 'Signature',
    featured: true,
  },
  {
    id: 'pdf-to-handwriting',
    title: 'PDF to Handwriting',
    description: 'Turn PDF text into realistic handwritten-style notes on lined or blank paper.',
    category: 'edit-annotate',
    runner: 'creative',
    iconName: 'Feather',
  },
  {
    id: 'thumbmark-maker',
    title: 'Thumbmark Maker',
    description: 'Upload a thumbprint photo and extract a clean transparent PNG stamp for forms.',
    category: 'edit-annotate',
    runner: 'creative',
    iconName: 'Fingerprint',
  },
  {
    id: 'text-to-handwriting',
    title: 'Text to Handwriting',
    description: 'Type or paste text and generate realistic handwritten note pages as PDF.',
    category: 'edit-annotate',
    runner: 'creative',
    iconName: 'PenLine',
  },
  {
    id: 'handwriting-to-pdf',
    title: 'Handwriting to PDF',
    description: 'Convert handwritten page photos to typed text & searchable PDF via local OCR.',
    category: 'edit-annotate',
    runner: 'ai-ocr',
    iconName: 'ScanText',
  },
  {
    id: 'fill-form',
    title: 'Fill PDF Form',
    description: 'Fill interactive PDF form fields (text, checkboxes, dropdowns) and flatten answers.',
    category: 'edit-annotate',
    runner: 'creative',
    iconName: 'FormInput',
  },
  {
    id: 'redact-pdf',
    title: 'Redact PDF',
    description: 'Permanently black out and rasterize sensitive regions so text is unrecoverable.',
    category: 'edit-annotate',
    runner: 'creative',
    iconName: 'EyeOff',
    shortcuts: ['E', 'R'],
  },
  {
    id: 'add-watermark',
    title: 'Add Watermark',
    description: 'Protect documents with custom text or image watermarks, opacity, angle & tiling.',
    category: 'edit-annotate',
    runner: 'generic-pdf',
    iconName: 'Droplet',
  },
  {
    id: 'add-page-numbers',
    title: 'Add Page Numbers',
    description: 'Automatically stamp PDF page numbers with custom format and placement.',
    category: 'edit-annotate',
    runner: 'generic-pdf',
    iconName: 'Hash',
  },
  {
    id: 'bates-numbering',
    title: 'Bates Numbering',
    description: 'Stamp sequential Bates IDs continuously across multiple legal or production PDFs.',
    category: 'edit-annotate',
    runner: 'generic-pdf',
    iconName: 'ListOrdered',
  },
  {
    id: 'headers-footers',
    title: 'Headers & Footers',
    description: 'Add custom left, center, or right headers and footers with dates and page counts.',
    category: 'edit-annotate',
    runner: 'generic-pdf',
    iconName: 'PanelTop',
  },
  {
    id: 'flatten-pdf',
    title: 'Flatten PDF',
    description: 'Make PDFs permanently non-editable — removes active forms, annotations & scripts.',
    category: 'edit-annotate',
    runner: 'generic-pdf',
    iconName: 'Stamp',
  },
  {
    id: 'invert-colors',
    title: 'Invert PDF Colours',
    description: 'Dark mode, sepia, grayscale, or high-contrast conversion for comfortable reading.',
    category: 'edit-annotate',
    runner: 'generic-pdf',
    iconName: 'Contrast',
  },

  // === Create & Convert -> PDF (12) ===
  {
    id: 'word-to-pdf',
    title: 'Word to PDF',
    description: 'Convert .docx, .doc, or .odt documents to cleanly formatted PDFs.',
    category: 'create-to-pdf',
    runner: 'generic-pdf',
    iconName: 'FileText',
  },
  {
    id: 'images-to-pdf',
    title: 'Images to PDF',
    description: 'Convert PNG, JPG, WebP, GIF, BMP, or SVG images to PDF with batch reordering.',
    category: 'create-to-pdf',
    runner: 'core-img-to-pdf',
    iconName: 'ImagePlus',
    featured: true,
  },
  {
    id: 'txt-to-pdf',
    title: 'TXT to PDF',
    description: 'Convert plain-text files or pasted notes into PDF with crisp selectable text.',
    category: 'create-to-pdf',
    runner: 'generic-pdf',
    iconName: 'FileType',
  },
  {
    id: 'excel-to-pdf',
    title: 'Excel to PDF',
    description: 'Convert .xlsx, .xls, or .ods spreadsheets into formatted PDF tables.',
    category: 'create-to-pdf',
    runner: 'generic-pdf',
    iconName: 'Table2',
  },
  {
    id: 'pptx-to-pdf',
    title: 'PowerPoint to PDF',
    description: 'Convert .pptx presentations into clean slide-deck PDFs locally.',
    category: 'create-to-pdf',
    runner: 'generic-pdf',
    iconName: 'Presentation',
  },
  {
    id: 'html-to-pdf',
    title: 'HTML to PDF',
    description: 'Convert HTML files or pasted markup into paginated PDFs.',
    category: 'create-to-pdf',
    runner: 'generic-pdf',
    iconName: 'Code2',
  },
  {
    id: 'create-pdf',
    title: 'Create PDF',
    description: 'Write rich text with headings, formatting, tables & images and export to PDF or DOCX.',
    category: 'create-to-pdf',
    runner: 'core-editor',
    iconName: 'FilePlus2',
  },
  {
    id: 'markdown-to-pdf',
    title: 'Markdown to PDF',
    description: 'Convert Markdown (.md) files or snippets into beautifully typeset PDFs.',
    category: 'create-to-pdf',
    runner: 'generic-pdf',
    iconName: 'BookOpen',
  },
  {
    id: 'resume-builder',
    title: 'Resume Builder',
    description: 'Build a resume from 3 clean templates and export a selectable PDF or LaTeX (.tex).',
    category: 'create-to-pdf',
    runner: 'creative',
    iconName: 'Briefcase',
  },
  {
    id: 'csv-pdf',
    title: 'CSV ↔ PDF Converter',
    description: 'Convert CSV into a formatted PDF table, or extract PDF tables back into CSV.',
    category: 'create-to-pdf',
    runner: 'generic-pdf',
    iconName: 'Sheet',
  },
  {
    id: 'audio-to-pdf',
    title: 'Voice to PDF (Dictation)',
    description: 'Dictate live via browser speech recognition (Chrome/Edge) or paste transcripts to export PDF.',
    category: 'create-to-pdf',
    runner: 'creative',
    iconName: 'Mic',
  },
  {
    id: 'ebook-to-pdf',
    title: 'eBook to PDF',
    description: 'Convert EPUB, TXT, or HTML eBooks into paginated, readable PDF documents.',
    category: 'create-to-pdf',
    runner: 'generic-pdf',
    iconName: 'BookMarked',
  },

  // === Convert -> Other (11) ===
  {
    id: 'pdf-to-word',
    title: 'PDF to Word',
    description: 'Extract PDF text & headings into an editable .docx Word document locally.',
    category: 'convert-other',
    runner: 'generic-pdf',
    iconName: 'FileUp',
    featured: true,
  },
  {
    id: 'pdf-to-jpg',
    title: 'PDF to JPG / PNG / WebP',
    description: 'Render PDF pages to high-quality JPG, PNG, or WebP images (up to 600 DPI).',
    category: 'convert-other',
    runner: 'core-pdf-to-img',
    iconName: 'Images',
  },
  {
    id: 'pdf-to-tiff',
    title: 'PDF to TIFF',
    description: 'Convert every PDF page into a multi-page uncompressed TIFF image archive.',
    category: 'convert-other',
    runner: 'generic-pdf',
    iconName: 'FileImage',
  },
  {
    id: 'edit-metadata',
    title: 'Edit PDF Metadata',
    description: 'Read and rewrite Title, Author, Subject, Keywords, Creator & Producer fields.',
    category: 'convert-other',
    runner: 'generic-pdf',
    iconName: 'Tag',
  },
  {
    id: 'extract-images',
    title: 'Extract Images from PDF',
    description: 'Pull embedded raster images out of a PDF individually or download as ZIP.',
    category: 'convert-other',
    runner: 'generic-pdf',
    iconName: 'ImageDown',
  },
  {
    id: 'pdf-to-excel',
    title: 'PDF to Excel',
    description: 'Extract aligned table rows from PDFs into an editable .xlsx spreadsheet.',
    category: 'convert-other',
    runner: 'generic-pdf',
    iconName: 'Table2',
  },
  {
    id: 'pdf-to-pptx',
    title: 'PDF to PowerPoint',
    description: 'Convert PDF pages into a genuine .pptx slide deck locally.',
    category: 'convert-other',
    runner: 'generic-pdf',
    iconName: 'Presentation',
  },
  {
    id: 'extract-text',
    title: 'Extract Text',
    description: 'Copy or download clean text from any PDF page-by-page or in one file.',
    category: 'convert-other',
    runner: 'generic-pdf',
    iconName: 'Type',
  },
  {
    id: 'pdf-to-html',
    title: 'PDF to HTML',
    description: 'Export PDF as semantic HTML text or pixel-accurate self-contained HTML.',
    category: 'convert-other',
    runner: 'generic-pdf',
    iconName: 'Code',
  },
  {
    id: 'pdf-to-audio',
    title: 'PDF to Audio',
    description: 'Listen to any PDF read aloud using your browser’s built-in speech engine.',
    category: 'convert-other',
    runner: 'creative',
    iconName: 'AudioLines',
  },
  {
    id: 'pdf-to-epub',
    title: 'PDF to EPUB',
    description: 'Convert PDFs into portable .epub eBooks for any e-reader app.',
    category: 'convert-other',
    runner: 'generic-pdf',
    iconName: 'BookOpen',
  },
  {
    id: 'image-compressor',
    title: 'Batch Image Compressor',
    description: 'Resize, compress & convert PNG/JPG/WebP images in bulk — download ZIP or turn into PDF.',
    category: 'convert-other',
    runner: 'creative',
    iconName: 'ImageDown',
  },

  // === Security & Privacy (7) ===
  {
    id: 'encrypt-pdf',
    title: 'Encrypt PDF',
    description: 'Password-protect PDFs with real encryption and permission locks — zero upload.',
    category: 'security-privacy',
    runner: 'generic-pdf',
    iconName: 'Lock',
  },
  {
    id: 'remove-password',
    title: 'Remove Password',
    description: 'Decrypt a password-protected PDF using your password and save an open copy.',
    category: 'security-privacy',
    runner: 'generic-pdf',
    iconName: 'KeyRound',
  },
  {
    id: 'unlock-pdf',
    title: 'Unlock PDF',
    description: 'Remove printing, copying, and editing restrictions from a PDF you own.',
    category: 'security-privacy',
    runner: 'generic-pdf',
    iconName: 'Unlock',
  },
  {
    id: 'auto-redact-pii',
    title: 'Auto-Redact PII',
    description: 'Find & permanently black out Aadhaar, PAN, cards, SSN, emails & phone numbers.',
    category: 'security-privacy',
    runner: 'generic-pdf',
    iconName: 'ShieldAlert',
  },
  {
    id: 'redaction-checker',
    title: 'Redaction Checker',
    description: 'Check whether blacked-out areas still hide recoverable text underneath.',
    category: 'security-privacy',
    runner: 'generic-pdf',
    iconName: 'ShieldCheck',
  },
  {
    id: 'privacy-scanner',
    title: 'Privacy Risk Scanner',
    description: 'Detect Aadhaar, PAN, cards, emails, metadata leaks, JS & embedded files.',
    category: 'security-privacy',
    runner: 'generic-pdf',
    iconName: 'Shield',
  },
  {
    id: 'fingerprint-hash',
    title: 'Fingerprint Generator',
    description: 'Compute SHA-256, SHA-1, SHA-512 & MD5 cryptographic hashes to verify integrity.',
    category: 'security-privacy',
    runner: 'generic-pdf',
    iconName: 'Fingerprint',
  },

  // === AI Tools (5) ===
  {
    id: 'chat-pdf',
    title: 'Chat with PDF (AI)',
    description: 'Ask questions and get cited page answers locally (optional BYO API key).',
    category: 'ai-tools',
    runner: 'ai-ocr',
    iconName: 'MessageSquare',
  },
  {
    id: 'ai-summarizer',
    title: 'AI PDF Summarizer',
    description: 'Summarize any PDF on-device — key points, keywords & reading time with zero upload.',
    category: 'ai-tools',
    runner: 'ai-ocr',
    iconName: 'Sparkles',
  },
  {
    id: 'searchable-ocr',
    title: 'Searchable PDF (OCR)',
    description: 'Run on-device Tesseract OCR on scanned PDFs to add a selectable text layer.',
    category: 'ai-tools',
    runner: 'ai-ocr',
    iconName: 'ScanText',
  },
  {
    id: 'compare-pdfs',
    title: 'Compare PDFs',
    description: 'View two PDFs side-by-side with visual pixel diff overlay and text diff.',
    category: 'ai-tools',
    runner: 'ai-ocr',
    iconName: 'Columns2',
  },
  {
    id: 'repair-pdf',
    title: 'Repair PDF',
    description: 'Recover corrupted, truncated, or broken PDFs cleanly in the browser.',
    category: 'ai-tools',
    runner: 'generic-pdf',
    iconName: 'Wrench',
  },

  // === Business (3) ===
  {
    id: 'gst-invoice',
    title: 'GST Invoice Generator',
    description: 'Create GST Tax Invoices with CGST, SGST, IGST, HSN/SAC codes & amount in words.',
    category: 'business',
    runner: 'business',
    iconName: 'Receipt',
  },
  {
    id: 'pos-bill',
    title: 'POS Bill Generator',
    description: 'Point-of-sale billing — manage products, cart, GST & print thermal receipts.',
    category: 'business',
    runner: 'business',
    iconName: 'Calculator',
  },
  {
    id: 'gst-filing-prep',
    title: 'GST Filing Prep',
    description: 'Compress & split PDFs to meet GST portal upload size limits (SCN Reply & Appeal).',
    category: 'business',
    runner: 'business',
    iconName: 'ClipboardList',
  },

  // === Collaborate & Share (2) ===
  {
    id: 'p2p-share',
    title: 'P2P File Share',
    description: 'Send any file directly to another browser via WebRTC — zero server upload.',
    category: 'collaborate',
    runner: 'collab',
    iconName: 'Share2',
  },
  {
    id: 'collab-whiteboard',
    title: 'Collab Whiteboard',
    description: 'Real-time drawing whiteboard with optional P2P WebRTC peer sync & PDF export.',
    category: 'collaborate',
    runner: 'collab',
    iconName: 'PenTool',
  },
];

export const TOOL_MAP = new Map(ALL_TOOLS.map((t) => [t.id, t]));

export function getToolsByCategory(catId: ToolCategoryId): ToolDefinition[] {
  return ALL_TOOLS.filter((t) => t.category === catId);
}

export const FAVORITE_TOOL_IDS_KEY = 'openfolio_starred_tools_v1';

export function loadStarredToolIds(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITE_TOOL_IDS_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function saveStarredToolIds(ids: string[]): void {
  try {
    localStorage.setItem(FAVORITE_TOOL_IDS_KEY, JSON.stringify(ids));
  } catch {
    // ignore
  }
}
