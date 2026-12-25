import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Copy,
  Download,
  Eraser,
  Link2,
  PenTool,
  Send,
  Trash2,
  CheckCircle2,
} from 'lucide-react';
import type { ToolDefinition } from '../../data/toolsCatalog';
import { imagesToPdf } from '../../lib/pdfTools';
import { downloadBlob, downloadBytes, formatBytes, uid } from '../../lib/format';
import { DropZone } from '../ui/DropZone';
import { ToolIcon } from './ToolIcon';

interface CollabToolsProps {
  tool: ToolDefinition;
  onBack: () => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, desc?: string) => void;
}

export const CollabTools: React.FC<CollabToolsProps> = ({ tool, onBack, onToast }) => {
  /* === Serverless WebRTC P2P Shared State === */
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const [connState, setConnState] = useState<'idle' | 'connecting' | 'connected'>('idle');
  const [localSignal, setLocalSignal] = useState('');
  const [remoteSignal, setRemoteSignal] = useState('');
  const [receivedFiles, setReceivedFiles] = useState<{ name: string; blob: Blob }[]>([]);
  const rxMeta = useRef<{ name: string; type: string; size?: number; received: number; chunks: ArrayBuffer[] } | null>(null);
  /** Files are sent one after another: the channel carries a single stream */
  const sendQueue = useRef<Promise<void>>(Promise.resolve());
  const [transfer, setTransfer] = useState<{ name: string; percent: number } | null>(null);

  /* === Whiteboard State === */
  const boardRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const lastPt = useRef<{ x: number; y: number } | null>(null);
  const [wbColor, setWbColor] = useState('#0f766e');
  const [wbSize, setWbSize] = useState(4);
  const [wbEraser, setWbEraser] = useState(false);

  useEffect(() => {
    if (tool.id === 'collab-whiteboard' && boardRef.current) {
      const ctx = boardRef.current.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, boardRef.current.width, boardRef.current.height);
    }
    return () => {
      dcRef.current?.close();
      pcRef.current?.close();
    };
  }, [tool.id]);

  const drawSegment = (x1: number, y1: number, x2: number, y2: number, color: string, size: number) => {
    const c = boardRef.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.strokeStyle = color;
    ctx.lineWidth = size;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };

  const showProgress = (name: string, done: number, total: number) => {
    const percent = Math.floor((done / Math.max(1, total)) * 100);
    setTransfer((t) => (t?.name === name && t.percent === percent ? t : { name, percent }));
  };

  const attachChannel = (dc: RTCDataChannel) => {
    dc.binaryType = 'arraybuffer';
    dc.onopen = () => {
      setConnState('connected');
      onToast('success', 'Peer connected directly over WebRTC!');
    };
    dc.onclose = () => {
      if (dcRef.current !== dc) return; // replaced by a newer connection
      setConnState('idle');
      if (rxMeta.current) onToast('error', 'Connection lost', `${rxMeta.current.name} was not received completely.`);
      rxMeta.current = null;
      setTransfer(null);
    };
    dc.onmessage = (ev) => {
      if (typeof ev.data === 'string') {
        try {
          const msg = JSON.parse(ev.data) as { kind: string; name?: string; type?: string; x1?: number; y1?: number; x2?: number; y2?: number; color?: string; size?: number };
          if (msg.kind === 'stroke' && msg.x1 !== undefined) {
            drawSegment(msg.x1, msg.y1!, msg.x2!, msg.y2!, msg.color || '#0f766e', msg.size || 3);
          } else if (msg.kind === 'clear' && boardRef.current) {
            const ctx = boardRef.current.getContext('2d')!;
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, boardRef.current.width, boardRef.current.height);
          } else if (msg.kind === 'file-start') {
            rxMeta.current = { name: msg.name || 'shared_file', type: msg.type || 'application/octet-stream', size: msg.size, received: 0, chunks: [] };
          } else if (msg.kind === 'file-end' && rxMeta.current) {
            const { name, type, size, received, chunks } = rxMeta.current;
            rxMeta.current = null;
            setTransfer(null);
            if (size !== undefined && size !== received) {
              onToast('error', `${name} arrived incomplete`, 'Ask your peer to send it again.');
              return;
            }
            setReceivedFiles((r) => [...r, { name, blob: new Blob(chunks, { type }) }]);
            onToast('success', `Received ${name}`);
          }
        } catch {
          // ignore
        }
      } else if (rxMeta.current) {
        const rx = rxMeta.current;
        const chunk = ev.data as ArrayBuffer;
        rx.chunks.push(chunk);
        rx.received += chunk.byteLength;
        if (rx.size) showProgress(rx.name, rx.received, rx.size);
      }
    };
    dcRef.current = dc;
  };

  const waitIceComplete = (pc: RTCPeerConnection) =>
    new Promise<void>((res) => {
      if (pc.iceGatheringState === 'complete') { res(); return; }
      const timer = setTimeout(res, 1800);
      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === 'complete') { clearTimeout(timer); res(); }
      };
    });

  /** Starts a fresh connection and drops the previous one */
  const newConnection = () => {
    const [oldChannel, oldPc] = [dcRef.current, pcRef.current];
    dcRef.current = null;
    oldChannel?.close();
    oldPc?.close();
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    pcRef.current = pc;
    pc.onconnectionstatechange = () => {
      if (pcRef.current !== pc || pc.connectionState !== 'failed') return;
      setConnState('idle');
      onToast('error', 'Could not reach your peer', 'A firewall may block direct connections. Try again on the same network.');
    };
    setConnState('connecting');
    return pc;
  };

  const createOffer = async () => {
    try {
      const pc = newConnection();
      attachChannel(pc.createDataChannel('openfolio'));
      await pc.setLocalDescription(await pc.createOffer());
      await waitIceComplete(pc);
      setLocalSignal(btoa(JSON.stringify(pc.localDescription)));
      onToast('info', 'Offer code ready — copy & share with peer');
    } catch (e) {
      setConnState('idle');
      onToast('error', 'Could not create an offer code', (e as Error).message);
    }
  };

  const readSignal = (expected: 'offer' | 'answer'): RTCSessionDescriptionInit | null => {
    try {
      const desc = JSON.parse(atob(remoteSignal.replace(/\s+/g, ''))) as RTCSessionDescriptionInit;
      if (desc.type === expected) return desc;
      onToast('error', `This is an ${desc.type} code`, `Paste the ${expected} code from your peer here.`);
    } catch {
      onToast('error', `Invalid ${expected} code`, 'Copy the whole code from your peer.');
    }
    return null;
  };

  const acceptOfferCreateAnswer = async () => {
    const desc = readSignal('offer');
    if (!desc) return;
    try {
      const pc = newConnection();
      pc.ondatachannel = (ev) => attachChannel(ev.channel);
      await pc.setRemoteDescription(desc);
      await pc.setLocalDescription(await pc.createAnswer());
      await waitIceComplete(pc);
      setLocalSignal(btoa(JSON.stringify(pc.localDescription)));
      onToast('info', 'Answer code ready — send back to creator');
    } catch (e) {
      setConnState('idle');
      onToast('error', 'Could not use this offer code', (e as Error).message);
    }
  };

  const finalizeAnswer = async () => {
    const desc = readSignal('answer');
    if (!desc) return;
    if (pcRef.current?.signalingState !== 'have-local-offer') {
      onToast('warning', 'Create an offer code first', 'The answer must belong to the offer from this page.');
      return;
    }
    try {
      await pcRef.current.setRemoteDescription(desc);
    } catch (e) {
      onToast('error', 'Could not use this answer code', (e as Error).message);
    }
  };

  /** Waits until at most `limit` bytes are still queued in the browser */
  const waitForBuffer = (dc: RTCDataChannel, limit: number) =>
    new Promise<void>((resolve, reject) => {
      const check = () => {
        const closed = dc.readyState !== 'open';
        if (!closed && dc.bufferedAmount > limit) return;
        clearInterval(timer);
        dc.removeEventListener('bufferedamountlow', check);
        dc.removeEventListener('close', check);
        if (closed) reject(new Error('The connection was closed.'));
        else resolve();
      };
      dc.bufferedAmountLowThreshold = limit;
      dc.addEventListener('bufferedamountlow', check);
      dc.addEventListener('close', check);
      const timer = setInterval(check, 500);
      check();
    });

  const sendFile = async (f: File) => {
    const dc = dcRef.current;
    if (!dc || dc.readyState !== 'open') {
      onToast('warning', 'Connect a peer first before sending');
      return;
    }
    const chunkSize = 16384;
    const blockSize = 1024 * 1024;
    try {
      dc.send(JSON.stringify({ kind: 'file-start', name: f.name, type: f.type, size: f.size }));
      for (let off = 0; off < f.size; off += blockSize) {
        const block = await f.slice(off, off + blockSize).arrayBuffer();
        // Sending faster than the network can carry overflows the channel and closes it
        await waitForBuffer(dc, blockSize);
        for (let i = 0; i < block.byteLength; i += chunkSize) dc.send(block.slice(i, i + chunkSize));
        showProgress(f.name, off + block.byteLength, f.size);
      }
      dc.send(JSON.stringify({ kind: 'file-end' }));
      await waitForBuffer(dc, 0);
      onToast('success', `Sent ${f.name} (${formatBytes(f.size)})`);
    } catch (e) {
      onToast('error', `Could not send ${f.name}`, (e as Error).message);
    } finally {
      setTransfer(null);
    }
  };

  const sendFiles = (files: File[]) => {
    for (const f of files) sendQueue.current = sendQueue.current.then(() => sendFile(f));
  };

  const getBoardPt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * e.currentTarget.width,
      y: ((e.clientY - r.top) / r.height) * e.currentTarget.height,
    };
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

      {/* WHITEBOARD */}
      {tool.id === 'collab-whiteboard' && (
        <div className="mt-6 space-y-4">
          <div className="panel flex flex-wrap items-center justify-between gap-2 p-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <button onClick={() => setWbEraser(false)} className={`toolbar-btn px-2 gap-1 ${!wbEraser ? 'toolbar-btn-active' : ''}`}><PenTool className="h-3.5 w-3.5" /> Pen</button>
              <button onClick={() => setWbEraser(true)} className={`toolbar-btn px-2 gap-1 ${wbEraser ? 'toolbar-btn-active' : ''}`}><Eraser className="h-3.5 w-3.5" /> Eraser</button>
              <div className="flex gap-1">
                {['#0f766e', '#18181b', '#dc2626', '#2563eb', '#d97706', '#7c3aed'].map((c) => (
                  <button key={c} onClick={() => { setWbColor(c); setWbEraser(false); }} style={{ backgroundColor: c }} className={`h-5 w-5 rounded-full border ${wbColor === c && !wbEraser ? 'ring-2 ring-accent border-white' : 'border-black/20'}`} />
                ))}
              </div>
              <input type="range" min={2} max={18} value={wbSize} onChange={(e) => setWbSize(parseInt(e.target.value, 10))} className="w-20 accent-[#0f766e]" />
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  const ctx = boardRef.current?.getContext('2d');
                  if (ctx && boardRef.current) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, boardRef.current.width, boardRef.current.height); }
                  if (dcRef.current?.readyState === 'open') dcRef.current.send(JSON.stringify({ kind: 'clear' }));
                }}
                className="btn-ghost text-xs text-rose-500"
              >
                <Trash2 className="h-3.5 w-3.5" /> Clear
              </button>
              <button
                onClick={() => {
                  const url = boardRef.current?.toDataURL('image/png');
                  if (!url) return;
                  const a = document.createElement('a'); a.href = url; a.download = 'whiteboard.png'; a.click();
                }}
                className="btn-secondary py-1.5 text-xs"
              >
                <Download className="h-3.5 w-3.5" /> PNG
              </button>
              <button
                onClick={async () => {
                  try {
                  const url = boardRef.current?.toDataURL('image/png');
                  if (!url) return;
                  const bytes = await imagesToPdf([{ id: uid('wb'), name: 'wb', dataUrl: url, width: 1200, height: 680, rotation: 0, size: 1 }], { pageSize: 'a4', orientation: 'landscape', marginPt: 12, fitMode: 'contain', quality: 0.92 });
                  downloadBytes(bytes, 'whiteboard.pdf', 'application/pdf');
                  } catch (e) {
                    onToast('error', 'Could not create PDF', (e as Error).message);
                  }
                }}
                className="btn-primary py-1.5 text-xs"
              >
                PDF
              </button>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-line bg-white shadow-paper">
            <canvas
              ref={boardRef}
              width={1200}
              height={620}
              style={{ touchAction: 'none' }}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drawing.current = true; lastPt.current = getBoardPt(e); }}
              onPointerMove={(e) => {
                if (!drawing.current || !lastPt.current) return;
                const pt = getBoardPt(e);
                const col = wbEraser ? '#ffffff' : wbColor;
                const sz = wbEraser ? wbSize * 3.5 : wbSize;
                drawSegment(lastPt.current.x, lastPt.current.y, pt.x, pt.y, col, sz);
                if (dcRef.current?.readyState === 'open') {
                  dcRef.current.send(JSON.stringify({ kind: 'stroke', x1: lastPt.current.x, y1: lastPt.current.y, x2: pt.x, y2: pt.y, color: col, size: sz }));
                }
                lastPt.current = pt;
              }}
              onPointerUp={() => { drawing.current = false; lastPt.current = null; }}
              onPointerCancel={() => { drawing.current = false; lastPt.current = null; }}
              className="w-full cursor-crosshair block"
            />
          </div>
        </div>
      )}

      {/* Serverless WebRTC Pairing Panel (shared by P2P File Share & optional Whiteboard sync!) */}
      <div className="mt-6 panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Link2 className="h-4 w-4 text-accent" />
            {tool.id === 'p2p-share' ? 'Direct Browser-to-Browser Connection' : 'Optional Live P2P Sync (Serverless WebRTC)'}
          </div>
          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${connState === 'connected' ? 'bg-emerald-500/15 text-emerald-500' : 'bg-subtle text-ink-muted'}`}>
            {connState === 'connected' && <CheckCircle2 className="h-3.5 w-3.5" />}
            {connState === 'connected' ? 'Connected P2P' : connState === 'connecting' ? 'Handshake…' : 'Not paired'}
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 text-xs">
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <button onClick={() => void createOffer()} className="btn-primary py-1.5 text-xs">1. Create Offer Code</button>
              <button onClick={() => void finalizeAnswer()} disabled={!remoteSignal.trim()} className="btn-secondary py-1.5 text-xs">3. Accept Answer Code</button>
            </div>
            <textarea readOnly value={localSignal} rows={3} placeholder="Your offer / answer code appears here…" className="input-field w-full font-mono text-[10px]" />
            {localSignal && <button onClick={() => { void navigator.clipboard.writeText(localSignal); onToast('info', 'Copied pairing code'); }} className="inline-flex items-center gap-1 text-accent hover:underline"><Copy className="h-3 w-3" /> Copy local code</button>}
          </div>
          <div className="space-y-2">
            <button onClick={() => void acceptOfferCreateAnswer()} disabled={!remoteSignal.trim()} className="btn-secondary py-1.5 text-xs">2. Paste Offer &amp; Create Answer</button>
            <textarea value={remoteSignal} onChange={(e) => setRemoteSignal(e.target.value)} rows={3} placeholder="Paste peer's code here…" className="input-field w-full font-mono text-[10px]" />
          </div>
        </div>

        {tool.id === 'p2p-share' && (
          <div className="space-y-3 border-t border-line pt-4">
            <DropZone onFiles={sendFiles} multiple compact icon={<Send className="h-5 w-5" />} title="Drop files to send directly to connected peer" subtitle="Zero server upload — transmitted over encrypted WebRTC DataChannel" />
            {transfer && (
              <div className="space-y-1 text-xs text-ink-secondary">
                <div className="flex justify-between"><span className="truncate">{transfer.name}</span><span>{transfer.percent}%</span></div>
                <div className="h-1.5 overflow-hidden rounded-full bg-subtle"><div className="h-full bg-accent" style={{ width: `${transfer.percent}%` }} /></div>
              </div>
            )}
            {receivedFiles.length > 0 && (
              <div className="space-y-1.5">
                <div className="label-sm">Received Files</div>
                {receivedFiles.map((rf, i) => (
                  <div key={i} className="flex items-center justify-between rounded-lg border border-line bg-canvas px-3 py-2 text-xs">
                    <span>{rf.name} ({formatBytes(rf.blob.size)})</span>
                    <button onClick={() => downloadBlob(rf.blob, rf.name)} className="text-accent font-medium hover:underline">Download</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
