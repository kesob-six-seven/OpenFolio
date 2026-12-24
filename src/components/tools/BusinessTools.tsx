import React, { useState } from 'react';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { ArrowLeft, Download, Plus, Trash2, Printer, Loader2 } from 'lucide-react';
import type { ToolDefinition } from '../../data/toolsCatalog';
import { compressPdf } from '../../lib/pdfTools';
import { splitPdfBySize } from '../../lib/pdfAdvanced';
import { downloadBlob, downloadBytes, fileToUint8Array, formatBytes, stripExtension, uid } from '../../lib/format';
import { DropZone } from '../ui/DropZone';
import { ToolIcon } from './ToolIcon';

interface BusinessToolsProps {
  tool: ToolDefinition;
  onBack: () => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, desc?: string) => void;
}

interface InvoiceItem {
  id: string;
  desc: string;
  hsn: string;
  qty: number;
  rate: number;
  gstPct: number;
}

interface PosProduct {
  id: string;
  name: string;
  price: number;
  gstPct: number;
}

const DEFAULT_PRODUCTS: PosProduct[] = [
  { id: 'p1', name: 'Coffee Latte', price: 180, gstPct: 5 },
  { id: 'p2', name: 'Artisan Croissant', price: 140, gstPct: 5 },
  { id: 'p3', name: 'Notebook A5', price: 250, gstPct: 12 },
  { id: 'p4', name: 'Gel Pen Set', price: 120, gstPct: 18 },
];

