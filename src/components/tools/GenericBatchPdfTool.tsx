import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Download,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Copy,
  FileEdit,
  ShieldCheck,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import type { ToolDefinition } from '../../data/toolsCatalog';
import {
  addHeadersFootersToPdf,
  addPageNumbersToPdf,
  addWatermarkToPdf,
  alternateMixPdfs,
  analyzePdfSpace,
  batesNumberPdfs,
  bundleFilesToZip,
  checkFakeRedactions,
  cropAndResizePdf,
  deleteOrExtractPages,
  detectBlankPages,
  encryptPdfWithPassword,
  epubBytesToHtml,
  extractEmbeddedImagesFromPdf,
  extractFullPdfText,
  findPiiInPdf,
  flattenPdfDoc,
  flipPdfPages,
  pdfToCsvString,
  pdfToEpubBytes,
  pdfToExcelXlsx,
  pdfToHtmlDocument,
  pdfToPptxBytes,
  pdfToTiffBytes,
  pdfToWordDocx,
  permanentlyRedactBoxes,
  plainTextToPdf,
  readPdfMetadata,
  removePasswordFromPdf,
  repairPdfBytes,
  rotatePdfAll,
  scanPrivacyRisks,
  splitPdfByBookmarks,
  splitPdfBySize,
  splitPdfByText,
  splitPdfInHalf,
  splitPdfToIndividualZip,
  transformPdfColours,
  writePdfMetadata,
  createNUpPdf,
  type PdfMetadataInfo,
  type PdfSpaceReport,
  type PiiFinding,
  type PrivacyScanReport,
} from '../../lib/pdfAdvanced';
import { computeFileHashes, type FileHashes } from '../../lib/cryptoAndDiff';
import {
  exportHtmlToPdf,
  parseDocxToHtml,
  parseOdtToHtml,
  parsePptxToSlides,
  parseSpreadsheet,
  rowsToHtmlTable,
} from '../../lib/officeEngine';
import { displayRows } from '../../lib/formula';
import { downloadBlob, downloadBytes, downloadText, escapeHtml, fileToUint8Array, formatBytes, stripExtension } from '../../lib/format';
import { DropZone } from '../ui/DropZone';
import { ToolIcon } from './ToolIcon';

interface GenericBatchPdfToolProps {
  tool: ToolDefinition;
  initialPdf?: { bytes: Uint8Array; name: string } | null;
  onConsumeInitialPdf?: () => void;
  onBack: () => void;
  onOpenPdfInEditor: (bytes: Uint8Array, name: string) => void;
  onChainPdf: (bytes: Uint8Array, name: string, targetToolId: string) => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, desc?: string) => void;
}

const MULTI_FILE_TOOLS = new Set(['alternate-mix', 'pdf-to-zip', 'bates-numbering']);

const ScannedPagesNotice: React.FC<{ pages: number[] }> = ({ pages }) => (
  <p className="flex items-start gap-1.5 text-xs text-amber-600 dark:text-amber-400">
    <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
    Page{pages.length > 1 ? 's' : ''} {pages.join(', ')} contain{pages.length > 1 ? '' : 's'} no selectable text (blank or scanned) and could not be checked. Review them yourself and use Redact PDF where needed.
  </p>
);

