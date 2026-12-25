import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { OpenDocument, SheetData } from '../types';
import { uid } from './format';
import { exportHtmlToDocx, exportSheetsToXlsx, parseDocxToHtml } from './officeEngine';

export async function createSamplePdfDoc(): Promise<OpenDocument> {
  const pdf = await PDFDocument.create();
  pdf.setTitle('OpenFolio Sample Report');
  pdf.setAuthor('OpenFolio');
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);

  const pages = [
    {
      title: 'Quarterly Product Review',
      subtitle: 'Sample PDF Document — Page 1 of 3',
      body: [
        'Welcome to OpenFolio! This is a real multi-page PDF generated locally inside your browser.',
        '',
        'You can use this document to try out:',
        '• PDF Annotation: add text, highlight passages, draw freehand, add arrows or sticky notes.',
        '• Page Controls: rotate, reorder, or delete pages, then download the saved PDF.',
        '• PDF to Images: export selected pages as PNG, JPEG, or WebP (individually or as ZIP).',
        '• Compress PDF: shrink file size with structural optimization or JPEG re-encoding.',
      ],
    },
    {
      title: 'Key Metrics & Performance',
      subtitle: 'Sample PDF Document — Page 2 of 3',
      body: [
        '100% Client-Side Privacy: Your files never leave your device.',
        'Zero Uploads: All conversions happen in memory using open-source libraries.',
        'Offline Ready: Once loaded, OpenFolio works even without an internet connection.',
        '',
        'Quarterly Snapshot:',
        '  Active Workspaces:  14,280  (+18% QoQ)',
        '  Documents Processed: 98,450 (+24% QoQ)',
        '  Avg Processing Time: 420 ms (-31% QoQ)',
      ],
    },
    {
      title: 'Next Steps & Checklist',
      subtitle: 'Sample PDF Document — Page 3 of 3',
      body: [
        '[ ] Annotate this checklist using the Pen, Highlighter, or Text tool.',
        '[ ] Add your signature stamp via the Image button in the toolbar.',
        '[ ] Rotate or reorder pages in the thumbnail sidebar.',
        '[ ] Click Save PDF to download a real flattened PDF with your changes.',
      ],
    },
  ];

  for (const p of pages) {
    const page = pdf.addPage([595.28, 841.89]);
    // Header accent bar
    page.drawRectangle({ x: 0, y: 800, width: 595.28, height: 42, color: rgb(0.06, 0.46, 0.43) });
    page.drawText('OPENFOLIO SAMPLE', {
      x: 52,
      y: 816,
      size: 10,
      font: bold,
      color: rgb(0.85, 0.99, 0.96),
    });

    page.drawText(p.title, {
      x: 52,
      y: 730,
      size: 26,
      font: bold,
      color: rgb(0.09, 0.09, 0.11),
    });
    page.drawText(p.subtitle, {
      x: 52,
      y: 702,
      size: 11,
      font: regular,
      color: rgb(0.45, 0.45, 0.48),
    });
    page.drawLine({
      start: { x: 52, y: 686 },
      end: { x: 543, y: 686 },
      thickness: 1,
      color: rgb(0.88, 0.88, 0.86),
    });

    let y = 650;
    for (const line of p.body) {
      if (!line) {
        y -= 14;
        continue;
      }
      page.drawText(line, {
        x: 52,
        y,
        size: 12.5,
        font: regular,
        color: rgb(0.2, 0.2, 0.22),
      });
      y -= 24;
    }

    // Visual summary box on page 2
    if (p.title.includes('Metrics')) {
      const bars = [
        { label: 'Q1', h: 65, color: rgb(0.6, 0.85, 0.82) },
        { label: 'Q2', h: 95, color: rgb(0.32, 0.72, 0.68) },
        { label: 'Q3', h: 122, color: rgb(0.12, 0.58, 0.54) },
        { label: 'Q4', h: 158, color: rgb(0.06, 0.46, 0.43) },
      ];
      page.drawRectangle({
        x: 52,
        y: 230,
        width: 491,
        height: 215,
        color: rgb(0.97, 0.97, 0.96),
        borderColor: rgb(0.88, 0.88, 0.86),
        borderWidth: 1,
      });
      page.drawText('Growth Trend (Illustrative)', {
        x: 72,
        y: 418,
        size: 12,
        font: bold,
        color: rgb(0.2, 0.2, 0.22),
      });
      bars.forEach((b, i) => {
        const bx = 92 + i * 112;
        page.drawRectangle({ x: bx, y: 262, width: 64, height: b.h, color: b.color });
        page.drawText(b.label, {
          x: bx + 22,
          y: 244,
          size: 10,
          font: bold,
          color: rgb(0.4, 0.4, 0.42),
        });
      });
    }

    // Footer
    page.drawText('Generated locally with OpenFolio (MIT Open Source)', {
      x: 52,
      y: 36,
      size: 9,
      font: regular,
      color: rgb(0.55, 0.55, 0.58),
    });
  }

  const bytes = await pdf.save({ useObjectStreams: true });
  return {
    id: uid('doc'),
    name: 'OpenFolio_Sample_Report.pdf',
    kind: 'pdf',
    ext: 'pdf',
    mimeType: 'application/pdf',
    originalSize: bytes.byteLength,
    bytes,
    dirty: false,
    updatedAt: Date.now(),
  };
}

