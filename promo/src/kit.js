/* Small animation kit. Everything is a pure function of time, so any frame can be rendered on its own. */
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const E = {
  lin: (t) => t,
  in: (t) => (t <= 0 ? 0 : Math.pow(2, 10 * t - 10)),
  out: (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  io: (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2),
  cubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inCubic: (t) => t * t * t,
  back: (t) => 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2),
};
/** 0..1 progress of t between a and b with easing */
const pr = (t, a, b, e = E.outCubic) => e(clamp((t - a) / (b - a)));
/** keyframes: kf(t, t0, v0, t1, v1, ease, t2, v2, ease ...) */
function kf(t, t0, v0, ...rest) {
  let v = v0, at = t0;
  for (let i = 0; i < rest.length; i += 3) {
    const [t1, v1, e] = [rest[i], rest[i + 1], rest[i + 2] || E.cubic];
    if (t < t1) return t <= at ? v : mix(v, v1, e((t - at) / (t1 - at)));
    v = v1; at = t1;
  }
  return v;
}
/** spring from 0 to 1 that starts at t0 */
const spring = (t, t0, f = 2.6, d = 9) => (t <= t0 ? 0 : 1 - Math.exp(-d * (t - t0)) * Math.cos(2 * Math.PI * f * (t - t0)));
/** decaying hit, 1 at t0 */
const hit = (t, t0, d = 9) => { const a = Math.ceil(t0 * 60 - 0.01) / 60; return t < a ? 0 : Math.exp(-d * (t - a)); }; // starts on a whole frame, so the shutter never sees both states
/** t held for a whole frame: for digits and stills, which should not blend */
const held = (t) => Math.floor(t * 60 + 0.001) / 60;
const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
/** smooth noise -1..1 */
const wob = (t, seed = 0) => { const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f); return mix(rnd(i + seed * 57), rnd(i + 1 + seed * 57), u) * 2 - 1; };

function el(parent, cls = '', html = '', css = '') {
  const e = document.createElement('div');
  e.className = cls; e.innerHTML = html; e.style.cssText = css;
  parent.appendChild(e);
  return e;
}
/** set a transform; elements with class "c" stay anchored on their centre */
function tf(e, { x = 0, y = 0, z = 0, s = 1, sx = 1, sy = 1, rx = 0, ry = 0, rz = 0, sk = 0, o, blur }) {
  const c = e.classList.contains('c') ? 'translate(-50%,-50%) ' : '';
  e.style.transform = `translate3d(${x}px,${y}px,${z}px) ${c}rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg) skewX(${sk}deg) scale(${s * sx},${s * sy})`;
  if (o !== undefined) e.style.opacity = clamp(o);
  if (blur !== undefined) e.style.filter = blur > 0.15 ? `blur(${blur.toFixed(2)}px)` : 'none';
}
const show = (e, on) => { const v = on ? '' : 'none'; if (e.style.display !== v) e.style.display = v; return on; };

/** Build masked words. text: lines split by "/", *word* is set in the serif italic. */
function words(parent, text, css = '', cls = 'h') {
  const box = el(parent, 'abs ' + cls, '', css);
  const out = [];
  text.split('/').forEach((l) => {
    const line = document.createElement('span'); line.className = 'line'; box.appendChild(line);
    l.trim().split(' ').forEach((w, i) => {
      if (i) line.appendChild(document.createTextNode(' '));
      const m = document.createElement('span'); m.className = 'mask';
      const s = document.createElement('span'); s.className = 'w' + (/^\*/.test(w) ? ' em' : '');
      s.textContent = w.replace(/\*/g, ''); m.appendChild(s); line.appendChild(m); out.push(s);
    });
  });
  out.box = box;
  return out;
}
/** words rise out of their mask; `at` is a list of times or a start with a stagger */
function rise(ws, t, at, stag = 0.06, dur = 0.42) {
  ws.forEach((w, i) => {
    const t0 = Array.isArray(at) ? at[i] : at + i * stag, p = pr(t, t0, t0 + dur, E.out);
    w.style.transform = `translateY(${(1 - p) * 145}%) rotate(${(1 - p) * 7}deg)`; w.style.opacity = p > 0.004 ? 1 : 0;
  });
}
function sink(ws, t, t0, stag = 0.025, dur = 0.22) {
  ws.forEach((w, i) => { const p = pr(t, t0 + i * stag, t0 + i * stag + dur, E.inCubic); if (p > 0) w.style.transform = `translateY(${-p * 145}%)`; });
}
/** scale a text box so that it is exactly `width` wide */
function fit(e, width) { e.style.fontSize = '100px'; const r = document.createRange(); r.selectNodeContents(e); e.style.fontSize = (100 * width) / r.getBoundingClientRect().width + 'px'; }

