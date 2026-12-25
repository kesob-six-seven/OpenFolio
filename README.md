<div align="center">

<img src="docs/logo.svg" width="64" height="64" alt="OpenFolio Logo" />

# OpenFolio

**74 free, open-source PDF & universal document tools running 100% locally in your browser.**

No uploads. No watermarks. No sign-ups. Works offline once loaded.

**[🚀 Try Live App → openfolio-nine.vercel.app](https://openfolio-nine.vercel.app/)**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-Vercel-0f766e?style=flat-square)](https://openfolio-nine.vercel.app/)
[![License: MIT](https://img.shields.io/badge/License-MIT-0f766e.svg?style=flat-square)](./LICENSE)
[![React 18](https://img.shields.io/badge/React-18-14b8a6.svg?style=flat-square)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-0f766e.svg?style=flat-square)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-6-0d9488.svg?style=flat-square)](https://vite.dev)
[![100% Client-Side](https://img.shields.io/badge/Privacy-100%25%20Client--Side-10b981.svg?style=flat-square)](#privacy)

</div>

---

## Screenshots

### Minimal Dashboard (Dark & Light Modes)

| Dark Mode | Light Mode |
| :---: | :---: |
| ![OpenFolio Dashboard Dark Mode](docs/screenshots/dashboard-dark.png) | ![OpenFolio Dashboard Light Mode](docs/screenshots/dashboard-light.png) |

### All 74 Tools Organized by Category

![OpenFolio 74 PDF and Document Tools Grid](docs/screenshots/tools-grid.png)

### Universal Multi-Tab Document Editors

| PDF Viewer & Annotator | Word (.docx) Rich-Text Editor | Spreadsheet (.xlsx / .csv) Editor |
| :---: | :---: | :---: |
| ![PDF Editor](docs/screenshots/pdf-editor.png) | ![DOCX Editor](docs/screenshots/docx-editor.png) | ![XLSX Editor](docs/screenshots/xlsx-editor.png) |

### Live Previews & Batch Tools

| Add Watermark (Live A4 Preview) | Batch Image Compressor |
| :---: | :---: |
| ![Add Watermark Live A4 Preview](docs/screenshots/watermark-preview.png) | ![Batch Image Compressor](docs/screenshots/image-compressor.png) |

---

## Complete Feature Suite (74 Tools Across 9 Categories)

### Scan & Workflow (2)
- **Scan Document** — Camera capture or photo upload with enhanced B&W / high-contrast document filters → PDF.
- **PDF Workflow Builder** — Upload once and chain operations (Compress, Rotate, Watermark, Page Numbers, Grayscale, Flatten) in sequence.

### Page Management (17)
- **Merge PDFs** · **Alternate & Mix PDF** · **Compress PDF** (*Lossless Structural* & *Smart Raster* with before/after comparison) · **Why Is My PDF So Big?**
- **Split PDF** · **Split PDF by Text** · **Split PDF by Bookmarks** · **Split PDF in Half** (page halves or vertical/horizontal slice) · **Split PDF by Size**
- **Delete PDF Pages** (with blank-page detection) · **Extract PDF Pages** · **Organize Pages** · **Rotate PDF** · **Flip PDF**
- **Multiple Pages Per Sheet** (2 / 4 / 6 / 9 / 16-up) · **Crop & Resize** · **PDF to ZIP**

### Edit & Annotate (14)
- **Edit PDF & Add Signature** — Zoom, thumbnails, text search, rotate/reorder/delete pages, text boxes (with optional whiteout background), pen, highlighter, rectangle, ellipse, arrow, sticky notes, image stamps, drawn signatures, Undo/Redo, and real flattened PDF export.
- **Sign PDF** (draw or type) · **Text to Handwriting** · **PDF to Handwriting** · **Handwriting to PDF (OCR)** · **Thumbmark Maker** (clean transparent PNG)
- **Fill PDF Form** (AcroForm text, checkbox, dropdown read/fill/flatten) · **Redact PDF** (permanent raster burn-in)
- **Add Watermark** *(live A4 preview)* · **Add Page Numbers** *(live A4 preview)* · **Bates Numbering** (continuous across multiple PDFs) · **Headers & Footers** *(live preview)*
- **Flatten PDF** · **Invert PDF Colours** (Dark / Sepia / Grayscale / High Contrast)

### Create & Convert → PDF (12)
- **Word to PDF** (`.docx` / `.doc` / `.odt`) · **Images to PDF** (PNG/JPG/WebP/GIF/BMP/SVG with drag-reorder, rotate, margins, quality) · **TXT to PDF**
- **Excel to PDF** · **PowerPoint to PDF** · **HTML to PDF** · **Create PDF** (rich-text editor) · **Markdown to PDF**
- **Resume Builder** (3 templates + selectable PDF & LaTeX `.tex` export) · **CSV ↔ PDF Converter** · **Voice to PDF (Dictation)** · **eBook to PDF** (`.epub` / `.txt` / `.html`)

### Convert → Other (12)
- **PDF to Word** (`.docx`) · **PDF to JPG / PNG / WebP** (individual or ZIP) · **PDF to TIFF** (multi-page baseline TIFF encoder)
- **Edit PDF Metadata** · **Extract Images from PDF** · **PDF to Excel** (`.xlsx`) · **PDF to PowerPoint** (`.pptx`)
- **Extract Text** · **PDF to HTML** (semantic or pixel-accurate) · **PDF to Audio** (SpeechSynthesis) · **PDF to EPUB**
- **Batch Image Compressor** — Bulk resize, compress & convert PNG/JPG/WebP, download ZIP, or turn straight into PDF.

### Security & Privacy (7)
- **Encrypt PDF** (real RC4 128-bit encryption via `@pdfsmaller/pdf-encrypt-lite`) · **Remove Password** · **Unlock PDF**
- **Auto-Redact PII** (Aadhaar, PAN, Email, Phone, Card, SSN) · **Redaction Checker** · **Privacy Risk Scanner**
- **Fingerprint Generator** (SHA-256, SHA-1, SHA-512, pure-TS MD5 + expected-hash verifier)

### AI & Comparison Tools (5)
- **Chat with PDF (AI)** — Offline local TF-IDF cited Q&A (optional BYO OpenAI-compatible API key).
- **AI PDF Summarizer** — On-device extractive summary, bullet takeaways, keywords, and reading time.
- **Searchable PDF (OCR)** — Local `tesseract.js` OCR adding an invisible selectable text layer.
- **Compare PDFs** — Side-by-side viewer with magenta pixel diff overlay and line-by-line text diff.
- **Repair PDF** — Strips corrupt header bytes and rebuilds via `pdf-lib` or `pdf.js` fallback.

### Business (3)
- **GST Invoice Generator** — CGST / SGST / IGST, HSN/SAC codes, seller/buyer GSTIN → PDF invoice.
- **POS Bill Generator** — Product catalog (saved locally), cart, GST calculation, thermal 80mm receipt print & **PDF download**.
- **GST Filing Prep** — Auto-compress and split PDFs under 2 / 5 / 10 MB portal limits.

### Collaborate & Share (2)
- **P2P File Share** — Serverless browser-to-browser WebRTC DataChannel file transfer (offer/answer pairing, zero server upload).
- **Collab Whiteboard** — Drawing canvas with PNG/PDF export and optional serverless WebRTC P2P sync.

### Universal Multi-Tab Document Studio
Open multiple files side-by-side in tabs — **`.pdf`**, **`.docx`**, **`.odt`**, **`.doc`** (recovery), **`.xlsx` / `.xls` / `.csv` / `.tsv` / `.ods`** (with live formulas: `SUM`, `AVERAGE`, `MIN`, `MAX`, `COUNT`, `ROUND`, `IF`, text and cross-sheet references…), **`.pptx`**, **`.md`**, **`.html`**, **`.json` / `.xml` / `.yaml` / code / `.txt`**, and **images**.

---

## Privacy

- **Zero backend server**: Every file is processed in browser memory.
- **Offline-ready PDF worker**: `pdf.js` worker is bundled directly in `dist/assets/`.
- **Local recent history**: Stored only in your browser's IndexedDB (clearable anytime). Edits to open documents are kept there too, up to 18 MB per file.
- **External requests only on explicit opt-in**:
  - `Searchable PDF (OCR)` / `Handwriting to PDF` downloads Tesseract language data (`~4–15 MB`) on first run.
  - `Chat with PDF (AI)` calls an external API **only** if you enter your own API key.
  - `P2P File Share` / `Collab Whiteboard` sync contacts a public STUN server (Google) to find a direct route to your peer. Files go straight to the peer.

## Honest Format Notes
- **PDF Editing**: Flattens annotations, whiteout boxes, signatures, and page reordering/rotation into a real PDF on save (does not reflow existing embedded PDF paragraphs).
- **Redaction**: Uses raster burn-in so underlying characters cannot be copied or recovered.
- **ODT / PPTX / legacy `.doc`**: Open in editable content mode rather than exact desktop Office pixel fidelity.
- **Voice to PDF (Dictation)**: Uses browser SpeechRecognition (best in Chrome/Edge) or pasted transcripts.

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl + K` / `⌘ + K` | Quick Command Palette (search all 74 tools) |
| `Ctrl + O` / `⌘ + O` | Open any local file |
| `Ctrl + Z` / `Ctrl + Y` | Undo / Redo inside editors |
| `Delete` | Remove selected annotation in PDF Editor |
| `Double-click tab` | Rename spreadsheet worksheet tab |
| `Drop anywhere` | Drag any file onto the window to open it instantly |

---

## Getting Started

```bash
git clone https://github.com/kesob-six-seven/OpenFolio.git
cd OpenFolio
npm install
npm run dev
```

Build for production:

```bash
npm run build
npm run preview
```

## Deploying to Vercel

`vercel.json` holds all the settings (Vite build, `dist` output, app routes, caching and security headers), so no dashboard changes are needed. A push to the production branch updates the live link; pushes to other branches get their own preview link.

## Tech Stack
- **UI**: React 18, TypeScript 5, Vite 6, Tailwind CSS 3, Lucide Icons
- **PDF**: `pdf-lib`, `pdfjs-dist`, `@pdfsmaller/pdf-encrypt-lite`, `@cantoo/pdf-lib` (opening password-protected files), `html2canvas`
- **Office & Docs**: `@tiptap/react`, `mammoth`, `docx`, SheetJS (via `@e965/xlsx`), `jszip`, `marked`, `dompurify`
- **OCR & P2P**: `tesseract.js`, WebRTC DataChannels, Web Crypto API

## License

MIT — see [LICENSE](./LICENSE).
