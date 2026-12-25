export type AppView =
  | 'home'
  | 'recent'
  | 'starred'
  | 'img-to-pdf'
  | 'pdf-to-img'
  | 'compress'
  | 'merge'
  | 'editor'
  | 'tool'
  | 'shortcuts'
  | 'about';

export type DocKind =
  | 'pdf'
  | 'docx'
  | 'odt'
  | 'spreadsheet'
  | 'pptx'
  | 'markdown'
  | 'html'
  | 'text'
  | 'image';

export interface OpenDocument {
  id: string;
  name: string;
  kind: DocKind;
  originalSize: number;
  mimeType: string;
  /** Raw bytes when applicable (PDF, image, original file reference) */
  bytes?: Uint8Array;
  /** HTML content for rich text (.docx, .odt, new doc) */
  html?: string;
  /** Text content for markdown, html, code/text */
  text?: string;
  /** Parsed sheets for spreadsheet (.xlsx, .xls, .csv, .tsv, .ods) */
  sheets?: SheetData[];
  /** Parsed slides for .pptx */
  slides?: SlideData[];
  /** Dirty flag for unsaved changes */
  dirty: boolean;
  /** Notice shown when a format was imported in content/compatibility mode */
  notice?: string;
  /** Timestamp opened / updated */
  updatedAt: number;
  /** Optional language hint for text/code editor */
  language?: string;
  /** Optional original extension without dot */
  ext: string;
  /** Edits made in the PDF editor; the original bytes stay untouched until export */
  pdfState?: PdfEditorState;
  /** Edits made in the image editor */
  imageState?: ImageEditorState;
}

export interface PdfPageEntry {
  key: string;
  /** 0-based page in the source PDF */
  originalIndex: number;
  /** 0, 90, 180, 270 */
  addedRotation: number;
}

export interface PdfEditorSnapshot {
  pages: PdfPageEntry[];
  annotations: PdfAnnotation[];
}

export interface PdfEditorState extends PdfEditorSnapshot {
  history: PdfEditorSnapshot[];
  future: PdfEditorSnapshot[];
  activePage: number;
  zoom: number;
}

export interface ImageEditorState {
  rotation: number;
  flipH: boolean;
  flipV: boolean;
  brightness: number;
  contrast: number;
  grayscale: boolean;
  zoom: number;
  format: 'image/png' | 'image/jpeg' | 'image/webp';
  quality: number;
}

export interface SheetData {
  name: string;
  /** What the user sees and edits: text, numbers as displayed, or formulas starting with "=" */
  rows: string[][];
  /** Original typed values of an opened workbook, same shape as `rows` */
  meta?: (CellMeta | undefined)[][];
  /** Set once anything in the sheet was changed */
  edited?: boolean;
}

/** Only valid while the cell still shows `text`; after an edit just the number format is reused */
export interface CellMeta {
  text: string;
  v: string | number | boolean;
  /** Excel error code such as #N/A */
  err?: string;
  /** Number format */
  z?: string;
  /** Text that starts with "=" but is not a formula */
  literal?: boolean;
}

export interface SlideData {
  id: string;
  title: string;
  body: string;
  notes: string;
  images: string[]; // data URLs
}

export interface RecentFileMeta {
  id: string;
  name: string;
  kind: DocKind;
  ext: string;
  size: number;
  updatedAt: number;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  description?: string;
}

/** PDF annotation models — stored in normalized page coordinates (0..1) relative to displayed rotated page */
export type PdfTool =
  | 'select'
  | 'text'
  | 'draw'
  | 'highlight'
  | 'rect'
  | 'ellipse'
  | 'arrow'
  | 'note'
  | 'image';

export interface PdfAnnotationBase {
  id: string;
  pageIndex: number; // 0-based index in current page list
  color: string;
  opacity: number;
}

export interface PdfTextAnnotation extends PdfAnnotationBase {
  type: 'text';
  x: number;
  y: number;
  text: string;
  fontSize: number; // fraction of page height or pt equivalent at 612pt ref
  bold?: boolean;
  bgColor?: string;
}

export interface PdfDrawAnnotation extends PdfAnnotationBase {
  type: 'draw' | 'highlight';
  points: { x: number; y: number }[];
  strokeWidth: number; // px in 612pt-wide reference page
}

export interface PdfShapeAnnotation extends PdfAnnotationBase {
  type: 'rect' | 'ellipse' | 'arrow';
  x: number;
  y: number;
  w: number;
  h: number;
  strokeWidth: number;
  fillColor?: string;
}

export interface PdfNoteAnnotation extends PdfAnnotationBase {
  type: 'note';
  x: number;
  y: number;
  text: string;
}

export interface PdfImageAnnotation extends PdfAnnotationBase {
  type: 'image';
  x: number;
  y: number;
  w: number;
  h: number;
  dataUrl: string;
}

export type PdfAnnotation =
  | PdfTextAnnotation
  | PdfDrawAnnotation
  | PdfShapeAnnotation
  | PdfNoteAnnotation
  | PdfImageAnnotation;

export interface PdfPageSpec {
  id: string;
  sourceDocId: string;
  sourcePageIndex: number;
  rotation: number; // 0, 90, 180, 270 added rotation
  deleted?: boolean;
}