export async function createSampleDocxDoc(): Promise<OpenDocument> {
  const sampleHtml = `
    <h1>Project Brief: OpenFolio Studio</h1>
    <p>This is a live, editable <strong>Word (.docx)</strong> document loaded directly in your browser. Edit headings, paragraphs, formatting, links, and tables — then export right back to <code>.docx</code>, <code>.pdf</code>, <code>.html</code>, or <code>.md</code>.</p>
    <h2>Objectives</h2>
    <ul>
      <li>Provide fast, privacy-first PDF creation, extraction, and compression.</li>
      <li>Allow anyone to open, inspect, and edit <strong>DOCX, ODT, XLSX, CSV, PPTX, Markdown, and text</strong> files.</li>
      <li>Run 100% locally in the browser with zero server uploads.</li>
    </ul>
    <h2>Milestone Schedule</h2>
    <table>
      <thead>
        <tr>
          <th>Phase</th>
          <th>Deliverable</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Phase 1</td>
          <td>Images ↔ PDF &amp; PDF Compression</td>
          <td>Complete</td>
        </tr>
        <tr>
          <td>Phase 2</td>
          <td>PDF Annotator &amp; Page Organizer</td>
          <td>Complete</td>
        </tr>
        <tr>
          <td>Phase 3</td>
          <td>Universal Document Editor (DOCX / XLSX / MD / PPTX)</td>
          <td>Active</td>
        </tr>
      </tbody>
    </table>
    <blockquote>“Simplicity and local ownership turn everyday document chores into calm, effortless work.”</blockquote>
  `.trim();

  const bytes = await exportHtmlToDocx(sampleHtml, 'Project Brief');
  const parsed = await parseDocxToHtml(bytes);

  return {
    id: uid('doc'),
    name: 'Project_Brief.docx',
    kind: 'docx',
    ext: 'docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    originalSize: bytes.byteLength,
    bytes,
    html: parsed.html,
    dirty: false,
    updatedAt: Date.now(),
  };
}

export function createSampleSpreadsheetDoc(): OpenDocument {
  const sheets: SheetData[] = [
    {
      name: 'Budget 2026',
      rows: [
        ['Category', 'Q1', 'Q2', 'Q3', 'Q4', 'Total'],
        ['Hosting', '120', '120', '140', '140', '=SUM(B2:E2)'],
        ['Design Tools', '45', '45', '45', '45', '=SUM(B3:E3)'],
        ['Domain & SSL', '32', '0', '0', '0', '=SUM(B4:E4)'],
        ['Testing Devices', '250', '0', '180', '0', '=SUM(B5:E5)'],
        ['Total Spend', '=SUM(B2:B5)', '=SUM(C2:C5)', '=SUM(D2:D5)', '=SUM(E2:E5)', '=SUM(F2:F5)'],
        ['Average', '=AVG(B2:B5)', '=AVG(C2:C5)', '=AVG(D2:D5)', '=AVG(E2:E5)', '=AVG(F2:F5)'],
      ],
    },
    {
      name: 'Tasks',
      rows: [
        ['Task', 'Owner', 'Priority', 'Done'],
        ['Finalize icon set', 'Maya', 'Medium', 'Yes'],
        ['Test large PDF compression', 'Liam', 'High', 'Yes'],
        ['Write open-source README', 'Noah', 'Low', 'No'],
        ['Check mobile toolbar layout', 'Aria', 'High', 'Yes'],
      ],
    },
  ];
  const bytes = exportSheetsToXlsx(sheets);
  return {
    id: uid('doc'),
    name: 'Budget_2026.xlsx',
    kind: 'spreadsheet',
    ext: 'xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    originalSize: bytes.byteLength,
    bytes,
    sheets,
    dirty: false,
    updatedAt: Date.now(),
  };
}

export function createBlankDoc(kind: 'docx' | 'spreadsheet' | 'markdown' | 'text'): OpenDocument {
  if (kind === 'docx') {
    return {
      id: uid('doc'),
      name: 'Untitled_Document.docx',
      kind: 'docx',
      ext: 'docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      originalSize: 0,
      html: '<h1>Untitled Document</h1><p>Start writing here...</p>',
      dirty: false,
      updatedAt: Date.now(),
    };
  }
  if (kind === 'spreadsheet') {
    return {
      id: uid('doc'),
      name: 'Untitled_Sheet.xlsx',
      kind: 'spreadsheet',
      ext: 'xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      originalSize: 0,
      sheets: [
        {
          name: 'Sheet1',
          rows: Array.from({ length: 12 }, () => Array(6).fill('')),
        },
      ],
      dirty: false,
      updatedAt: Date.now(),
    };
  }
  if (kind === 'markdown') {
    return {
      id: uid('doc'),
      name: 'notes.md',
      kind: 'markdown',
      ext: 'md',
      mimeType: 'text/markdown',
      originalSize: 0,
      text: `# Untitled Notes\n\nWrite Markdown here and see a **live preview** side-by-side.\n\n- [x] Edit smoothly\n- [ ] Export to PDF, HTML, DOCX, or Markdown\n\n| Column A | Column B |\n| --- | --- |\n| Value 1 | Value 2 |\n`,
      dirty: false,
      updatedAt: Date.now(),
    };
  }
  return {
    id: uid('doc'),
    name: 'untitled.txt',
    kind: 'text',
    ext: 'txt',
    mimeType: 'text/plain',
    originalSize: 0,
    text: '',
    dirty: false,
    updatedAt: Date.now(),
  };
}
