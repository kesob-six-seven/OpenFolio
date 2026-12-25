<div align="center">

<img src="docs/logo.svg" width="72" height="72" alt="OpenFolio logo" />

# OpenFolio

**74 free PDF and document tools that run entirely in your browser.**

No uploads. No sign-up. No watermarks. Works offline after the first visit.

### [Open the live app →](https://openfolio-nine.vercel.app/)

[![CI](https://github.com/kesob-six-seven/OpenFolio/actions/workflows/ci.yml/badge.svg)](https://github.com/kesob-six-seven/OpenFolio/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-0f766e.svg)](./LICENSE)
[![React 18](https://img.shields.io/badge/React-18-14b8a6.svg)](https://react.dev)
[![TypeScript 5](https://img.shields.io/badge/TypeScript-5-0f766e.svg)](https://www.typescriptlang.org)

<br />

![OpenFolio dashboard](docs/screenshots/dashboard-dark.png)

</div>

## Why OpenFolio

- **Private.** Your files are opened and edited on your own device. There is no server that receives them.
- **Complete.** Edit, sign, merge, split, compress, convert, redact, OCR and compare, all in one place.
- **More than PDF.** Word, Excel, PowerPoint, Markdown, code and images open in tabs, side by side.
- **Safe to experiment.** Undo covers page changes too, and edits are kept in Recent files on your device.
- **Any language.** Hindi, ₹ and other scripts work in annotations, forms, invoices and OCR.

## Screenshots

### Edit PDFs

Highlight, draw, type, sign, and reorder pages. Save a normal PDF that opens anywhere.

![PDF editor with a highlight, an arrow, a text note and a box around a chart bar](docs/screenshots/pdf-editor.png)

### Work with Word and Excel files

| Word documents | Spreadsheets with live formulas |
| :---: | :---: |
| ![Word document editor](docs/screenshots/docx-editor.png) | ![Spreadsheet editor](docs/screenshots/xlsx-editor.png) |

### Protect and check documents

| Find and black out personal data | See what changed between two PDFs |
| :---: | :---: |
| ![Auto-redact tool listing an email, a phone number and a card number](docs/screenshots/auto-redact.png) | ![Text comparison of two contract versions](docs/screenshots/compare-pdfs.png) |

### Get everyday jobs done

| GST invoices | Watermarks with live preview |
| :---: | :---: |
| ![GST invoice generator](docs/screenshots/gst-invoice.png) | ![Watermark tool](docs/screenshots/watermark-preview.png) |

<details>
<summary><strong>More: tool list, light theme and phone layout</strong></summary>

<br />

![All tools by category](docs/screenshots/tools-grid.png)

![Dashboard in the light theme](docs/screenshots/dashboard-light.png)

<img src="docs/screenshots/mobile.png" width="300" alt="OpenFolio on a phone" />

</details>

## All 74 tools

<details>
<summary><strong>Scan &amp; Workflow</strong> (2 tools)</summary>

- **Scan Document** — Camera capture or photo upload with enhanced B&W / high-contrast document filters → PDF.
- **PDF Workflow Builder** — Upload once and chain operations (Compress, Rotate, Watermark, Page Numbers, Grayscale, Flatten) in sequence.

</details>

<details>
<summary><strong>Page Management</strong> (17 tools)</summary>

- **Merge PDFs** · **Alternate & Mix PDF** · **Compress PDF** (*Lossless Structural* & *Smart Raster* with before/after comparison) · **Why Is My PDF So Big?**
- **Split PDF** · **Split PDF by Text** · **Split PDF by Bookmarks** · **Split PDF in Half** (page halves or vertical/horizontal slice) · **Split PDF by Size**
- **Delete PDF Pages** (with blank-page detection) · **Extract PDF Pages** · **Organize Pages** · **Rotate PDF** · **Flip PDF**
- **Multiple Pages Per Sheet** (2 / 4 / 6 / 9 / 16-up) · **Crop & Resize** · **PDF to ZIP**

</details>

<details>
<summary><strong>Edit &amp; Annotate</strong> (14 tools)</summary>

- **Edit PDF & Add Signature** — Zoom, thumbnails, text search, rotate/reorder/delete pages, text boxes (with optional whiteout background), pen, highlighter, rectangle, ellipse, arrow, sticky notes, image stamps, drawn signatures, Undo/Redo, and real flattened PDF export.
- **Sign PDF** (draw or type) · **Text to Handwriting** · **PDF to Handwriting** · **Handwriting to PDF (OCR)** · **Thumbmark Maker** (clean transparent PNG)
- **Fill PDF Form** (AcroForm text, checkbox, dropdown read/fill/flatten) · **Redact PDF** (permanent raster burn-in)
- **Add Watermark** *(live A4 preview)* · **Add Page Numbers** *(live A4 preview)* · **Bates Numbering** (continuous across multiple PDFs) · **Headers & Footers** *(live preview)*
- **Flatten PDF** · **Invert PDF Colours** (Dark / Sepia / Grayscale / High Contrast)

</details>

<details>
<summary><strong>Create &amp; Convert → PDF</strong> (12 tools)</summary>

- **Word to PDF** (`.docx` / `.doc` / `.odt`) · **Images to PDF** (PNG/JPG/WebP/GIF/BMP/SVG with drag-reorder, rotate, margins, quality) · **TXT to PDF**
- **Excel to PDF** · **PowerPoint to PDF** · **HTML to PDF** · **Create PDF** (rich-text editor) · **Markdown to PDF**
- **Resume Builder** (3 templates + selectable PDF & LaTeX `.tex` export) · **CSV ↔ PDF Converter** · **Voice to PDF (Dictation)** · **eBook to PDF** (`.epub` / `.txt` / `.html`)

</details>

<details>
<summary><strong>Convert → Other</strong> (12 tools)</summary>

- **PDF to Word** (`.docx`) · **PDF to JPG / PNG / WebP** (individual or ZIP) · **PDF to TIFF** (multi-page baseline TIFF encoder)
- **Edit PDF Metadata** · **Extract Images from PDF** · **PDF to Excel** (`.xlsx`) · **PDF to PowerPoint** (`.pptx`)
- **Extract Text** · **PDF to HTML** (semantic or pixel-accurate) · **PDF to Audio** (SpeechSynthesis) · **PDF to EPUB**
- **Batch Image Compressor** — Bulk resize, compress & convert PNG/JPG/WebP, download ZIP, or turn straight into PDF.

</details>

<details>
<summary><strong>Security &amp; Privacy</strong> (7 tools)</summary>

- **Encrypt PDF** (real RC4 128-bit encryption via `@pdfsmaller/pdf-encrypt-lite`) · **Remove Password** · **Unlock PDF**
- **Auto-Redact PII** (Aadhaar, PAN, Email, Phone, Card, SSN) · **Redaction Checker** · **Privacy Risk Scanner**
- **Fingerprint Generator** (SHA-256, SHA-1, SHA-512, pure-TS MD5 + expected-hash verifier)

</details>

<details>
<summary><strong>AI &amp; Comparison Tools</strong> (5 tools)</summary>

- **Chat with PDF (AI)** — Offline local TF-IDF cited Q&A (optional BYO OpenAI-compatible API key).
- **AI PDF Summarizer** — On-device extractive summary, bullet takeaways, keywords, and reading time.
- **Searchable PDF (OCR)** — Local `tesseract.js` OCR adding an invisible selectable text layer.
- **Compare PDFs** — Side-by-side viewer with magenta pixel diff overlay and line-by-line text diff.
- **Repair PDF** — Strips corrupt header bytes and rebuilds via `pdf-lib` or `pdf.js` fallback.

</details>

<details>
<summary><strong>Business</strong> (3 tools)</summary>

- **GST Invoice Generator** — CGST / SGST / IGST, HSN/SAC codes, amount in words, seller/buyer GSTIN → PDF invoice.
- **POS Bill Generator** — Product catalog (saved locally), cart, GST calculation, thermal 80mm receipt print & **PDF download**.
- **GST Filing Prep** — Auto-compress and split PDFs under 2 / 5 / 10 MB portal limits.

</details>

<details>
<summary><strong>Collaborate &amp; Share</strong> (2 tools)</summary>

- **P2P File Share** — Serverless browser-to-browser WebRTC DataChannel file transfer (offer/answer pairing, zero server upload).
- **Collab Whiteboard** — Drawing canvas with PNG/PDF export and optional serverless WebRTC P2P sync.

</details>

### Files you can open and edit

| Type | Formats |
| --- | --- |
| PDF | `.pdf` |
| Documents | `.docx`, `.odt`, `.doc` (text recovery) |
| Spreadsheets | `.xlsx`, `.xls`, `.ods`, `.csv`, `.tsv`, with formulas such as `SUM`, `AVERAGE`, `IF`, `ROUND` and references to other sheets |
| Presentations | `.pptx` |
| Text and code | `.md`, `.html`, `.json`, `.xml`, `.yaml`, `.txt` and most code files |
| Images | `.png`, `.jpg`, `.webp`, `.gif`, `.bmp`, `.svg`, `.avif` |

## Privacy

Files are processed in browser memory. Recent files, including your edits (up to 18 MB per file), are kept in your browser's own storage, and you can clear them at any time.

The app contacts another server in only three cases, each started by you:

| Feature | What it contacts |
| --- | --- |
| OCR tools | Downloads the Tesseract engine and language data (about 4–15 MB) on first use. Your pages are not sent. |
| Chat with PDF | Calls an AI service **only** if you enter your own API key. The document text is then sent to that service. |
| P2P File Share and Whiteboard sync | Uses a public STUN server (Google) to find a direct route. Files go straight to the other person. |

## Good to know

- **PDF editing** adds to pages and rearranges them. It does not rewrite existing paragraphs.
- **Redaction** turns redacted PDFs into images, so the hidden text cannot be recovered. The remaining text can no longer be selected.
- **PDFs made from Markdown, HTML, eBooks and spreadsheets** are also images, so their text cannot be selected.
- **Encryption** uses 128-bit RC4, which works in almost every reader but is dated. For highly sensitive files, use a dedicated encryption tool.
- **ODT, PPTX and old `.doc` files** open for content editing, not with the exact Office layout.
- **Dictation** depends on the browser. It works best in Chrome and Edge, which may process speech on their own servers.

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl + K` / `⌘ + K` | Quick Command Palette (search all 74 tools) |
| `Ctrl + O` / `⌘ + O` | Open any local file |
| `Ctrl + Z` / `Ctrl + Y` | Undo / redo in the editors, including page moves and deletions |
| `Delete` | Remove selected annotation in PDF Editor |
| `Double-click tab` | Rename spreadsheet worksheet tab |
| `Drop anywhere` | Drag any file onto the window to open it instantly |

## Getting started

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
git clone https://github.com/kesob-six-seven/OpenFolio.git
cd OpenFolio
npm install
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the app for development |
| `npm test` | Runs the unit tests |
| `npm run typecheck` | Checks the types |
| `npm run build` | Creates the production version in `dist/` |
| `npm run preview` | Serves the production version locally |

### Project layout

```text
src/
  components/   Pages, editors and tools
  data/         The catalogue of all 74 tools
  lib/          PDF, Office, formula and storage code
  sw.js         Offline support
tests/          Unit tests
```

### Deploying

`vercel.json` holds all the settings, so importing the repository into [Vercel](https://vercel.com) is enough. A push to `main` updates the live app; other branches get a preview link. Any static host works too: serve `dist/` and send unknown paths to `index.html`.

## Built with

[React](https://react.dev), [Vite](https://vite.dev), [Tailwind CSS](https://tailwindcss.com), [pdf-lib](https://pdf-lib.js.org), [pdf.js](https://mozilla.github.io/pdf.js/), [`@cantoo/pdf-lib`](https://www.npmjs.com/package/@cantoo/pdf-lib), [Tiptap](https://tiptap.dev), [mammoth](https://github.com/mwilliamson/mammoth.js), [docx](https://docx.js.org), [SheetJS](https://sheetjs.com) (via `@e965/xlsx`), [Tesseract.js](https://tesseract.projectnaptha.com) and [Lucide](https://lucide.dev).

## Contributing

Bug reports and pull requests are welcome. For a bug, include the tool name, your browser, and a sample file without private data. Before opening a pull request, run `npm test` and `npm run build`.

## License

[MIT](./LICENSE)
