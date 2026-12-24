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
}

export interface SheetData {
  name: string;
  rows: string[][];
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