export const GenericBatchPdfTool: React.FC<GenericBatchPdfToolProps> = ({
  tool,
  initialPdf,
  onConsumeInitialPdf,
  onBack,
  onOpenPdfInEditor,
  onChainPdf,
  onToast,
}) => {
  const [files, setFiles] = useState<{ name: string; bytes: Uint8Array; file: File }[]>([]);
  const [busy, setBusy] = useState(false);

  // Generic option states
  const [rangeStr, setRangeStr] = useState('');
  const [splitPhrase, setSplitPhrase] = useState('Chapter');
  const [splitHalfMode, setSplitHalfMode] = useState<'pages' | 'slice-vertical' | 'slice-horizontal'>('slice-vertical');
  const [maxSizeMb, setMaxSizeMb] = useState(2);
  const [reverseSecond, setReverseSecond] = useState(false);
  const [rotateAngle, setRotateAngle] = useState(90);
  const [flipH, setFlipH] = useState(true);
  const [flipV, setFlipV] = useState(false);
  const [nUp, setNUp] = useState<2 | 4 | 6 | 9 | 16>(4);
  const [cropMargin, setCropMargin] = useState(24);
  const [targetSize, setTargetSize] = useState<'keep' | 'a4' | 'letter' | 'legal' | 'a5'>('a4');

  // Watermark / numbers / bates / headers
  const [wmText, setWmText] = useState('CONFIDENTIAL');
  const [wmOpacity, setWmOpacity] = useState(0.25);
  const [wmAngle, setWmAngle] = useState(40);
  const [wmSize, setWmSize] = useState(44);
  const [wmColor, setWmColor] = useState('#dc2626');
  const [wmTile, setWmTile] = useState(false);

  const [pnFormat, setPnFormat] = useState<'n' | 'n-of-t' | 'dash'>('n-of-t');
  const [pnPos, setPnPos] = useState<'bottom-center' | 'bottom-right' | 'bottom-left' | 'top-right' | 'top-center'>('bottom-center');
  const [pnStart, setPnStart] = useState(1);
  const [pnSkipFirst, setPnSkipFirst] = useState(false);

  const [batesPrefix, setBatesPrefix] = useState('DOC-');
  const [batesSuffix, setBatesSuffix] = useState('');
  const [batesStart, setBatesStart] = useState(1);
  const [batesDigits, setBatesDigits] = useState(6);

  const [hf, setHf] = useState({ hLeft: '', hCenter: '{filename}', hRight: '{date}', fLeft: 'Confidential', fCenter: '', fRight: 'Page {page} of {total}', fontSize: 9 });
  const [flattenRaster, setFlattenRaster] = useState(false);
  const [colourPreset, setColourPreset] = useState<'invert' | 'sepia' | 'grayscale' | 'high-contrast'>('invert');
  const [htmlMode, setHtmlMode] = useState<'semantic' | 'exact'>('semantic');
  const [csvDir, setCsvDir] = useState<'csv-to-pdf' | 'pdf-to-csv'>('csv-to-pdf');

  // Security / passwords
  const [userPass, setUserPass] = useState('');
  const [ownerPass, setOwnerPass] = useState('');
  const [expectedHash, setExpectedHash] = useState('');

  // Text input for direct converters
  const [pasteText, setPasteText] = useState('');

  // Results
  const [meta, setMeta] = useState<PdfMetadataInfo>({ title: '', author: '', subject: '', keywords: '', creator: '', producer: '' });
  const [spaceReport, setSpaceReport] = useState<PdfSpaceReport | null>(null);
  const [blankPages, setBlankPages] = useState<number[] | null>(null);
  const [extractedText, setExtractedText] = useState<string>('');
  const [extractedImages, setExtractedImages] = useState<{ filename: string; blob: Blob; dataUrl: string }[]>([]);
  const [hashes, setHashes] = useState<FileHashes | null>(null);
  const [piiFindings, setPiiFindings] = useState<PiiFinding[] | null>(null);
  const [pagesWithoutText, setPagesWithoutText] = useState<number[]>([]);
  const [selectedPii, setSelectedPii] = useState<Set<string>>(new Set());
  const [redactionCheck, setRedactionCheck] = useState<{ pageCount: number; suspiciousPages: { page: number; darkRects: number; textCount: number }[]; note: string } | null>(null);
  const [privacyReport, setPrivacyReport] = useState<PrivacyScanReport | null>(null);
  const [lastPdfBytes, setLastPdfBytes] = useState<{ bytes: Uint8Array; name: string } | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>('');

  const primary = files[0];
  const baseName = primary ? stripExtension(primary.name) : 'document';

  useEffect(() => {
    if (initialPdf) {
      const dummyFile = new File([new Uint8Array(initialPdf.bytes)], initialPdf.name, { type: 'application/pdf' });
      setFiles([{ name: initialPdf.name, bytes: initialPdf.bytes, file: dummyFile }]);
      if (tool.id === 'edit-metadata') {
        readPdfMetadata(initialPdf.bytes).then(setMeta, (e: Error) => onToast('error', 'Failed to read file', e.message));
      }
      if (tool.id === 'fingerprint-hash') {
        void computeFileHashes(initialPdf.bytes).then(setHashes);
      }
      onConsumeInitialPdf?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPdf]);

  const handleFiles = async (incoming: File[]) => {
    setStatusMsg('');
    setLastPdfBytes(null);
    setSpaceReport(null);
    setBlankPages(null);
    setExtractedText('');
    setExtractedImages([]);
    setHashes(null);
    setPiiFindings(null);
    setRedactionCheck(null);
    setPrivacyReport(null);
    // Page numbers of the previous file do not apply to the new one
    setRangeStr('');

    try {
      const loaded = await Promise.all(
        incoming.map(async (f) => ({ name: f.name, file: f, bytes: await fileToUint8Array(f) })),
      );
      if (MULTI_FILE_TOOLS.has(tool.id)) {
        setFiles((prev) => [...prev, ...loaded]);
      } else {
        setFiles([loaded[0]]);
        if (tool.id === 'edit-metadata' && loaded[0]) {
          const m = await readPdfMetadata(loaded[0].bytes);
          setMeta(m);
        }
        if (tool.id === 'fingerprint-hash' && loaded[0]) {
          setHashes(await computeFileHashes(loaded[0].bytes));
        }
        if (['txt-to-pdf', 'markdown-to-pdf', 'html-to-pdf'].includes(tool.id) && loaded[0]) {
          setPasteText(await loaded[0].file.text());
        }
      }
      onToast('success', `Loaded ${loaded.length} file${loaded.length > 1 ? 's' : ''}`);
    } catch (e) {
      onToast('error', 'Failed to read file', (e as Error).message);
    }
  };

  const runAction = async () => {
    const needsTextOnly = ['txt-to-pdf', 'markdown-to-pdf', 'html-to-pdf'].includes(tool.id) && pasteText.trim().length > 0;
    if (!primary && !needsTextOnly) {
      onToast('warning', 'Upload a file first');
      return;
    }

    setBusy(true);
    setStatusMsg('');
    try {
      switch (tool.id) {
        case 'why-so-big': {
          const rep = await analyzePdfSpace(primary.bytes);
          setSpaceReport(rep);
          onToast('success', 'Analysis complete');
          break;
        }
        case 'alternate-mix': {
          const out = await alternateMixPdfs(files.map((f) => f.bytes), reverseSecond);
          setLastPdfBytes({ bytes: out, name: 'mixed_document.pdf' });
          downloadBytes(out, 'mixed_document.pdf', 'application/pdf');
          setStatusMsg(`Interleaved ${files.length} PDFs (${formatBytes(out.byteLength)}).`);
          onToast('success', 'PDFs interleaved & downloaded');
          break;
        }
        case 'split-pdf': {
          const zip = await splitPdfToIndividualZip(primary.bytes, baseName, rangeStr);
          downloadBlob(zip, `${baseName}_split.zip`);
          setStatusMsg('Split pages packed into ZIP and downloaded.');
          onToast('success', 'Downloaded split PDF ZIP');
          break;
        }
        case 'split-by-text': {
          const res = await splitPdfByText(primary.bytes, baseName, splitPhrase);
          downloadBlob(res.blob, `${baseName}_by_text.zip`);
          setStatusMsg(`Created ${res.partCount} PDF part(s) matching "${splitPhrase}".`);
          onToast('success', `Split into ${res.partCount} files`);
          break;
        }
        case 'split-by-bookmarks': {
          const res = await splitPdfByBookmarks(primary.bytes, baseName);
          downloadBlob(res.blob, `${baseName}_chapters.zip`);
          setStatusMsg(`Split into ${res.chapters.length} bookmarked section(s): ${res.chapters.join(', ')}`);
          onToast('success', `Split into ${res.chapters.length} chapters`);
          break;
        }
        case 'split-in-half': {
          const res = await splitPdfInHalf(primary.bytes, baseName, splitHalfMode);
          if (res instanceof Blob) {
            downloadBlob(res, `${baseName}_halves.zip`);
            setStatusMsg('Split PDF into 2 files (ZIP).');
          } else {
            setLastPdfBytes({ bytes: res, name: `${baseName}_sliced.pdf` });
            downloadBytes(res, `${baseName}_sliced.pdf`, 'application/pdf');
            setStatusMsg(`Sliced every page (${splitHalfMode === 'slice-vertical' ? 'left/right' : 'top/bottom'}).`);
          }
          onToast('success', 'Split complete');
          break;
        }
        case 'split-by-size': {
          const res = await splitPdfBySize(primary.bytes, baseName, Math.max(0.1, maxSizeMb) * 1024 * 1024);
          downloadBlob(res.blob, `${baseName}_under_${maxSizeMb}MB.zip`);
          setStatusMsg(`Split into ${res.partCount} part(s) targeting ≤ ${maxSizeMb} MB each.`);
          onToast('success', `Created ${res.partCount} parts`);
          break;
        }
        case 'delete-pages': {
          const out = await deleteOrExtractPages(primary.bytes, rangeStr, 'delete');
          setLastPdfBytes({ bytes: out, name: `${baseName}_trimmed.pdf` });
          downloadBytes(out, `${baseName}_trimmed.pdf`, 'application/pdf');
          setStatusMsg(`Deleted pages [${rangeStr}] and saved (${formatBytes(out.byteLength)}).`);
          onToast('success', 'Deleted pages & downloaded');
          break;
        }
        case 'extract-pages': {
          const out = await deleteOrExtractPages(primary.bytes, rangeStr, 'extract');
          setLastPdfBytes({ bytes: out, name: `${baseName}_extracted.pdf` });
          downloadBytes(out, `${baseName}_extracted.pdf`, 'application/pdf');
          setStatusMsg(`Extracted pages [${rangeStr}] (${formatBytes(out.byteLength)}).`);
          onToast('success', 'Extracted pages & downloaded');
          break;
        }
        case 'rotate-pdf': {
          const out = await rotatePdfAll(primary.bytes, rotateAngle, rangeStr.trim() || undefined);
          setLastPdfBytes({ bytes: out, name: `${baseName}_rotated.pdf` });
          downloadBytes(out, `${baseName}_rotated.pdf`, 'application/pdf');
          setStatusMsg(`Rotated ${rangeStr.trim() ? `pages ${rangeStr.trim()}` : 'all pages'} by ${rotateAngle}° (${formatBytes(out.byteLength)}).`);
          onToast('success', 'Rotated PDF');
          break;
        }
        case 'flip-pdf': {
          const out = await flipPdfPages(primary.bytes, flipH, flipV);
          setLastPdfBytes({ bytes: out, name: `${baseName}_flipped.pdf` });
          downloadBytes(out, `${baseName}_flipped.pdf`, 'application/pdf');
          setStatusMsg('Mirrored every page and saved.');
          onToast('success', 'Flipped PDF');
          break;
        }
        case 'n-up-pdf': {
          const out = await createNUpPdf(primary.bytes, nUp, nUp !== 9 && nUp !== 16);
          setLastPdfBytes({ bytes: out, name: `${baseName}_${nUp}up.pdf` });
          downloadBytes(out, `${baseName}_${nUp}up.pdf`, 'application/pdf');
          setStatusMsg(`Arranged ${nUp} pages per sheet.`);
          onToast('success', `Created ${nUp}-up PDF`);
          break;
        }
        case 'crop-resize': {
          const out = await cropAndResizePdf(primary.bytes, { top: cropMargin, right: cropMargin, bottom: cropMargin, left: cropMargin }, targetSize);
          setLastPdfBytes({ bytes: out, name: `${baseName}_resized.pdf` });
          downloadBytes(out, `${baseName}_resized.pdf`, 'application/pdf');
          setStatusMsg(`Cropped ${cropMargin}pt margins & resized to ${targetSize.toUpperCase()}.`);
          onToast('success', 'Cropped & resized PDF');
          break;
        }
        case 'pdf-to-zip': {
          const zip = await bundleFilesToZip(files.map((f) => ({ name: f.name, bytes: f.bytes })));
          downloadBlob(zip, 'pdfs_bundle.zip');
          setStatusMsg(`Bundled ${files.length} PDF(s) into ZIP (${formatBytes(zip.size)}).`);
          onToast('success', 'Downloaded ZIP bundle');
          break;
        }
        case 'add-watermark': {
          const out = await addWatermarkToPdf(primary.bytes, { text: wmText, opacity: wmOpacity, angle: wmAngle, fontSize: wmSize, color: wmColor, tile: wmTile });
          setLastPdfBytes({ bytes: out, name: `${baseName}_watermarked.pdf` });
          downloadBytes(out, `${baseName}_watermarked.pdf`, 'application/pdf');
          setStatusMsg('Watermark stamped onto every page.');
          onToast('success', 'Watermarked PDF');
          break;
        }
        case 'add-page-numbers': {
          const out = await addPageNumbersToPdf(primary.bytes, { format: pnFormat, position: pnPos, startAt: pnStart, fontSize: 10, skipFirst: pnSkipFirst });
          setLastPdfBytes({ bytes: out, name: `${baseName}_numbered.pdf` });
          downloadBytes(out, `${baseName}_numbered.pdf`, 'application/pdf');
          setStatusMsg('Added page numbers.');
          onToast('success', 'Numbered PDF');
          break;
        }
        case 'bates-numbering': {
          const zip = await batesNumberPdfs(files.map((f) => ({ name: f.name, bytes: f.bytes })), { prefix: batesPrefix, suffix: batesSuffix, startNum: batesStart, digits: batesDigits, position: 'bottom-right' });
          downloadBlob(zip, 'bates_numbered_pdfs.zip');
          setStatusMsg(`Applied continuous Bates numbering across ${files.length} PDF(s).`);
          onToast('success', 'Bates numbering complete');
          break;
        }
        case 'headers-footers': {
          const out = await addHeadersFootersToPdf(primary.bytes, primary.name, hf);
          setLastPdfBytes({ bytes: out, name: `${baseName}_hf.pdf` });
          downloadBytes(out, `${baseName}_hf.pdf`, 'application/pdf');
          setStatusMsg('Stamped custom headers & footers.');
          onToast('success', 'Headers & footers added');
          break;
        }
        case 'flatten-pdf': {
          const out = await flattenPdfDoc(primary.bytes, flattenRaster);
          setLastPdfBytes({ bytes: out, name: `${baseName}_flattened.pdf` });
          downloadBytes(out, `${baseName}_flattened.pdf`, 'application/pdf');
          setStatusMsg(flattenRaster ? 'Raster-flattened all pages into non-editable images.' : 'Flattened interactive form fields.');
          onToast('success', 'PDF flattened');
          break;
        }
        case 'invert-colors': {
          const out = await transformPdfColours(primary.bytes, colourPreset);
          setLastPdfBytes({ bytes: out, name: `${baseName}_${colourPreset}.pdf` });
          downloadBytes(out, `${baseName}_${colourPreset}.pdf`, 'application/pdf');
          setStatusMsg(`Applied ${colourPreset} color transform.`);
          onToast('success', 'Converted PDF colors');
          break;
        }
        case 'edit-metadata': {
          const out = await writePdfMetadata(primary.bytes, meta);
          setLastPdfBytes({ bytes: out, name: `${baseName}_meta.pdf` });
          downloadBytes(out, `${baseName}_meta.pdf`, 'application/pdf');
          setStatusMsg('Saved updated PDF metadata.');
          onToast('success', 'Metadata saved');
          break;
        }
        case 'word-to-pdf': {
          const ext = primary.name.split('.').pop()?.toLowerCase();
          const html = ext === 'odt' ? await parseOdtToHtml(primary.bytes) : (await parseDocxToHtml(primary.bytes)).html;
          const out = await exportHtmlToPdf(html, baseName);
          setLastPdfBytes({ bytes: out, name: `${baseName}.pdf` });
          downloadBytes(out, `${baseName}.pdf`, 'application/pdf');
          setStatusMsg(`Converted ${primary.name} → ${baseName}.pdf`);
          onToast('success', 'Converted to PDF');
          break;
        }
        case 'excel-to-pdf': {
          const sheets = parseSpreadsheet(primary.bytes, baseName);
          const html = sheets
            .map((s) => `<h2>${escapeHtml(s.name)}</h2>${rowsToHtmlTable(displayRows(s, sheets), 10)}`)
            .join('<hr/>');
          const out = await exportHtmlToPdf(html, baseName);
          setLastPdfBytes({ bytes: out, name: `${baseName}.pdf` });
          downloadBytes(out, `${baseName}.pdf`, 'application/pdf');
          setStatusMsg(`Converted ${sheets.length} sheet(s) to PDF.`);
          onToast('success', 'Excel converted to PDF');
          break;
        }
        case 'pptx-to-pdf': {
          const slides = await parsePptxToSlides(primary.bytes);
          const html = slides
            .map((s, i) => `<section style="border:1px solid #e4e4e7;border-radius:8px;padding:24px;margin-bottom:18px;"><h2>${i + 1}. ${escapeHtml(s.title)}</h2><div style="white-space:pre-wrap;">${escapeHtml(s.body)}</div>${s.images.map((src) => `<img src="${src}" style="max-height:200px;margin-top:8px;"/>`).join('')}</section>`)
            .join('');
          const out = await exportHtmlToPdf(html, baseName);
          setLastPdfBytes({ bytes: out, name: `${baseName}.pdf` });
          downloadBytes(out, `${baseName}.pdf`, 'application/pdf');
          setStatusMsg(`Converted ${slides.length} slide(s) to PDF.`);
          onToast('success', 'PowerPoint converted to PDF');
          break;
        }
        case 'txt-to-pdf': {
          const content = pasteText || (primary ? await primary.file.text() : '');
          const out = await plainTextToPdf(content, baseName);
          setLastPdfBytes({ bytes: out, name: `${baseName}.pdf` });
          downloadBytes(out, `${baseName}.pdf`, 'application/pdf');
          setStatusMsg('Converted plain text to selectable-text PDF.');
          onToast('success', 'Created PDF');
          break;
        }
        case 'markdown-to-pdf': {
          const md = pasteText || (primary ? await primary.file.text() : '');
          const html = DOMPurify.sanitize(marked.parse(md) as string);
          const out = await exportHtmlToPdf(html, baseName);
          setLastPdfBytes({ bytes: out, name: `${baseName}.pdf` });
          downloadBytes(out, `${baseName}.pdf`, 'application/pdf');
          setStatusMsg('Converted Markdown to styled PDF.');
          onToast('success', 'Markdown → PDF done');
          break;
        }
        case 'html-to-pdf': {
          const raw = pasteText || (primary ? await primary.file.text() : '');
          const out = await exportHtmlToPdf(DOMPurify.sanitize(raw), baseName);
          setLastPdfBytes({ bytes: out, name: `${baseName}.pdf` });
          downloadBytes(out, `${baseName}.pdf`, 'application/pdf');
          setStatusMsg('Converted HTML to PDF.');
          onToast('success', 'HTML → PDF done');
          break;
        }
        case 'csv-pdf': {
          if (csvDir === 'csv-to-pdf') {
            const sheets = parseSpreadsheet(primary.bytes, baseName);
            const html = `<h2>${escapeHtml(baseName)}</h2>${rowsToHtmlTable(sheets[0].rows, 10)}`;
            const out = await exportHtmlToPdf(html, baseName);
            setLastPdfBytes({ bytes: out, name: `${baseName}.pdf` });
            downloadBytes(out, `${baseName}.pdf`, 'application/pdf');
            setStatusMsg('Converted CSV table to PDF.');
          } else {
            const csv = await pdfToCsvString(primary.bytes);
            downloadText(`\uFEFF${csv}`, `${baseName}.csv`, 'text/csv;charset=utf-8');
            setExtractedText(csv);
            setStatusMsg('Extracted table rows from PDF to CSV.');
          }
          onToast('success', 'Conversion complete');
          break;
        }
        case 'ebook-to-pdf': {
          const ext = primary.name.split('.').pop()?.toLowerCase();
          const html = ext === 'epub' ? await epubBytesToHtml(primary.bytes) : ext === 'html' || ext === 'htm' ? DOMPurify.sanitize(await primary.file.text()) : `<pre style="white-space:pre-wrap;font-family:serif;">${escapeHtml(await primary.file.text())}</pre>`;
          const out = await exportHtmlToPdf(html, baseName);
          setLastPdfBytes({ bytes: out, name: `${baseName}.pdf` });
          downloadBytes(out, `${baseName}.pdf`, 'application/pdf');
          setStatusMsg('Converted eBook to PDF.');
          onToast('success', 'eBook → PDF complete');
          break;
        }
        case 'pdf-to-word': {
          const out = await pdfToWordDocx(primary.bytes, baseName);
          downloadBytes(out, `${baseName}.docx`, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
          setStatusMsg(`Converted to editable Word document (${formatBytes(out.byteLength)}).`);
          onToast('success', 'Downloaded .docx');
          break;
        }
        case 'pdf-to-excel': {
          const out = await pdfToExcelXlsx(primary.bytes);
          downloadBytes(out, `${baseName}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
          setStatusMsg(`Extracted tables to Excel (${formatBytes(out.byteLength)}).`);
          onToast('success', 'Downloaded .xlsx');
          break;
        }
        case 'pdf-to-pptx': {
          const out = await pdfToPptxBytes(primary.bytes);
          downloadBytes(out, `${baseName}.pptx`, 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
          setStatusMsg(`Created PowerPoint deck (${formatBytes(out.byteLength)}).`);
          onToast('success', 'Downloaded .pptx');
          break;
        }
        case 'pdf-to-html': {
          const html = await pdfToHtmlDocument(primary.bytes, baseName, htmlMode);
          downloadText(html, `${baseName}.html`, 'text/html;charset=utf-8');
          setStatusMsg(`Exported ${htmlMode} HTML (${formatBytes(html.length)}).`);
          onToast('success', 'Downloaded .html');
          break;
        }
        case 'pdf-to-tiff': {
          const out = await pdfToTiffBytes(primary.bytes, 1.5);
          downloadBytes(out, `${baseName}.tiff`, 'image/tiff');
          setStatusMsg(`Encoded multi-page TIFF (${formatBytes(out.byteLength)}).`);
          onToast('success', 'Downloaded .tiff');
          break;
        }
        case 'pdf-to-epub': {
          const out = await pdfToEpubBytes(primary.bytes, baseName);
          downloadBytes(out, `${baseName}.epub`, 'application/epub+zip');
          setStatusMsg(`Packaged EPUB eBook (${formatBytes(out.byteLength)}).`);
          onToast('success', 'Downloaded .epub');
          break;
        }
        case 'extract-text': {
          const res = await extractFullPdfText(primary.bytes);
          setExtractedText(res.fullText);
          onToast('success', `Extracted text from ${res.pages.length} page(s)`);
          break;
        }
        case 'extract-images': {
          const imgs = await extractEmbeddedImagesFromPdf(primary.bytes);
          setExtractedImages(imgs);
          if (imgs.length === 0) onToast('info', 'No embedded raster images found in this PDF');
          else onToast('success', `Found ${imgs.length} embedded image(s)`);
          break;
        }
        case 'encrypt-pdf': {
          const out = await encryptPdfWithPassword(primary.bytes, userPass, ownerPass || userPass);
          downloadBytes(out, `${baseName}_encrypted.pdf`, 'application/pdf');
          setStatusMsg(`Encrypted with RC4 128-bit PDF Standard protection (${formatBytes(out.byteLength)}).`);
          onToast('success', 'Encrypted PDF downloaded');
          break;
        }
        case 'remove-password': {
          const out = await removePasswordFromPdf(primary.bytes, userPass);
          setLastPdfBytes({ bytes: out, name: `${baseName}_unlocked.pdf` });
          downloadBytes(out, `${baseName}_unlocked.pdf`, 'application/pdf');
          setStatusMsg('Password removed. Text, links and form fields are unchanged.');
          onToast('success', 'Password removed');
          break;
        }
        case 'unlock-pdf': {
          const out = await removePasswordFromPdf(primary.bytes, userPass || '');
          setLastPdfBytes({ bytes: out, name: `${baseName}_unrestricted.pdf` });
          downloadBytes(out, `${baseName}_unrestricted.pdf`, 'application/pdf');
          setStatusMsg('Removed printing, copying & editing restrictions.');
          onToast('success', 'PDF unlocked');
          break;
        }
        case 'auto-redact-pii': {
          if (piiFindings === null) {
            const scan = await findPiiInPdf(primary.bytes);
            setPiiFindings(scan.findings);
            setPagesWithoutText(scan.pagesWithoutText);
            setSelectedPii(new Set(scan.findings.map((f) => f.id)));
            onToast('info', `Found ${scan.findings.length} potential PII item(s)`);
          } else {
            if (selectedPii.size === 0) throw new Error('Select at least one item to redact.');
            const map = new Map<number, { x: number; y: number; w: number; h: number }[]>();
            for (const f of piiFindings) {
              if (!selectedPii.has(f.id)) continue;
              const arr = map.get(f.pageNumber) ?? [];
              arr.push(...f.rects);
              map.set(f.pageNumber, arr);
            }
            const out = await permanentlyRedactBoxes(primary.bytes, map);
            setLastPdfBytes({ bytes: out, name: `${baseName}_redacted.pdf` });
            downloadBytes(out, `${baseName}_redacted.pdf`, 'application/pdf');
            setStatusMsg(`Permanently redacted & raster-burned ${selectedPii.size} PII item(s).`);
            onToast('success', 'Redacted PDF saved');
          }
          break;
        }
        case 'redaction-checker': {
          setRedactionCheck(await checkFakeRedactions(primary.bytes));
          onToast('success', 'Redaction check complete');
          break;
        }
        case 'privacy-scanner': {
          setPrivacyReport(await scanPrivacyRisks(primary.bytes));
          onToast('success', 'Privacy scan complete');
          break;
        }
        case 'fingerprint-hash': {
          setHashes(await computeFileHashes(primary.bytes));
          onToast('success', 'Computed cryptographic hashes');
          break;
        }
        case 'repair-pdf': {
          const res = await repairPdfBytes(primary.bytes);
          setLastPdfBytes({ bytes: res.bytes, name: `${baseName}_repaired.pdf` });
          downloadBytes(res.bytes, `${baseName}_repaired.pdf`, 'application/pdf');
          setStatusMsg(`${res.method}. Output: ${formatBytes(res.bytes.byteLength)}.`);
          onToast('success', 'PDF repaired & downloaded');
          break;
        }
      }
    } catch (e) {
      onToast('error', `${tool.title} failed`, (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const accept =
    tool.id === 'word-to-pdf'
      ? '.docx,.doc,.odt'
      : tool.id === 'excel-to-pdf'
        ? '.xlsx,.xls,.csv,.ods'
        : tool.id === 'pptx-to-pdf'
          ? '.pptx'
          : tool.id === 'txt-to-pdf'
            ? '.txt,.log,.md'
            : tool.id === 'markdown-to-pdf'
              ? '.md,.markdown,.txt'
              : tool.id === 'html-to-pdf'
                ? '.html,.htm'
                : tool.id === 'csv-pdf'
                  ? '.csv,.pdf'
                  : tool.id === 'ebook-to-pdf'
                    ? '.epub,.txt,.html,.htm'
                    : tool.id === 'fingerprint-hash'
                      ? undefined
                      : '.pdf,application/pdf';

  const handleCheckBlanks = async () => {
    if (!primary) return;
    setBusy(true);
    try {
      const blanks = await detectBlankPages(primary.bytes);
      setBlankPages(blanks);
      if (blanks.length > 0) setRangeStr(blanks.join(', '));
      onToast('info', blanks.length > 0 ? `Detected blank page(s): ${blanks.join(', ')}` : 'No blank pages detected');
    } catch (e) {
      onToast('error', 'Blank scan failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const actionLabel =
    tool.id === 'why-so-big'
      ? 'Analyze PDF Size'
      : tool.id === 'auto-redact-pii'
        ? piiFindings === null
          ? 'Scan for PII'
          : `Permanently Redact (${selectedPii.size})`
        : tool.id === 'redaction-checker'
          ? 'Check Redactions'
          : tool.id === 'privacy-scanner'
            ? 'Run Privacy Scan'
            : tool.id === 'extract-text'
              ? 'Extract Text'
              : tool.id === 'extract-images'
                ? 'Extract Images'
                : tool.id === 'fingerprint-hash'
                  ? 'Recompute Hashes'
                  : `Run ${tool.title}`;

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
        <DropZone
          onFiles={(f) => void handleFiles(f)}
          multiple={MULTI_FILE_TOOLS.has(tool.id)}
          compact={files.length > 0}
          accept={accept}
          title={files.length > 0 ? (MULTI_FILE_TOOLS.has(tool.id) ? 'Add more files' : `Loaded: ${primary.name}`) : `Drop file${MULTI_FILE_TOOLS.has(tool.id) ? 's' : ''} here`}
          subtitle={files.length > 0 ? `${files.length} file(s) ready · ${formatBytes(files.reduce((s, f) => s + f.bytes.byteLength, 0))}` : '100% browser-local processing · zero uploads'}
        />

        {MULTI_FILE_TOOLS.has(tool.id) && files.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {files.map((f, i) => (
              <span key={`${f.name}-${i}`} className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs text-ink">
                {f.name} ({formatBytes(f.bytes.byteLength)})
                <button onClick={() => setFiles((p) => p.filter((_, idx) => idx !== i))} className="text-ink-muted hover:text-rose-500">×</button>
              </span>
            ))}
          </div>
        )}

        {/* Direct paste input for TXT / MD / HTML converters */}
        {['txt-to-pdf', 'markdown-to-pdf', 'html-to-pdf'].includes(tool.id) && (
          <div className="panel p-4">
            <label className="label-sm mb-1.5 block">Or paste content directly</label>
            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              rows={7}
              placeholder={tool.id === 'markdown-to-pdf' ? '# Heading\n\nPaste Markdown here…' : tool.id === 'html-to-pdf' ? '<h1>Hello PDF</h1>' : 'Paste plain text here…'}
              className="input-field w-full font-mono text-xs"
            />
          </div>
        )}

        {/* Tool-specific controls */}
        <div className="panel p-5 space-y-4">
          {['split-pdf', 'delete-pages', 'extract-pages', 'rotate-pdf'].includes(tool.id) && (
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[200px]">
                <label className="label-sm mb-1 block">
                  {tool.id === 'rotate-pdf' ? 'Pages to rotate (blank = all)' : tool.id === 'split-pdf' ? 'Pages to split (blank = all)' : 'Page range (e.g. 1-3, 5)'}
                </label>
                <input value={rangeStr} onChange={(e) => setRangeStr(e.target.value)} placeholder="e.g. 1-3, 5" className="input-field w-full" />
              </div>
              {tool.id === 'delete-pages' && primary && (
                <button onClick={() => void handleCheckBlanks()} disabled={busy} className="btn-secondary">
                  <Sparkles className="h-4 w-4" /> Find blank pages
                </button>
              )}
              {tool.id === 'rotate-pdf' && (
                <div className="flex gap-1.5">
                  {[90, 180, 270].map((a) => (
                    <button key={a} onClick={() => setRotateAngle(a)} className={`rounded-lg border px-3 py-2 text-xs font-medium ${rotateAngle === a ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-canvas'}`}>
                      {a}°
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {blankPages !== null && (
            <div className="text-xs text-ink-secondary">
              Blank pages detected: <strong className="text-ink">{blankPages.length ? blankPages.join(', ') : 'None'}</strong>
            </div>
          )}

          {tool.id === 'split-by-text' && (
            <div>
              <label className="label-sm mb-1 block">Start a new PDF at every page containing:</label>
              <input value={splitPhrase} onChange={(e) => setSplitPhrase(e.target.value)} className="input-field w-full max-w-md" />
            </div>
          )}

          {tool.id === 'split-in-half' && (
            <div className="grid gap-2 sm:grid-cols-3">
              {([
                ['slice-vertical', 'Vertical Page Cut (Left/Right)'],
                ['slice-horizontal', 'Horizontal Page Cut (Top/Bottom)'],
                ['pages', 'Half the Pages (2 PDFs)'],
              ] as const).map(([v, label]) => (
                <button key={v} onClick={() => setSplitHalfMode(v)} className={`rounded-lg border p-2.5 text-xs font-medium ${splitHalfMode === v ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-canvas'}`}>
                  {label}
                </button>
              ))}
            </div>
          )}

          {tool.id === 'split-by-size' && (
            <div>
              <label className="label-sm mb-1 block">Max size per part (MB)</label>
              <input type="number" step={0.2} min={0.1} value={maxSizeMb} onChange={(e) => setMaxSizeMb(parseFloat(e.target.value) || 1)} className="input-field w-36" />
            </div>
          )}

          {tool.id === 'alternate-mix' && (
            <label className="flex items-center gap-2 text-xs text-ink-secondary">
              <input type="checkbox" checked={reverseSecond} onChange={(e) => setReverseSecond(e.target.checked)} className="accent-[#0f766e]" />
              Reverse page order of second PDF (ideal for duplex scans)
            </label>
          )}

          {tool.id === 'flip-pdf' && (
            <div className="flex gap-4 text-xs text-ink-secondary">
              <label className="flex items-center gap-2"><input type="checkbox" checked={flipH} onChange={(e) => setFlipH(e.target.checked)} className="accent-[#0f766e]" /> Flip Horizontally</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={flipV} onChange={(e) => setFlipV(e.target.checked)} className="accent-[#0f766e]" /> Flip Vertically</label>
            </div>
          )}

          {tool.id === 'n-up-pdf' && (
            <div className="flex flex-wrap gap-2">
              {([2, 4, 6, 9, 16] as const).map((n) => (
                <button key={n} onClick={() => setNUp(n)} className={`rounded-lg border px-4 py-2 text-xs font-medium ${nUp === n ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-canvas'}`}>
                  {n} pages / sheet
                </button>
              ))}
            </div>
          )}

          {tool.id === 'crop-resize' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label-sm mb-1 block">Crop margin on all sides ({cropMargin} pt)</label>
                <input type="range" min={0} max={90} value={cropMargin} onChange={(e) => setCropMargin(parseInt(e.target.value, 10))} className="w-full accent-[#0f766e]" />
              </div>
              <div>
                <label className="label-sm mb-1 block">Target page size</label>
                <select value={targetSize} onChange={(e) => setTargetSize(e.target.value as typeof targetSize)} className="input-field w-full">
                  <option value="keep">Keep cropped size</option>
                  <option value="a4">A4</option>
                  <option value="letter">Letter</option>
                  <option value="legal">Legal</option>
                  <option value="a5">A5</option>
                </select>
              </div>
            </div>
          )}

          {tool.id === 'add-watermark' && (
            <div className="grid gap-5 md:grid-cols-[1fr_200px] items-start">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="label-sm mb-1 block">Watermark text</label>
                  <input value={wmText} onChange={(e) => setWmText(e.target.value)} className="input-field w-full" />
                </div>
                <div>
                  <label className="label-sm mb-1 block">Color</label>
                  <input type="color" value={wmColor} onChange={(e) => setWmColor(e.target.value)} className="h-9 w-full rounded border border-line bg-surface p-1" />
                </div>
                <div>
                  <label className="label-sm mb-1 block">Opacity ({Math.round(wmOpacity * 100)}%)</label>
                  <input type="range" min={0.05} max={0.9} step={0.05} value={wmOpacity} onChange={(e) => setWmOpacity(parseFloat(e.target.value))} className="w-full accent-[#0f766e]" />
                </div>
                <div>
                  <label className="label-sm mb-1 block">Angle ({wmAngle}°)</label>
                  <input type="range" min={-60} max={60} value={wmAngle} onChange={(e) => setWmAngle(parseInt(e.target.value, 10))} className="w-full accent-[#0f766e]" />
                </div>
                <div>
                  <label className="label-sm mb-1 block">Font size ({wmSize}pt)</label>
                  <input type="range" min={14} max={84} value={wmSize} onChange={(e) => setWmSize(parseInt(e.target.value, 10))} className="w-full accent-[#0f766e]" />
                </div>
                <label className="flex items-center gap-2 text-xs text-ink-secondary sm:col-span-3">
                  <input type="checkbox" checked={wmTile} onChange={(e) => setWmTile(e.target.checked)} className="accent-[#0f766e]" /> Tile across entire page
                </label>
              </div>
              {/* Live A4 Watermark Preview */}
              <div className="mx-auto w-[180px] aspect-[210/297] rounded-lg border border-line bg-white shadow-sm relative overflow-hidden p-3 flex flex-col justify-between select-none">
                <div className="space-y-1.5 opacity-30"><div className="h-2 w-2/3 rounded bg-zinc-400" /><div className="h-1.5 w-full rounded bg-zinc-300" /><div className="h-1.5 w-5/6 rounded bg-zinc-300" /><div className="h-1.5 w-3/4 rounded bg-zinc-300" /></div>
                <div className="space-y-1.5 opacity-30"><div className="h-1.5 w-full rounded bg-zinc-300" /><div className="h-1.5 w-4/5 rounded bg-zinc-300" /><div className="h-1.5 w-2/3 rounded bg-zinc-300" /></div>
                {wmTile ? (
                  <div className="absolute inset-0 grid grid-cols-2 grid-rows-3 items-center justify-items-center pointer-events-none">
                    {Array.from({ length: 6 }, (_, i) => (
                      <span key={i} className="font-bold whitespace-nowrap" style={{ color: wmColor, opacity: wmOpacity, transform: `rotate(${-wmAngle}deg)`, fontSize: `${Math.max(8, wmSize * 0.24)}px` }}>{wmText || 'WATERMARK'}</span>
                    ))}
                  </div>
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <span className="font-bold whitespace-nowrap" style={{ color: wmColor, opacity: wmOpacity, transform: `rotate(${-wmAngle}deg)`, fontSize: `${Math.max(10, wmSize * 0.34)}px` }}>{wmText || 'WATERMARK'}</span>
                  </div>
                )}
                <div className="text-[8px] text-center text-zinc-400">Live preview</div>
              </div>
            </div>
          )}

          {tool.id === 'add-page-numbers' && (
            <div className="grid gap-5 md:grid-cols-[1fr_180px] items-start">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label-sm mb-1 block">Format</label>
                  <select value={pnFormat} onChange={(e) => setPnFormat(e.target.value as typeof pnFormat)} className="input-field w-full">
                    <option value="n-of-t">Page 1 of N</option>
                    <option value="n">1, 2, 3</option>
                    <option value="dash">- 1 -</option>
                  </select>
                </div>
                <div>
                  <label className="label-sm mb-1 block">Position</label>
                  <select value={pnPos} onChange={(e) => setPnPos(e.target.value as typeof pnPos)} className="input-field w-full">
                    <option value="bottom-center">Bottom Center</option>
                    <option value="bottom-right">Bottom Right</option>
                    <option value="bottom-left">Bottom Left</option>
                    <option value="top-center">Top Center</option>
                    <option value="top-right">Top Right</option>
                  </select>
                </div>
                <div>
                  <label className="label-sm mb-1 block">Start at</label>
                  <input type="number" min={1} value={pnStart} onChange={(e) => setPnStart(parseInt(e.target.value, 10) || 1)} className="input-field w-full" />
                </div>
                <label className="flex items-end pb-2 gap-2 text-xs text-ink-secondary">
                  <input type="checkbox" checked={pnSkipFirst} onChange={(e) => setPnSkipFirst(e.target.checked)} className="accent-[#0f766e]" /> Skip cover page
                </label>
              </div>
              <div className="mx-auto w-[150px] aspect-[210/297] rounded-lg border border-line bg-white shadow-sm relative p-2.5 flex flex-col justify-center gap-1.5 select-none">
                <div className="h-1.5 w-3/4 rounded bg-zinc-200" /><div className="h-1.5 w-full rounded bg-zinc-200" /><div className="h-1.5 w-5/6 rounded bg-zinc-200" />
                <span className={`absolute text-[9px] font-semibold text-teal-700 ${pnPos.startsWith('top') ? 'top-2' : 'bottom-2'} ${pnPos.includes('left') ? 'left-2.5' : pnPos.includes('right') ? 'right-2.5' : 'left-1/2 -translate-x-1/2'}`}>
                  {pnFormat === 'n-of-t' ? `Page ${pnStart} of ${pnStart + 4}` : pnFormat === 'dash' ? `- ${pnStart} -` : pnStart}
                </span>
              </div>
            </div>
          )}

          {tool.id === 'bates-numbering' && (
            <div className="grid gap-3 sm:grid-cols-4">
              <div><label className="label-sm mb-1 block">Prefix</label><input value={batesPrefix} onChange={(e) => setBatesPrefix(e.target.value)} className="input-field w-full" /></div>
              <div><label className="label-sm mb-1 block">Start #</label><input type="number" min={1} value={batesStart} onChange={(e) => setBatesStart(parseInt(e.target.value, 10) || 1)} className="input-field w-full" /></div>
              <div><label className="label-sm mb-1 block">Digits</label><input type="number" min={3} max={10} value={batesDigits} onChange={(e) => setBatesDigits(parseInt(e.target.value, 10) || 6)} className="input-field w-full" /></div>
              <div><label className="label-sm mb-1 block">Suffix</label><input value={batesSuffix} onChange={(e) => setBatesSuffix(e.target.value)} className="input-field w-full" /></div>
            </div>
          )}

          {tool.id === 'headers-footers' && (
            <div className="space-y-3">
              <div className="grid gap-2.5 sm:grid-cols-3 text-xs">
                <input value={hf.hLeft} onChange={(e) => setHf({ ...hf, hLeft: e.target.value })} placeholder="Header left" className="input-field" />
                <input value={hf.hCenter} onChange={(e) => setHf({ ...hf, hCenter: e.target.value })} placeholder="Header center ({filename})" className="input-field" />
                <input value={hf.hRight} onChange={(e) => setHf({ ...hf, hRight: e.target.value })} placeholder="Header right ({date})" className="input-field" />
                <input value={hf.fLeft} onChange={(e) => setHf({ ...hf, fLeft: e.target.value })} placeholder="Footer left" className="input-field" />
                <input value={hf.fCenter} onChange={(e) => setHf({ ...hf, fCenter: e.target.value })} placeholder="Footer center" className="input-field" />
                <input value={hf.fRight} onChange={(e) => setHf({ ...hf, fRight: e.target.value })} placeholder="Footer right (Page {page} of {total})" className="input-field" />
              </div>
              {/* Live Header/Footer Strip Preview */}
              <div className="rounded-lg border border-line bg-white p-3.5 text-[10px] text-zinc-600 shadow-sm space-y-6 select-none">
                <div className="grid grid-cols-3 gap-2 border-b border-dashed border-zinc-200 pb-1.5">
                  <span className="truncate text-left">{hf.hLeft.replace(/\{filename\}/gi, baseName).replace(/\{date\}/gi, 'Today')}</span>
                  <span className="truncate text-center">{hf.hCenter.replace(/\{filename\}/gi, baseName).replace(/\{date\}/gi, 'Today')}</span>
                  <span className="truncate text-right">{hf.hRight.replace(/\{filename\}/gi, baseName).replace(/\{date\}/gi, 'Today')}</span>
                </div>
                <div className="grid grid-cols-3 gap-2 border-t border-dashed border-zinc-200 pt-1.5">
                  <span className="truncate text-left">{hf.fLeft.replace(/\{page\}/gi, '1').replace(/\{total\}/gi, '5')}</span>
                  <span className="truncate text-center">{hf.fCenter.replace(/\{page\}/gi, '1').replace(/\{total\}/gi, '5')}</span>
                  <span className="truncate text-right">{hf.fRight.replace(/\{page\}/gi, '1').replace(/\{total\}/gi, '5')}</span>
                </div>
              </div>
            </div>
          )}

          {tool.id === 'flatten-pdf' && (
            <label className="flex items-center gap-2 text-xs text-ink-secondary">
              <input type="checkbox" checked={flattenRaster} onChange={(e) => setFlattenRaster(e.target.checked)} className="accent-[#0f766e]" />
              Full raster flatten (renders every page to an uneditable image — removes all scripts, forms &amp; annotations)
            </label>
          )}

          {tool.id === 'invert-colors' && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {([['invert', 'Dark Mode (Invert)'], ['sepia', 'Sepia Warm'], ['grayscale', 'Grayscale'], ['high-contrast', 'High Contrast B&W']] as const).map(([id, label]) => (
                <button key={id} onClick={() => setColourPreset(id)} className={`rounded-lg border p-2.5 text-xs font-medium ${colourPreset === id ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-canvas'}`}>
                  {label}
                </button>
              ))}
            </div>
          )}

          {tool.id === 'edit-metadata' && (
            <div className="grid gap-3 sm:grid-cols-2">
              {(['title', 'author', 'subject', 'keywords', 'creator', 'producer'] as const).map((field) => (
                <div key={field}>
                  <label className="label-sm mb-1 block capitalize">{field}</label>
                  <input value={meta[field]} onChange={(e) => setMeta({ ...meta, [field]: e.target.value })} className="input-field w-full" />
                </div>
              ))}
            </div>
          )}

          {tool.id === 'pdf-to-html' && (
            <div className="flex gap-2">
              {([['semantic', 'Semantic Text HTML'], ['exact', 'Pixel-Accurate Page HTML']] as const).map(([m, label]) => (
                <button key={m} onClick={() => setHtmlMode(m)} className={`rounded-lg border px-3 py-2 text-xs font-medium ${htmlMode === m ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-canvas'}`}>
                  {label}
                </button>
              ))}
            </div>
          )}

          {tool.id === 'csv-pdf' && (
            <div className="flex gap-2">
              {([['csv-to-pdf', 'CSV → PDF Table'], ['pdf-to-csv', 'PDF Table → CSV']] as const).map(([m, label]) => (
                <button key={m} onClick={() => setCsvDir(m)} className={`rounded-lg border px-3 py-2 text-xs font-medium ${csvDir === m ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-canvas'}`}>
                  {label}
                </button>
              ))}
            </div>
          )}

          {['encrypt-pdf', 'remove-password', 'unlock-pdf'].includes(tool.id) && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label-sm mb-1 block">
                  {tool.id === 'encrypt-pdf' ? 'Password to open PDF' : tool.id === 'unlock-pdf' ? 'Password (leave blank if only restricted)' : 'Current PDF password'}
                </label>
                <input type="password" value={userPass} onChange={(e) => setUserPass(e.target.value)} className="input-field w-full" placeholder="Enter password…" />
              </div>
              {tool.id === 'encrypt-pdf' && (
                <div>
                  <label className="label-sm mb-1 block">Owner password (optional)</label>
                  <input type="password" value={ownerPass} onChange={(e) => setOwnerPass(e.target.value)} className="input-field w-full" placeholder="Defaults to user password" />
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button onClick={() => void runAction()} disabled={busy} className="btn-primary">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              {actionLabel}
            </button>
            {lastPdfBytes && (
              <>
                <button onClick={() => onOpenPdfInEditor(lastPdfBytes.bytes, lastPdfBytes.name)} className="btn-secondary">
                  <FileEdit className="h-4 w-4" /> Open in Editor
                </button>
                <div className="flex flex-wrap items-center gap-1.5 border-l border-line pl-3 text-[11px]">
                  <span className="font-medium text-ink-muted">Send to:</span>
                  {[
                    ['compress-pdf', 'Compress'],
                    ['add-watermark', 'Watermark'],
                    ['add-page-numbers', 'Page #'],
                    ['encrypt-pdf', 'Encrypt'],
                    ['split-pdf', 'Split'],
                    ['pdf-to-jpg', 'To Images'],
                  ]
                    .filter(([id]) => id !== tool.id)
                    .map(([targetId, label]) => (
                      <button
                        key={targetId}
                        onClick={() => onChainPdf(lastPdfBytes.bytes, lastPdfBytes.name, targetId)}
                        className="rounded-md border border-line bg-canvas px-2 py-1 font-medium text-ink-secondary hover:border-accent/50 hover:text-accent transition"
                      >
                        {label}
                      </button>
                    ))}
                </div>
              </>
            )}
          </div>

          {statusMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" /> {statusMsg}
            </div>
          )}
        </div>

        {/* Rich Result Panels */}
        {spaceReport && (
          <div className="panel p-5 space-y-4">
            <h3 className="text-sm font-semibold text-ink">PDF Size Breakdown</h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-line bg-canvas p-3"><div className="label-sm">Total</div><div className="mt-1 text-lg font-semibold text-ink">{formatBytes(spaceReport.totalBytes)}</div></div>
              <div className="rounded-xl border border-line bg-canvas p-3"><div className="label-sm">Images ({spaceReport.imageCount})</div><div className="mt-1 text-lg font-semibold text-accent">{formatBytes(spaceReport.estimatedImageBytes)}</div></div>
              <div className="rounded-xl border border-line bg-canvas p-3"><div className="label-sm">Fonts ({spaceReport.fontCount})</div><div className="mt-1 text-lg font-semibold text-ink">{formatBytes(spaceReport.estimatedFontBytes)}</div></div>
              <div className="rounded-xl border border-line bg-canvas p-3"><div className="label-sm">Page Streams</div><div className="mt-1 text-lg font-semibold text-ink">{formatBytes(spaceReport.otherStreamBytes)}</div></div>
            </div>
            <ul className="space-y-1.5 text-xs text-ink-secondary list-disc pl-5">
              {spaceReport.recommendations.map((r, i) => <li key={i}>{r}</li>)}
            </ul>
          </div>
        )}

        {hashes && (
          <div className="panel p-5 space-y-3">
            <h3 className="text-sm font-semibold text-ink">Cryptographic File Integrity Hashes</h3>
            {(['sha256', 'sha1', 'md5', 'sha512'] as const).map((k) => (
              <div key={k} className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-ink-muted">
                  <span>{k}</span>
                  <button onClick={() => { void navigator.clipboard.writeText(hashes[k]); onToast('info', `Copied ${k.toUpperCase()}`); }} className="inline-flex items-center gap-1 text-accent hover:underline"><Copy className="h-3 w-3" /> Copy</button>
                </div>
                <div className="break-all rounded-lg border border-line bg-canvas px-3 py-2 font-mono text-[11px] text-ink">{hashes[k]}</div>
              </div>
            ))}
            <div className="pt-2 border-t border-line">
              <label className="label-sm mb-1 block">Verify against expected hash</label>
              <input value={expectedHash} onChange={(e) => setExpectedHash(e.target.value)} placeholder="Paste SHA-256 / SHA-1 / MD5 / SHA-512 hash…" className="input-field w-full font-mono text-xs" />
              {expectedHash.trim() && (
                <div className={`mt-2 text-xs font-medium ${Object.values(hashes).some((h) => h.toLowerCase() === expectedHash.trim().toLowerCase()) ? 'text-emerald-500' : 'text-rose-500'}`}>
                  {Object.values(hashes).some((h) => h.toLowerCase() === expectedHash.trim().toLowerCase()) ? '✓ Match confirmed! File is intact and authentic.' : '✗ Hash does not match any computed digest.'}
                </div>
              )}
            </div>
          </div>
        )}

        {piiFindings && (
          <div className="panel p-5 space-y-3">
            <h3 className="text-sm font-semibold text-ink">Detected PII ({piiFindings.length}) — Toggle items to permanently black out</h3>
            {pagesWithoutText.length > 0 && <ScannedPagesNotice pages={pagesWithoutText} />}
            {piiFindings.length === 0 ? (
              <p className="text-xs text-emerald-600 dark:text-emerald-400">No Aadhaar, PAN, card, SSN, email, or phone patterns detected in the text.</p>
            ) : (
              <div className="max-h-64 space-y-1.5 overflow-y-auto">
                {piiFindings.map((f) => (
                  <label key={f.id} className="flex items-center gap-2.5 rounded-lg border border-line bg-canvas px-3 py-2 text-xs">
                    <input
                      type="checkbox"
                      checked={selectedPii.has(f.id)}
                      onChange={() => setSelectedPii((prev) => { const n = new Set(prev); if (n.has(f.id)) n.delete(f.id); else n.add(f.id); return n; })}
                      className="accent-[#0f766e]"
                    />
                    <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-rose-500">{f.kind}</span>
                    <span className="font-mono text-ink">{f.match}</span>
                    <span className="ml-auto text-ink-muted">Page {f.pageNumber}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        )}

        {redactionCheck && (
          <div className="panel p-5 space-y-2">
            <div className={`flex items-center gap-2 text-sm font-semibold ${redactionCheck.suspiciousPages.length ? 'text-amber-500' : 'text-emerald-500'}`}>
              {redactionCheck.suspiciousPages.length ? <AlertTriangle className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" />}
              {redactionCheck.suspiciousPages.length ? `${redactionCheck.suspiciousPages.length} suspicious page(s) found` : 'Clean redaction check'}
            </div>
            <p className="text-xs text-ink-secondary">{redactionCheck.note}</p>
          </div>
        )}

        {privacyReport && (
          <div className="panel p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-ink flex items-center gap-2">
                {privacyReport.riskLevel === 'Low' ? <ShieldCheck className="h-4 w-4 text-emerald-500" /> : <ShieldAlert className="h-4 w-4 text-rose-500" />}
                Risk Level: {privacyReport.riskLevel}
              </span>
              <span className="text-xs text-ink-muted">PII: {privacyReport.piiFindings.length} · JS: {privacyReport.hasJavaScript ? 'Yes' : 'No'} · Embedded: {privacyReport.hasEmbeddedFiles ? 'Yes' : 'No'}</span>
            </div>
            {privacyReport.pagesWithoutText.length > 0 && <ScannedPagesNotice pages={privacyReport.pagesWithoutText} />}
            <div className="grid grid-cols-2 gap-2 text-xs text-ink-secondary">
              <div>Author metadata: <strong className="text-ink">{privacyReport.metadata.author || 'None'}</strong></div>
              <div>Creator tool: <strong className="text-ink">{privacyReport.metadata.creator || 'None'}</strong></div>
            </div>
          </div>
        )}

        {extractedText && (
          <div className="panel p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="label-sm">Extracted Output</span>
              <div className="flex gap-2">
                <button onClick={() => { void navigator.clipboard.writeText(extractedText); onToast('info', 'Copied to clipboard'); }} className="btn-ghost py-1 text-xs"><Copy className="h-3.5 w-3.5" /> Copy</button>
                <button onClick={() => downloadText(extractedText, `${baseName}.txt`)} className="btn-secondary py-1 text-xs"><Download className="h-3.5 w-3.5" /> Download .txt</button>
              </div>
            </div>
            <textarea readOnly value={extractedText} rows={12} className="input-field w-full font-mono text-xs" />
          </div>
        )}

        {extractedImages.length > 0 && (
          <div className="panel p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-ink">Extracted {extractedImages.length} Image(s)</span>
              <button
                onClick={async () => {
                  const filesArr = await Promise.all(extractedImages.map(async (im) => ({ name: im.filename, bytes: new Uint8Array(await im.blob.arrayBuffer()) })));
                  downloadBlob(await bundleFilesToZip(filesArr), `${baseName}_embedded_images.zip`);
                }}
                className="btn-primary py-1.5 text-xs"
              >
                <Download className="h-3.5 w-3.5" /> Download ZIP
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {extractedImages.map((img) => (
                <div key={img.filename} className="overflow-hidden rounded-lg border border-line bg-canvas p-2">
                  <img src={img.dataUrl} alt={img.filename} className="h-24 w-full object-contain" />
                  <button onClick={() => downloadBlob(img.blob, img.filename)} className="mt-1.5 w-full truncate text-[11px] font-medium text-accent hover:underline">
                    {img.filename}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