export const BusinessTools: React.FC<BusinessToolsProps> = ({ tool, onBack, onToast }) => {
  const [busy, setBusy] = useState(false);

  // === GST Invoice ===
  const [inv, setInv] = useState({
    sellerName: 'Acme Studio Pvt Ltd',
    sellerGstin: '29ABCDE1234F1Z5',
    sellerAddr: 'MG Road, Bengaluru 560001',
    buyerName: 'Client Innovations LLP',
    buyerGstin: '27XYZAB5678G1Z2',
    buyerAddr: 'Bandra Kurla Complex, Mumbai',
    invoiceNo: 'INV-2026-0042',
    date: new Date().toISOString().slice(0, 10),
    interState: false,
    notes: 'UPI: acmestudio@upi · Thank you for your business!',
  });
  const [items, setItems] = useState<InvoiceItem[]>([
    { id: uid('it'), desc: 'UI/UX Design Consultation', hsn: '998314', qty: 2, rate: 8500, gstPct: 18 },
    { id: uid('it'), desc: 'Frontend Development Sprint', hsn: '998313', qty: 1, rate: 25000, gstPct: 18 },
  ]);

  const subtotal = items.reduce((s, i) => s + i.qty * i.rate, 0);
  const totalTax = items.reduce((s, i) => s + (i.qty * i.rate * i.gstPct) / 100, 0);
  const grandTotal = subtotal + totalTax;

  const exportGstInvoicePdf = async () => {
    setBusy(true);
    try {
      const doc = await PDFDocument.create();
      const page = doc.addPage([595.28, 841.89]);
      const bold = await doc.embedFont(StandardFonts.HelveticaBold);
      const reg = await doc.embedFont(StandardFonts.Helvetica);

      page.drawRectangle({ x: 0, y: 780, width: 595.28, height: 62, color: rgb(0.06, 0.46, 0.43) });
      page.drawText('TAX INVOICE (GST)', { x: 42, y: 804, size: 18, font: bold, color: rgb(1, 1, 1) });
      page.drawText(`#${inv.invoiceNo}  |  Date: ${inv.date}`, { x: 360, y: 806, size: 10, font: reg, color: rgb(0.9, 1, 0.98) });

      page.drawText('FROM:', { x: 42, y: 748, size: 9, font: bold, color: rgb(0.45, 0.45, 0.5) });
      page.drawText(inv.sellerName, { x: 42, y: 733, size: 12, font: bold });
      page.drawText(`GSTIN: ${inv.sellerGstin}`, { x: 42, y: 718, size: 9.5, font: reg });
      page.drawText(inv.sellerAddr, { x: 42, y: 704, size: 9.5, font: reg });

      page.drawText('BILL TO:', { x: 320, y: 748, size: 9, font: bold, color: rgb(0.45, 0.45, 0.5) });
      page.drawText(inv.buyerName, { x: 320, y: 733, size: 12, font: bold });
      page.drawText(`GSTIN: ${inv.buyerGstin}`, { x: 320, y: 718, size: 9.5, font: reg });
      page.drawText(inv.buyerAddr, { x: 320, y: 704, size: 9.5, font: reg });

      let y = 660;
      page.drawRectangle({ x: 42, y: y - 6, width: 511, height: 22, color: rgb(0.94, 0.94, 0.95) });
      page.drawText('Description', { x: 48, y, size: 9, font: bold });
      page.drawText('HSN/SAC', { x: 248, y, size: 9, font: bold });
      page.drawText('Qty', { x: 318, y, size: 9, font: bold });
      page.drawText('Rate', { x: 360, y, size: 9, font: bold });
      page.drawText('GST%', { x: 425, y, size: 9, font: bold });
      page.drawText('Amount', { x: 485, y, size: 9, font: bold });
      y -= 24;

      for (const it of items) {
        const lineAmt = it.qty * it.rate;
        page.drawText(it.desc.slice(0, 34), { x: 48, y, size: 9.5, font: reg });
        page.drawText(it.hsn, { x: 248, y, size: 9.5, font: reg });
        page.drawText(String(it.qty), { x: 318, y, size: 9.5, font: reg });
        page.drawText(it.rate.toFixed(2), { x: 360, y, size: 9.5, font: reg });
        page.drawText(`${it.gstPct}%`, { x: 425, y, size: 9.5, font: reg });
        page.drawText(lineAmt.toFixed(2), { x: 485, y, size: 9.5, font: reg });
        y -= 20;
      }

      y -= 14;
      page.drawLine({ start: { x: 330, y: y + 10 }, end: { x: 553, y: y + 10 }, thickness: 1, color: rgb(0.85, 0.85, 0.88) });
      page.drawText('Subtotal:', { x: 350, y: y - 6, size: 10, font: reg });
      page.drawText(`Rs. ${subtotal.toFixed(2)}`, { x: 465, y: y - 6, size: 10, font: reg });
      if (inv.interState) {
        page.drawText('IGST:', { x: 350, y: y - 24, size: 10, font: reg });
        page.drawText(`Rs. ${totalTax.toFixed(2)}`, { x: 465, y: y - 24, size: 10, font: reg });
      } else {
        page.drawText('CGST:', { x: 350, y: y - 24, size: 10, font: reg });
        page.drawText(`Rs. ${(totalTax / 2).toFixed(2)}`, { x: 465, y: y - 24, size: 10, font: reg });
        page.drawText('SGST:', { x: 350, y: y - 40, size: 10, font: reg });
        page.drawText(`Rs. ${(totalTax / 2).toFixed(2)}`, { x: 465, y: y - 40, size: 10, font: reg });
      }
      const gy = inv.interState ? y - 48 : y - 64;
      page.drawRectangle({ x: 340, y: gy - 8, width: 213, height: 26, color: rgb(0.06, 0.46, 0.43) });
      page.drawText('GRAND TOTAL:', { x: 350, y: gy, size: 10.5, font: bold, color: rgb(1, 1, 1) });
      page.drawText(`Rs. ${grandTotal.toFixed(2)}`, { x: 462, y: gy, size: 10.5, font: bold, color: rgb(1, 1, 1) });
      page.drawText(inv.notes.replace(/[^\x20-\x7E]/g, ' '), { x: 42, y: 48, size: 9, font: reg, color: rgb(0.45, 0.45, 0.5) });

      downloadBytes(await doc.save({ useObjectStreams: true }), `${inv.invoiceNo}.pdf`, 'application/pdf');
      onToast('success', 'GST Invoice PDF downloaded!');
    } finally {
      setBusy(false);
    }
  };

  // === POS Bill Generator ===
  const [catalog, setCatalog] = useState<PosProduct[]>(() => {
    try { return JSON.parse(localStorage.getItem('openfolio_pos_catalog') || '') || DEFAULT_PRODUCTS; } catch { return DEFAULT_PRODUCTS; }
  });
  const [newProd, setNewProd] = useState({ name: '', price: '', gstPct: '5' });
  const [cart, setCart] = useState<Record<string, number>>({});
  const [paymentMode, setPaymentMode] = useState<'UPI' | 'Cash' | 'Card'>('UPI');
  const [shopName, setShopName] = useState('OpenFolio Cafe & Store');

  const saveCatalog = (next: PosProduct[]) => {
    setCatalog(next);
    try { localStorage.setItem('openfolio_pos_catalog', JSON.stringify(next)); } catch { /* ignore */ }
  };

  const cartLines = catalog.filter((p) => (cart[p.id] || 0) > 0).map((p) => ({ ...p, qty: cart[p.id] }));
  const posSub = cartLines.reduce((s, l) => s + l.price * l.qty, 0);
  const posTax = cartLines.reduce((s, l) => s + (l.price * l.qty * l.gstPct) / 100, 0);

  const exportPosReceiptPdf = async () => {
    if (cartLines.length === 0) {
      onToast('warning', 'Add at least one item to the bill first');
      return;
    }
    setBusy(true);
    try {
      const doc = await PDFDocument.create();
      const width = 226; // 80mm thermal roll width in pt
      const height = Math.max(240, 175 + cartLines.length * 18);
      const page = doc.addPage([width, height]);
      const bold = await doc.embedFont(StandardFonts.CourierBold);
      const reg = await doc.embedFont(StandardFonts.Courier);
      let y = height - 24;
      const safe = (s: string) => s.replace(/[^\x20-\x7E]/g, ' ');
      page.drawText(safe(shopName).slice(0, 26), { x: 14, y, size: 10.5, font: bold });
      y -= 13;
      page.drawText(new Date().toLocaleString(), { x: 14, y, size: 7.5, font: reg, color: rgb(0.4, 0.4, 0.4) });
      y -= 12;
      page.drawLine({ start: { x: 14, y }, end: { x: width - 14, y }, thickness: 0.7, dashArray: [2, 2], color: rgb(0.5, 0.5, 0.5) });
      y -= 14;
      for (const l of cartLines) {
        page.drawText(`${safe(l.name).slice(0, 16)} x${l.qty}`, { x: 14, y, size: 8.5, font: reg });
        page.drawText(`Rs.${(l.price * l.qty).toFixed(2)}`, { x: width - 72, y, size: 8.5, font: reg });
        y -= 16;
      }
      page.drawLine({ start: { x: 14, y: y + 4 }, end: { x: width - 14, y: y + 4 }, thickness: 0.7, dashArray: [2, 2], color: rgb(0.5, 0.5, 0.5) });
      y -= 12;
      page.drawText(`Subtotal: Rs.${posSub.toFixed(2)}`, { x: 14, y, size: 8.5, font: reg }); y -= 13;
      page.drawText(`GST:      Rs.${posTax.toFixed(2)}`, { x: 14, y, size: 8.5, font: reg }); y -= 15;
      page.drawText(`TOTAL:    Rs.${(posSub + posTax).toFixed(2)}`, { x: 14, y, size: 10, font: bold }); y -= 14;
      page.drawText(`Paid via: ${paymentMode}`, { x: 14, y, size: 8, font: reg, color: rgb(0.35, 0.35, 0.35) });
      downloadBytes(await doc.save({ useObjectStreams: true }), `receipt_${Date.now()}.pdf`, 'application/pdf');
      onToast('success', 'Downloaded thermal receipt PDF');
    } finally {
      setBusy(false);
    }
  };

  // === GST Filing Prep ===
  const [gstLimitMb, setGstLimitMb] = useState(5);
  const [gstFile, setGstFile] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [gstStatus, setGstStatus] = useState('');

  const runGstPrep = async () => {
    if (!gstFile) return;
    setBusy(true);
    setGstStatus('');
    try {
      let current = gstFile.bytes;
      const limitBytes = gstLimitMb * 1024 * 1024;
      if (current.byteLength > limitBytes) {
        const comp = await compressPdf(current, { mode: 'raster', scale: 1.25, quality: 0.62, grayscale: true, stripMetadata: true });
        current = comp.bytes;
      }
      if (current.byteLength <= limitBytes) {
        downloadBytes(current, `${stripExtension(gstFile.name)}_GST_ready.pdf`, 'application/pdf');
        setGstStatus(`Ready for GST portal! Final size: ${formatBytes(current.byteLength)} (under ${gstLimitMb} MB).`);
      } else {
        const res = await splitPdfBySize(current, stripExtension(gstFile.name), limitBytes * 0.92);
        downloadBlob(res.blob, `${stripExtension(gstFile.name)}_GST_parts.zip`);
        setGstStatus(`Split & compressed into ${res.partCount} portal-compliant PDF(s) (each ≤ ${gstLimitMb} MB).`);
      }
      onToast('success', 'GST Filing package ready!');
    } catch (e) {
      onToast('error', 'Prep failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 pb-24">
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

      {/* GST INVOICE */}
      {tool.id === 'gst-invoice' && (
        <div className="mt-6 space-y-4">
          <div className="panel p-5 grid gap-4 sm:grid-cols-2 text-xs">
            <div className="space-y-2">
              <div className="label-sm">Seller Details</div>
              <input value={inv.sellerName} onChange={(e) => setInv({ ...inv, sellerName: e.target.value })} placeholder="Business Name" className="input-field w-full" />
              <input value={inv.sellerGstin} onChange={(e) => setInv({ ...inv, sellerGstin: e.target.value })} placeholder="GSTIN" className="input-field w-full font-mono" />
              <input value={inv.sellerAddr} onChange={(e) => setInv({ ...inv, sellerAddr: e.target.value })} placeholder="Address" className="input-field w-full" />
            </div>
            <div className="space-y-2">
              <div className="label-sm">Buyer Details</div>
              <input value={inv.buyerName} onChange={(e) => setInv({ ...inv, buyerName: e.target.value })} placeholder="Client Name" className="input-field w-full" />
              <input value={inv.buyerGstin} onChange={(e) => setInv({ ...inv, buyerGstin: e.target.value })} placeholder="Client GSTIN" className="input-field w-full font-mono" />
              <input value={inv.buyerAddr} onChange={(e) => setInv({ ...inv, buyerAddr: e.target.value })} placeholder="Address" className="input-field w-full" />
            </div>
            <div className="flex flex-wrap items-center gap-3 sm:col-span-2 pt-2 border-t border-line">
              <input value={inv.invoiceNo} onChange={(e) => setInv({ ...inv, invoiceNo: e.target.value })} className="input-field w-40 font-mono" />
              <input type="date" value={inv.date} onChange={(e) => setInv({ ...inv, date: e.target.value })} className="input-field" />
              <label className="flex items-center gap-2 text-ink-secondary">
                <input type="checkbox" checked={inv.interState} onChange={(e) => setInv({ ...inv, interState: e.target.checked })} className="accent-[#0f766e]" />
                Inter-state supply (IGST instead of CGST + SGST)
              </label>
            </div>
          </div>

          <div className="panel p-5 space-y-3 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-ink-muted border-b border-line">
                  <th className="pb-2 pr-2">Description</th><th className="pb-2 pr-2 w-24">HSN/SAC</th><th className="pb-2 pr-2 w-16">Qty</th><th className="pb-2 pr-2 w-24">Rate</th><th className="pb-2 pr-2 w-20">GST%</th><th className="pb-2 w-24 text-right">Amount</th><th className="w-8" />
                </tr>
              </thead>
              <tbody>
                {items.map((it) => (
                  <tr key={it.id} className="border-b border-line/60">
                    <td className="py-1.5 pr-2"><input value={it.desc} onChange={(e) => setItems(items.map((x) => (x.id === it.id ? { ...x, desc: e.target.value } : x)))} className="input-field w-full py-1 text-xs" /></td>
                    <td className="py-1.5 pr-2"><input value={it.hsn} onChange={(e) => setItems(items.map((x) => (x.id === it.id ? { ...x, hsn: e.target.value } : x)))} className="input-field w-full py-1 text-xs font-mono" /></td>
                    <td className="py-1.5 pr-2"><input type="number" min={1} value={it.qty} onChange={(e) => setItems(items.map((x) => (x.id === it.id ? { ...x, qty: parseFloat(e.target.value) || 0 } : x)))} className="input-field w-full py-1 text-xs" /></td>
                    <td className="py-1.5 pr-2"><input type="number" value={it.rate} onChange={(e) => setItems(items.map((x) => (x.id === it.id ? { ...x, rate: parseFloat(e.target.value) || 0 } : x)))} className="input-field w-full py-1 text-xs" /></td>
                    <td className="py-1.5 pr-2">
                      <select value={it.gstPct} onChange={(e) => setItems(items.map((x) => (x.id === it.id ? { ...x, gstPct: parseFloat(e.target.value) } : x)))} className="input-field w-full py-1 text-xs">
                        {[0, 5, 12, 18, 28].map((r) => <option key={r} value={r}>{r}%</option>)}
                      </select>
                    </td>
                    <td className="py-1.5 text-right font-medium">₹{(it.qty * it.rate).toFixed(2)}</td>
                    <td className="py-1.5 pl-2"><button onClick={() => setItems(items.filter((x) => x.id !== it.id))} className="text-ink-muted hover:text-rose-500"><Trash2 className="h-3.5 w-3.5" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
              <button onClick={() => setItems([...items, { id: uid('it'), desc: 'Service Item', hsn: '998314', qty: 1, rate: 1000, gstPct: 18 }])} className="btn-secondary py-1.5 text-xs">
                <Plus className="h-3.5 w-3.5" /> Add Line Item
              </button>
              <div className="space-y-1 text-right text-xs">
                <div>Subtotal: <strong>₹{subtotal.toFixed(2)}</strong></div>
                {inv.interState ? <div>IGST: <strong>₹{totalTax.toFixed(2)}</strong></div> : <><div>CGST: <strong>₹{(totalTax / 2).toFixed(2)}</strong> · SGST: <strong>₹{(totalTax / 2).toFixed(2)}</strong></div></>}
                <div className="text-base font-bold text-accent">Total: ₹{grandTotal.toFixed(2)}</div>
              </div>
            </div>
            <button onClick={() => void exportGstInvoicePdf()} disabled={busy} className="btn-primary">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Export GST Invoice PDF
            </button>
          </div>
        </div>
      )}

      {/* POS BILL */}
      {tool.id === 'pos-bill' && (
        <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_320px]">
          <div className="panel p-5 space-y-4">
            <div className="flex gap-2">
              <input value={shopName} onChange={(e) => setShopName(e.target.value)} className="input-field flex-1 text-sm font-semibold" />
              <select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value as typeof paymentMode)} className="input-field text-xs">
                <option value="UPI">UPI</option><option value="Cash">Cash</option><option value="Card">Card</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {catalog.map((p) => (
                <button
                  key={p.id}
                  onClick={() => setCart((c) => ({ ...c, [p.id]: (c[p.id] || 0) + 1 }))}
                  className="rounded-xl border border-line bg-canvas p-3 text-left hover:border-accent transition"
                >
                  <div className="text-sm font-semibold text-ink">{p.name}</div>
                  <div className="text-xs text-ink-muted">₹{p.price} · GST {p.gstPct}%</div>
                  {(cart[p.id] || 0) > 0 && <div className="mt-1 text-[11px] font-bold text-accent">In cart: {cart[p.id]}</div>}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2 border-t border-line pt-3 text-xs">
              <input value={newProd.name} onChange={(e) => setNewProd({ ...newProd, name: e.target.value })} placeholder="New item name" className="input-field flex-1 min-w-[120px] py-1.5" />
              <input type="number" value={newProd.price} onChange={(e) => setNewProd({ ...newProd, price: e.target.value })} placeholder="Price" className="input-field w-24 py-1.5" />
              <button
                onClick={() => {
                  if (!newProd.name || !newProd.price) return;
                  saveCatalog([...catalog, { id: uid('p'), name: newProd.name, price: parseFloat(newProd.price), gstPct: parseFloat(newProd.gstPct) || 5 }]);
                  setNewProd({ name: '', price: '', gstPct: '5' });
                }}
                className="btn-secondary py-1.5 text-xs"
              >
                <Plus className="h-3.5 w-3.5" /> Add Product
              </button>
            </div>
          </div>

          {/* Thermal Receipt Preview */}
          <div className="rounded-xl border border-line bg-white p-5 font-mono text-xs text-zinc-900 shadow-paper space-y-3 h-fit">
            <div className="text-center border-b border-dashed border-zinc-300 pb-2">
              <div className="text-sm font-bold">{shopName}</div>
              <div className="text-[10px] text-zinc-500">{new Date().toLocaleString()}</div>
            </div>
            {cartLines.length === 0 ? (
              <div className="py-6 text-center text-zinc-400">Tap products to add to bill</div>
            ) : (
              <div className="space-y-1.5">
                {cartLines.map((l) => (
                  <div key={l.id} className="flex items-center justify-between gap-2">
                    <span className="truncate">{l.name} ×{l.qty}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span>₹{(l.price * l.qty).toFixed(2)}</span>
                      <button onClick={() => setCart((c) => ({ ...c, [l.id]: Math.max(0, (c[l.id] || 0) - 1) }))} className="text-rose-500 no-print">−</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="border-t border-dashed border-zinc-300 pt-2 space-y-0.5 text-right">
              <div>Subtotal: ₹{posSub.toFixed(2)}</div>
              <div>GST: ₹{posTax.toFixed(2)}</div>
              <div className="text-sm font-bold">Total: ₹{(posSub + posTax).toFixed(2)}</div>
              <div className="text-[10px] text-zinc-500">Paid via {paymentMode}</div>
            </div>
            <div className="flex flex-wrap gap-2 pt-2 no-print">
              <button onClick={() => void exportPosReceiptPdf()} disabled={busy || cartLines.length === 0} className="btn-primary flex-1 py-1.5 text-xs"><Download className="h-3.5 w-3.5" /> PDF</button>
              <button onClick={() => window.print()} className="btn-secondary py-1.5 text-xs"><Printer className="h-3.5 w-3.5" /> Print</button>
              <button onClick={() => setCart({})} className="btn-ghost py-1.5 text-xs">Clear</button>
            </div>
          </div>
        </div>
      )}

      {/* GST FILING PREP */}
      {tool.id === 'gst-filing-prep' && (
        <div className="mt-6 space-y-4">
          <DropZone
            onFiles={async (f) => { setGstFile({ name: f[0].name, bytes: await fileToUint8Array(f[0]) }); setGstStatus(''); }}
            compact={!!gstFile}
            accept=".pdf,application/pdf"
            title={gstFile ? `Loaded: ${gstFile.name}` : 'Drop SCN Reply / Appeal / GST PDF'}
            subtitle={gstFile ? `Current size: ${formatBytes(gstFile.bytes.byteLength)}` : 'Automatically compresses & splits under portal upload limits'}
          />
          <div className="panel p-5 space-y-4">
            <div className="flex flex-wrap gap-2 text-xs">
              {[2, 5, 10].map((mb) => (
                <button key={mb} onClick={() => setGstLimitMb(mb)} className={`rounded-lg border px-4 py-2 font-medium ${gstLimitMb === mb ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-canvas'}`}>
                  Limit: {mb} MB
                </button>
              ))}
            </div>
            <button onClick={() => void runGstPrep()} disabled={!gstFile || busy} className="btn-primary">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Prepare GST Portal PDF
            </button>
            {gstStatus && <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">{gstStatus}</div>}
          </div>
        </div>
      )}
    </div>
  );
};
