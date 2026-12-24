import type { DocKind } from '../types';
import { getExtension } from './format';

export const SPREADSHEET_EXTS = new Set(['xlsx', 'xls', 'csv', 'tsv', 'ods']);
export const MARKDOWN_EXTS = new Set(['md', 'markdown', 'mdx']);
export const HTML_EXTS = new Set(['html', 'htm']);
export const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg', 'avif']);
export const CODE_TEXT_EXTS = new Set([
  'txt',
  'text',
  'log',
  'json',
  'xml',
  'yaml',
  'yml',
  'toml',
  'ini',
  'env',
  'cfg',
  'conf',
  'js',
  'jsx',
  'ts',
  'tsx',
  'mjs',
  'cjs',
  'css',
  'scss',
  'less',
  'py',
  'rb',
  'go',
  'rs',
  'java',
  'kt',
  'c',
  'cpp',
  'h',
  'cs',
  'php',
  'sql',
  'sh',
  'ps1',
  'bat',
  'rtf',
]);

export function detectDocKind(filename: string, mimeType = ''): DocKind {
  const ext = getExtension(filename);
  const mime = mimeType.toLowerCase();

  if (ext === 'pdf' || mime === 'application/pdf') return 'pdf';
  if (
    ext === 'docx' ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'docx';
  }
  if (ext === 'doc') return 'docx'; // we handle gracefully with honest notice if legacy binary .doc
  if (ext === 'odt' || mime === 'application/vnd.oasis.opendocument.text') return 'odt';
  if (
    ext === 'pptx' ||
    mime === 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ) {
    return 'pptx';
  }
  if (SPREADSHEET_EXTS.has(ext) || mime.includes('spreadsheet') || mime === 'text/csv') {
    return 'spreadsheet';
  }
  if (MARKDOWN_EXTS.has(ext)) return 'markdown';
  if (HTML_EXTS.has(ext) || mime === 'text/html') return 'html';
  if (IMAGE_EXTS.has(ext) || mime.startsWith('image/')) return 'image';
  if (CODE_TEXT_EXTS.has(ext) || mime.startsWith('text/') || mime === 'application/json') {
    return 'text';
  }
  // Default unknown files to text viewer so the user can still inspect them
  return 'text';
}

export function getDocKindLabel(kind: DocKind, ext?: string): string {
  switch (kind) {
    case 'pdf':
      return 'PDF';
    case 'docx':
      return ext === 'doc' ? 'DOC' : 'DOCX';
    case 'odt':
      return 'ODT';
    case 'spreadsheet':
      return (ext || 'XLSX').toUpperCase();
    case 'pptx':
      return 'PPTX';
    case 'markdown':
      return 'Markdown';
    case 'html':
      return 'HTML';
    case 'image':
      return (ext || 'IMG').toUpperCase();
    case 'text':
      return ext ? ext.toUpperCase() : 'TEXT';
  }
}

export function getDocKindBadgeColor(kind: DocKind): string {
  switch (kind) {
    case 'pdf':
      return 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20';
    case 'docx':
    case 'odt':
      return 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20';
    case 'spreadsheet':
      return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20';
    case 'pptx':
      return 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20';
    case 'markdown':
    case 'html':
      return 'bg-teal-500/10 text-teal-700 dark:text-teal-400 border-teal-500/20';
    case 'image':
      return 'bg-violet-500/10 text-violet-700 dark:text-violet-400 border-violet-500/20';
    default:
      return 'bg-stone-500/10 text-stone-700 dark:text-stone-300 border-stone-500/20';
  }
}

export const UNIVERSAL_ACCEPT = [
  '.pdf',
  '.docx',
  '.doc',
  '.odt',
  '.pptx',
  '.xlsx',
  '.xls',
  '.csv',
  '.tsv',
  '.ods',
  '.md',
  '.markdown',
  '.html',
  '.htm',
  '.txt',
  '.json',
  '.xml',
  '.yaml',
  '.yml',
  '.js',
  '.ts',
  '.tsx',
  '.jsx',
  '.css',
  '.py',
  '.sql',
  '.log',
  '.rtf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.bmp',
  '.svg',
].join(',');