/* ---------- footage: numbered stills of the real app, shown on a canvas ---------- */
const cache = new Map();
async function still(url) {
  if (cache.has(url)) { const b = cache.get(url); cache.delete(url); cache.set(url, b); return b; }
  const r = await fetch(url);
  if (!r.ok) throw new Error('missing footage ' + url);
  const b = await createImageBitmap(await r.blob());
  cache.set(url, b);
  if (cache.size > 6) { const k = cache.keys().next().value; cache.get(k).close(); cache.delete(k); }
  return b;
}
/** position between two recorded pointer positions */
const along = (fr, q) => { const i = Math.min(fr.length - 1, Math.floor(q)), j = Math.min(fr.length - 1, i + 1), u = q - i; return [mix(fr[i].x, fr[j].x, u), mix(fr[i].y, fr[j].y, u)]; };
class Footage {
  constructor(parent, name, w, h, css = '') {
    this.name = name; this.w = w; this.h = h; this.cur = -1;
    this.box = el(parent, 'panel', '', `width:${w}px;height:${h}px;${css}`);
    this.cv = document.createElement('canvas'); this.cv.width = this.cv.height = 2000;
    this.box.appendChild(this.cv);
    this.sheen = el(this.box, 'sheen');
  }
  /** show still i with app point (cx, cy) in the middle of the panel */
  view(i, cx, cy, z, dy = 0) {
    this.cam = { cx, cy: cy + dy, z };
    this.cv.style.transform = `translate(${this.w / 2 - cx * z}px,${this.h / 2 - (cy + dy) * z}px) scale(${z})`;
    if (i !== this.cur) {
      this.cur = i;
      pending.push(still(`/work/footage/${this.name}/${String(i).padStart(3, '0')}.jpg`).then((b) => this.cv.getContext('2d').drawImage(b, 0, 0, 2000, 2000)));
    }
  }
  /** app coordinates -> panel coordinates */
  at(x, y) { const c = this.cam; return [this.w / 2 + (x - c.cx) * c.z, this.h / 2 + (y - c.cy) * c.z]; }
}
let pending = [];
const CURSOR = '<svg width="84" height="84" viewBox="0 0 24 24" style="display:block;filter:drop-shadow(0 6px 10px rgba(0,0,0,.45))"><path d="M4 2.2v17.2l4.6-4.3 2.9 6.6 3.2-1.4-2.9-6.5 6.3-.4z" fill="#0b0c0e" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>';
/** mouse pointer with a click pulse */
function pointer(parent) {
  const ring = el(parent, 'abs', '', 'left:-60px;top:-60px;width:120px;height:120px;border-radius:50%;border:7px solid #fff;box-sizing:border-box');
  const p = el(parent, 'abs', CURSOR, 'left:-14px;top:-8px;transform-origin:14px 8px');
  return (x, y, t, clicks = [], s = 1) => {
    let press = 0, r = 0, ro = 0;
    clicks.forEach((c) => { press = Math.max(press, t < c ? pr(t, c - 0.07, c) : 1 - pr(t, c, c + 0.12)); if (t >= c && t < c + 0.4) { r = pr(t, c, c + 0.4); ro = 1 - r; } });
    tf(p, { x, y, s: s * (1 - 0.2 * press) });
    tf(ring, { x, y, s: s * (0.2 + 1.1 * r), o: ro });
  };
}
