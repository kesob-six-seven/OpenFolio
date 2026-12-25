import { PDFDocument } from 'pdf-lib';

export const PASSWORD_REQUIRED_MESSAGE =
  'This PDF is password-protected. Unlock it with the Remove Password tool first, then try again.';

const INVALID_PDF_MESSAGE = 'This file is damaged or is not a valid PDF. Try Repair PDF.';

/**
 * Decrypts a PDF losslessly (text, links and forms are kept) and returns plain bytes.
 * Supports RC4 40/128-bit and AES 128/256-bit. The decrypting parser is only downloaded when needed.
 */
export async function decryptPdf(bytes: Uint8Array, password: string): Promise<Uint8Array> {
  const lib = await import('@cantoo/pdf-lib');
  let doc: Awaited<ReturnType<typeof lib.PDFDocument.load>>;
  try {
    doc = await lib.PDFDocument.load(bytes, { password, updateMetadata: false });
  } catch (e) {
    if (/password/i.test((e as Error).message)) {
      throw new Error(password ? 'Incorrect password. Please try again.' : PASSWORD_REQUIRED_MESSAGE);
    }
    throw e;
  }
  return doc.save({ useObjectStreams: true });
}

/**
 * Opens a PDF for editing. Files that are only restricted (empty user password) are decrypted
 * transparently; files that need a password fail with a clear message instead of producing
 * corrupt output.
 */
export async function openPdf(bytes: Uint8Array): Promise<PDFDocument> {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  } catch {
    throw new Error(INVALID_PDF_MESSAGE);
  }
  if (doc.isEncrypted) {
    doc = await PDFDocument.load(await decryptPdf(bytes, ''), { updateMetadata: false });
  }
  let count = 0;
  try {
    count = doc.getPageCount();
  } catch {
    // Page tree is missing or damaged
  }
  if (count === 0) throw new Error(INVALID_PDF_MESSAGE);
  return doc;
}

export async function isPdfEncrypted(bytes: Uint8Array): Promise<boolean> {
  return (await PDFDocument.load(bytes, { ignoreEncryption: true })).isEncrypted;
}
