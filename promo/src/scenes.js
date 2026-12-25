/* OpenFolio promo, 28 s at 120 BPM: one beat is 0.5 s, one bar is 2 s. */
const DURATION = 28;
const S = document.getElementById('stage');
const scene = (bg = '') => el(S, 'scene', '', bg ? `background:${bg}` : '');
let gid = 0;
const LOGO = () => { const g = 'g' + gid++; return `<svg viewBox="0 0 36 36" style="display:block;width:100%;height:100%;overflow:visible"><defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0f766e"/><stop offset="1" stop-color="#0d9488"/></linearGradient></defs>
<g class="tile"><rect width="36" height="36" rx="10" fill="url(#${g})"/></g><g class="page"><path d="M11 8.5A2.5 2.5 0 0 1 13.5 6h6.7l6.3 6.3V27.5A2.5 2.5 0 0 1 24 30H13.5A2.5 2.5 0 0 1 11 27.5v-19z" fill="#fff"/><path class="fold" d="M20.2 6v4.8a1.5 1.5 0 0 0 1.5 1.5h4.8L20.2 6z" fill="#99f6e4"/>
<rect class="l" x="14.5" y="16" width="8.5" height="2" rx="1" fill="#0f766e"/><rect class="l" x="14.5" y="20" width="6.5" height="2" rx="1" fill="#0d9488" opacity=".7"/><rect class="l" x="14.5" y="24" width="4.5" height="2" rx="1" fill="#14b8a6" opacity=".55"/></g></svg>`; };
const updates = [];
/** register a scene that is alive in [a, b) */
const live = (sc, a, b, fn) => updates.push((t) => { if (show(sc, t >= a && t < b)) fn(t); });

function build(PG) {
  /* ------------------------------------------------ 0 - 4.5  hook: the upload, STOP, rewind */
  {
    const sc = scene('radial-gradient(900px 700px at 50% 62%, #3a0f0d 0%, #160807 55%, #0a0505 100%)');
    const cam = el(sc, 'abs', '', 'inset:0;transform-style:preserve-3d');
    // server room behind
    const room = el(cam, 'abs', '', 'left:-200px;top:1080px;width:1480px;height:1200px');
    for (let k = 0; k < 7; k++) {
      let u = '';
      for (let j = 0; j < 9; j++) u += `<div style="height:74px;margin:9px 10px;border-radius:7px;background:linear-gradient(#2b1a1a,#190f0f);box-shadow:inset 0 1px 0 #543030;position:relative"><i class="led" style="position:absolute;left:14px;top:30px;width:13px;height:13px;border-radius:9px"></i><i class="led" style="position:absolute;left:36px;top:30px;width:13px;height:13px;border-radius:9px"></i><i style="position:absolute;right:12px;top:18px;width:86px;height:38px;background:repeating-linear-gradient(90deg,#0c0606 0 7px,transparent 7px 13px)"></i></div>`;
      el(room, 'abs', u, `left:${k * 212}px;top:0;width:200px;height:860px;background:#120a0a;border-radius:10px;box-shadow:0 0 0 2px #3a2020`);
    }
    room.style.filter = 'blur(5px) brightness(.8)';
    // the machine that swallows the page
    const back = el(cam, 'abs', '', 'left:110px;top:1740px;width:860px;height:64px;background:linear-gradient(#4a2a28,#2c1816);clip-path:polygon(9% 0,91% 0,100% 100%,0 100%)');
    const slot = el(cam, 'abs', '', 'left:246px;top:1762px;width:588px;height:20px;border-radius:12px;background:#ff3b2f;box-shadow:0 0 70px 18px rgba(255,59,47,.75)');
    const clip = el(cam, 'abs', '', 'left:-400px;top:-900px;width:1880px;height:2674px;overflow:hidden;perspective:1700px;perspective-origin:940px 1440px');
    const paper = el(clip, 'abs sheet', PG, 'left:634px;top:1044px;width:612px;height:792px;transform-origin:50% 50%');
    // hand-drawn circles: a slightly open, slightly growing ellipse around each private detail
    const loopPath = (w, h) => 'M' + [...Array(41)].map((_, i) => { const a = -2.2 + (i / 40) * 6.9, g = 1 + i * 0.0035; return `${(w / 2 + Math.cos(a) * (w / 2) * g).toFixed(1)} ${(h / 2 + Math.sin(a) * (h / 2) * g).toFixed(1)}`; }).join('L');
    const marks = [[108, 168, 116, 34], [106, 283, 162, 36], [384, 331, 164, 58]].map(([x, y, w, h]) =>
      el(paper, 'abs', `<svg width="${w}" height="${h}" style="overflow:visible;display:block"><path pathLength="1" d="${loopPath(w, h)}" fill="none" stroke="#ff3b2f" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`, `left:${x}px;top:${y}px`).querySelector('path'));
    marks.forEach((m) => { m.style.strokeDasharray = '1.02 2'; });
    const front = el(cam, 'abs', '', 'left:110px;top:1772px;width:860px;height:520px;border-radius:0 0 30px 30px;background:linear-gradient(#2a1615,#120908);box-shadow:inset 0 3px 0 #7a3a34,0 -30px 60px rgba(255,59,47,.15)');
    const lip = el(cam, 'abs', '', 'left:228px;top:1772px;width:624px;height:16px;border-radius:0 0 12px 12px;background:#0a0404');
    const scr = el(front, 'abs mono', '', 'left:44px;top:56px;width:772px;height:210px;border-radius:20px;background:#0a0404;box-shadow:inset 0 0 0 3px #4a201d;color:#ff6a5f;font-size:37px');
    const lab = el(scr, 'abs', 'bank-statement.pdf', 'left:36px;top:30px;color:#fff');
    const num = el(scr, 'abs', '', 'right:36px;top:18px;font-size:58px;letter-spacing:-.05em');
    el(scr, 'abs', '', 'left:36px;top:118px;width:700px;height:50px;border-radius:12px;background:#2a1210');
    const bar = el(scr, 'abs', '', 'left:36px;top:118px;width:700px;height:50px;border-radius:12px;background:linear-gradient(90deg,#b81f16,#ff3b2f);transform-origin:0 50%');
    const leds = [...sc.querySelectorAll('.led')];
    const t1 = words(cam, 'This is your/*bank* *statement.*', 'left:64px;top:62px;font-size:146px');
    const t2 = words(cam, 'This is a/*stranger’s* *server.*', 'left:64px;top:1142px;font-size:146px;letter-spacing:-.06em');
    // STOP card
    const stop = scene('#ff3b2f');
    const st = el(stop, 'c h', 'STOP.', 'font-weight:900;font-size:352px;color:#0b0404;white-space:nowrap;letter-spacing:-.07em');
    const st2 = el(stop, 'c h', 'STOP.', 'font-weight:900;font-size:352px;color:transparent;-webkit-text-stroke:4px rgba(11,4,4,.55);white-space:nowrap;letter-spacing:-.07em');
    const st3 = el(stop, 'c h', 'STOP.', 'font-weight:900;font-size:352px;color:transparent;-webkit-text-stroke:4px rgba(11,4,4,.55);white-space:nowrap;letter-spacing:-.07em');
    // tape overlay
    const vhs = scene('');
    const lines = el(vhs, 'abs', '', 'inset:0;background:repeating-linear-gradient(0deg,rgba(0,0,0,.34) 0 3px,transparent 3px 7px)');
    const bands = [0, 1, 2].map(() => el(vhs, 'abs', '', 'left:-10px;width:1100px;height:90px;background:repeating-linear-gradient(90deg,rgba(255,255,255,.75) 0 3px,transparent 3px 11px,rgba(255,255,255,.4) 11px 13px,transparent 13px 29px);mix-blend-mode:screen'));
    const rew = el(vhs, 'c mono', '<span style="letter-spacing:-.2em">◀◀</span>&nbsp; REWIND', 'font-size:104px;padding:26px 60px 30px;background:#050505;color:#fff;text-shadow:7px 0 0 #ff3b2f,-7px 0 0 #14b8a6;white-space:nowrap');

    const world = (t, T = t, morph = 0) => {
      const go = pr(t, 1.36, 1.8, E.io);
      const drift = kf(t, 0, 0, 1.4, 1, E.outCubic);
      const sh = hit(t, 2.75, 7) * 5;
      cam.style.transform = `translate3d(${wob(t * 26, 3) * sh}px,${-1080 * go + wob(t * 26, 4) * sh}px,0) `;
      // page pose: held up to the viewer, then dropped into the slot
      const feed = pr(t, 1.7, 2.95, E.lin);
      let P = {
        x: mix(90, 0, go), y: kf(t, 0, 452, 1.36, 470, E.outCubic, 1.8, 1238, E.io) + feed * 290,
        s: kf(t, 0, 1.2, 0.5, 1.37, E.out, 1.36, 1.43, E.lin, 1.8, 0.74, E.io),
        rx: kf(t, 0, 24, 0.5, 11, E.out, 1.36, 8, E.lin, 1.8, 0, E.io), ry: kf(t, 0, -26, 0.5, -11, E.out, 1.36, -7, E.lin, 1.8, 0, E.io), rz: kf(t, 0, 8, 0.5, 3, E.out, 1.36, 2, E.lin, 1.8, 0, E.io),
      };
      P.y -= 60;
      if (morph) { const q = morph, A = { x: 6, y: -310, s: 0.211, rx: 0, ry: 0, rz: 0 }; for (const k in P) P[k] = mix(A[k], P[k], q); }
      tf(paper, P);
      marks.forEach((m, i) => { const p = pr(t, 0.42 + i * 0.25, 0.66 + i * 0.25, E.cubic); m.style.strokeDashoffset = 1.03 * (1 - p); m.style.opacity = p > 0 ? 1 : 0; });
      const pop = morph ? pr(T, 27.72, 27.98, E.out) : 1;
      t1.forEach((w) => { w.style.transform = `translateY(${(1 - pop) * 145}%)`; });
      t1.box.style.transform = `translateX(${-6 * drift}px)`;
      rise(t2, t, [1.62, 1.68, 1.74, 1.86, 1.98]);
      const upTo = (q) => kf(q, 1.75, 0, 2.2, 0.41, E.cubic, 2.45, 0.78, E.cubic, 2.85, 0.99, E.outCubic), load = upTo(t);
      bar.style.transform = `scaleX(${Math.max(0.001, load)})`;
      num.textContent = Math.round(upTo(held(t)) * 100) + '%';
      slot.style.opacity = 0.65 + 0.35 * Math.sin(t * 40);
      leds.forEach((d, i) => { const on = rnd(Math.floor(held(t) * 12 + i * 0.37) + i * 7.7) > 0.45; d.style.background = on ? '#ff3b2f' : '#3d1512'; d.style.boxShadow = on ? '0 0 22px 5px rgba(255,59,47,.8)' : 'none'; });
    };
    updates.push((t) => {
      const loop = t >= 27.5;
      if (!show(sc, t < 4.5 || loop)) return;
      if (loop) { sc.style.zIndex = 50; sc.style.opacity = pr(t, 27.5, 27.62, E.lin); sc.style.background = 'radial-gradient(900px 700px at 50% 62%, #3a0f0d 0%, #160807 55%, #0a0505 100%)'; world(0, t, pr(t, 27.5, 27.97, E.io)); return; }
      sc.style.zIndex = 0; sc.style.opacity = 1;
      if (t < 3.75) world(Math.min(t, 3));
      else world(kf(t, 3.75, 2.98, 4.46, 0, E.cubic));
    });
    live(stop, 3, 3.75, (t) => {
      const p = pr(t, 3, 3.1, E.outCubic), sh = hit(t, 3.03, 8) * 34, n = Math.floor(t * 60);
      const x = wob(n * 0.9, 1) * sh, y = wob(n * 0.9, 2) * sh, s = mix(2.6, 1, p) * (1 + 0.05 * pr(t, 3.1, 3.75, E.lin));
      tf(st, { x, y, s, rz: -5 }); const g = pr(t, 3.08, 3.34, E.out);
      tf(st2, { x, y: y - 300 * g, s, rz: -5, o: g }); tf(st3, { x, y: y + 300 * g, s, rz: -5, o: g });
    });
    live(vhs, 3.75, 4.5, (t) => {
      const n = Math.floor(t * 60);
      bands.forEach((b, i) => { tf(b, { y: ((rnd(i) * 1400 + t * (1900 + i * 700)) % 1500) - 200, x: (rnd(n + i) - 0.5) * 60 }); });
      tf(rew, { y: 0, x: (rnd(n) - 0.5) * 16, sk: (rnd(n + 5) - 0.5) * 9, o: Math.floor(t * 8) % 2 || t < 4.1 ? 1 : 0.55 });
      lines.style.transform = `translateY(${(n % 2) * 3}px)`;
    });
  }

  /* ------------------------------------------------ 4.5 - 8  the question, the drop, the name */
  {
    const sc = scene('radial-gradient(1000px 900px at 50% 70%, #0d3b37 0%, #071a19 60%, #050d0d 100%)');
    const win = el(sc, 'c', `<div style="position:absolute;left:36px;top:32px;display:flex;gap:15px"><i style="width:24px;height:24px;border-radius:99px;background:#ff5f57"></i><i style="width:24px;height:24px;border-radius:99px;background:#febc2e"></i><i style="width:24px;height:24px;border-radius:99px;background:#28c840"></i></div><div style="position:absolute;left:190px;right:36px;top:20px;height:48px;border-radius:14px;background:#0b1413;color:#99f6e4;font:600 26px/48px Inter;padding-left:24px">Your browser</div>`, 'width:840px;height:900px;border-radius:34px;background:#152423;box-shadow:0 0 0 3px rgba(153,246,228,.35),0 60px 140px rgba(0,0,0,.6)');
    const body = el(win, 'abs', '', 'left:18px;right:18px;top:88px;bottom:18px;border-radius:20px;background:#0a1110;overflow:hidden');
    const paper = el(sc, 'c sheet', PG, 'width:612px;height:792px');
    const white = el(paper, 'abs', '', 'inset:0;background:#fff');
    const q = words(sc, 'What if it *never*/left your browser?', 'left:64px;top:58px;font-size:116px');
    const lt = scene('var(--paper)');
    const rings = [0, 1, 2].map((i) => el(lt, 'c', '', `width:400px;height:400px;border-radius:${120 + i * 20}px;border:${i ? 6 : 26}px solid ${['#14b8a6', '#0f766e', '#99f6e4'][i]};box-sizing:border-box`));
    const bits = [...Array(26)].map((_, i) => el(lt, 'c', '', `width:${18 + rnd(i) * 40}px;height:${14 + rnd(i + 9) * 14}px;border-radius:8px;background:${['#14b8a6', '#0f766e', '#0b0c0e', '#ff3b2f', '#facc15'][i % 5]}`));
    const glow = el(lt, 'c', '', 'width:900px;height:900px;border-radius:50%;background:radial-gradient(rgba(20,184,166,.28),transparent 65%)');
    const logo = el(lt, 'c', LOGO(), 'width:460px;height:460px;filter:drop-shadow(0 40px 50px rgba(15,118,110,.35))');
    const name = words(lt, 'Open Folio', 'left:0;width:1080px;text-align:center;top:520px;font-size:190px;color:#0b0c0e;word-spacing:-.27em');
    name[1].style.color = '#0f766e';
    const tag = words(lt, '74 PDF tools./*Zero* *uploads.*', 'left:0;width:1080px;text-align:center;top:742px;font-size:112px;color:#0b0c0e');
    const [tile, pg] = [logo.querySelector('.tile'), logo.querySelector('.page')];
    [tile, pg].forEach((g) => { g.style.transformOrigin = '18px 18px'; });
    live(sc, 4.5, 6, (t) => {
      rise(q, t, [4.5, 4.62, 4.74, 5.0, 5.25, 5.37, 5.5], 0, 0.34);
      const suck = pr(t, 5.68, 5.99, E.inCubic);
      sink(q, t, 5.72, 0.012, 0.16);
      const inn = spring(t, 4.62, 1.7, 7.5);
      tf(win, { y: mix(1100, 270, inn) + (1 - suck) * wob(t * 0.8) * 4, s: mix(1, 0.05, suck), rx: mix(26, 5, inn), o: 1 - pr(t, 5.88, 5.98, E.lin) });
      const land = pr(t, 4.5, 5.12, E.io);
      tf(paper, { y: mix(mix(392, 390, land), 0, suck), x: mix(90, 0, land), sx: mix(1, 198 / 612 / 0.38, suck), sy: mix(1, 307 / 792 / 0.38, suck), s: mix(mix(1.2, 1.02, land), 0.38, suck), rx: mix(24, 5, land) * (1 - suck), ry: mix(-26, 0, land) + suck * 360, rz: mix(8, 0, land) });
      white.style.opacity = pr(t, 5.8, 5.96, E.lin);
    });
    live(lt, 6, 8.02, (t) => {
      const k = spring(t, 6, 2.3, 7), up = pr(t, 6.32, 6.72, E.io), out = pr(t, 7.66, 8.0, E.lin);
      const sh = hit(t, 6, 7) * 22;
      const zs = mix(1, 0.72, up) * Math.pow(92, out * out), aim = pr(out, 0, 0.5, E.cubic);
      tf(logo, { x: wob(t * 40, 1) * sh - 9.6 * zs * aim, y: mix(mix(0, -250, up), 0, aim) + wob(t * 40, 2) * sh + 12.8 * zs * aim, s: zs, rz: (1 - k) * -14 });
      logo.style.filter = out > 0 ? 'none' : 'drop-shadow(0 40px 50px rgba(15,118,110,.35))'; logo.style.zIndex = out > 0 ? 5 : 0;
      tile.style.transform = `scale(${0.35 + 0.65 * k})`;
      pg.style.transform = `scale(${1 + 0.22 * hit(t, 6, 8)})`;
      rings.forEach((r, i) => { const p = pr(t, 6 + i * 0.07, 6.75 + i * 0.1, E.out); tf(r, { s: 0.6 + p * (3.4 + i * 0.7), rz: p * 30, o: 1 - pr(t, 6.2 + i * 0.05, 6.75 + i * 0.1, E.lin) }); });
      bits.forEach((b, i) => { const a = rnd(i + 40) * 6.283, d = 300 + rnd(i + 70) * 560, p = pr(t, 6, 6.95, E.out); tf(b, { x: Math.cos(a) * d * p, y: Math.sin(a) * d * p + 260 * (t - 6) ** 2, rz: a * 57 + (t - 6) * 260 * (rnd(i) - 0.5), s: 1 - pr(t, 6.45, 7.05, E.inCubic) }); });
      tf(glow, { y: -200, s: 1 + 0.4 * hit(t, 7, 6) });
      rise(name, t, 6.42, 0.07); rise(tag, t, [6.72, 6.78, 6.84, 7.0, 7.08], 0, 0.34);
      sink(name, t, 7.78, 0.02, 0.18); sink(tag, t, 7.74, 0.012, 0.18);
    });
  }

  /* ------------------------------------------------ 8 - 10  Edit. */
  {
    const sc = scene('linear-gradient(170deg,#0f766e 35%,#0b5a54)');
    const w = words(sc, 'Edit.', 'left:52px;top:-4px;font-size:330px');
    const wrap = el(sc, 'c', '', 'width:980px;height:760px');
    const f = new Footage(wrap, 'edit', 980, 760, 'left:0;top:0;');
    const cur = pointer(wrap);
    live(sc, 8, 10.14, (t) => {
      const inn = spring(t, 8.02, 1.4, 9.5), wh = pr(t, 9.86, 10.14, E.io);
      sc.style.transform = `translateX(${-1080 * wh}px)`;
      rise(w, t, 8.02, 0, 0.36);
      tf(wrap, { y: mix(1000, 190, inn), rx: mix(38, 7, inn), ry: mix(-14, -5, pr(t, 8.1, 10, E.lin)), rz: mix(6, -1.5, inn), s: 1 + 0.02 * hit(t, 9.62, 9) });
      const h = held(t), q = kf(t, 8.5, 0, 8.98, 26, E.lin), i = h < 8.5 ? 0 : h < 9.12 ? Math.ceil(kf(h, 8.5, 0, 8.98, 26, E.lin)) : 27 + clamp(Math.floor((h - 9.14) / 0.045), 0, 13);
      const z = kf(t, 8.2, 1.12, 8.62, 1.5, E.io, 10, 1.6, E.lin), cy = kf(t, 8.2, 520, 8.62, 735, E.io);
      f.view(i, 534, cy, z, i >= 27 ? 8.5 : 0);
      f.sheen.style.transform = `translateX(${mix(-900, 1300, pr(t, 8.3, 9.4, E.cubic))}px)`;
      const fr = META.edit.frames;
      const pen = along(fr, q), tgt = [mix(700, pen[0], pr(t, 8.2, 8.48, E.cubic)), mix(900, pen[1], pr(t, 8.2, 8.48, E.cubic))];
      const a = i <= 26 ? tgt : [mix(fr[26].x, fr[27].x, pr(t, 9.0, 9.12, E.cubic)) + 250 * pr(t, 9.2, 9.6), fr[27].y + 8 + 110 * pr(t, 9.2, 9.6)];
      cur(...f.at(...a), t, [8.5, 9.13]);
    });
  }

  /* ------------------------------------------------ 10 - 12  Sign. */
  {
    const sc = scene('var(--paper)');
    const w = words(sc, 'Sign.', 'left:52px;top:-4px;font-size:330px;color:#0b0c0e');
    const wrap = el(sc, 'c', '', 'width:980px;height:760px');
    const f = new Footage(wrap, 'sign', 980, 760, 'left:0;top:0;');
    const cur = pointer(wrap);
    live(sc, 9.86, 12.14, (t) => {
      const wh = pr(t, 9.86, 10.14, E.io), out = pr(t, 11.86, 12.14, E.io);
      sc.style.transform = `translate(${1080 * (1 - wh)}px,${-1080 * out}px)`;
      rise(w, t, 9.98, 0, 0.4);
      tf(wrap, { y: 190, rx: 6, ry: mix(9, 3, pr(t, 10, 12, E.lin)), rz: 1.2, s: 1 + 0.03 * hit(t, 11.5, 9) });
      const h = held(t), q = t < 11.3 ? kf(t, 10.28, 0, 11.14, 48, E.lin) : 50 + kf(t, 11.42, 0, 11.72, 22, E.lin);
      const i = h < 10.28 ? 0 : h < 11.3 ? Math.ceil(kf(h, 10.28, 0, 11.14, 48, E.lin)) : h < 11.34 ? 49 : 50 + Math.round(kf(h, 11.42, 0, 11.72, 22, E.lin));
      const ph = pr(t, 11.3, 11.56, E.io);
      f.view(i, mix(500, 470, ph), mix(500, 800, ph), mix(kf(t, 10, 1.7, 11.3, 1.95, E.lin), 1.72, ph));
      f.sheen.style.transform = `translateX(${mix(-900, 1300, pr(t, 10.1, 11.2, E.cubic))}px)`;
      const fr = META.sign.frames, b = fr[49], g = fr[50];
      let a = along(fr, q);
      if (t >= 11.14 && t < 11.34) { const p = pr(t, 11.14, 11.27, E.cubic); a = [mix(fr[48].x, b.x, p), mix(fr[48].y, b.y, p)]; }
      if (t >= 11.34) { const p = pr(t, 11.34, 11.42, E.cubic); if (t < 11.42) a = [mix(b.x, g.x, p), mix(b.y, g.y, p)]; }
      cur(...f.at(...a), t, [11.29, 11.74]);
    });
  }

  /* ------------------------------------------------ 12 - 14  Redact. */
  {
    const sc = scene('#ff3b2f');
    const w = words(sc, 'Redact.', 'left:52px;top:6px;font-size:286px;color:#0b0404');
    const paper = el(sc, 'c sheet', PG, 'width:612px;height:792px');
    // positions measured in the PDF that the app's Auto-Redact tool really produced
    const bars = [[120.7, 206.7, 217.3], [120.7, 234.7, 127.3], [120.7, 262, 108.7], [120.7, 290, 128]].map(([x, y, bw]) => el(paper, 'abs', '', `left:${x}px;top:${y}px;width:${bw}px;height:22px;background:#0b0404;transform-origin:0 50%`));
    const times = [12.5, 12.75, 13.0, 13.25];
    const flood = el(sc, 'abs', '', 'left:0;top:0;width:1080px;height:1080px;background:#0b0404;transform-origin:0 0');
    live(sc, 11.86, 14, (t) => {
      const inn = pr(t, 11.86, 12.14, E.io), pull = pr(t, 13.38, 13.66, E.io), n = Math.floor(t * 60);
      let sh = 0; times.forEach((q) => { sh += hit(t, q + 0.05, 16) * 15; });
      sc.style.transform = `translateY(${1080 * (1 - inn)}px)`; w.box.style.transform = `translate(${wob(n, 3) * sh}px,${wob(n, 4) * sh}px)`;
      rise(w, t, 12.0, 0, 0.36);
      const s = mix(mix(2.35, 2.55, pr(t, 12, 13.4, E.lin)), 1.0, pull);
      tf(paper, { x: mix(306 * s - 540 + 30, 0, pull) + wob(n, 1) * sh, y: mix((396 - 246) * s + 315, 250, pull) + wob(n, 2) * sh, s, rx: mix(4, 8, pull), rz: mix(-3, 3.5, pull) });
      bars.forEach((b, i) => { const p = pr(t, times[i], times[i] + 0.09, E.outCubic); b.style.transform = `scale(${p * (1 + 0.05 * hit(t, times[i] + 0.09, 10))},${1 + 0.45 * hit(t, times[i] + 0.05, 24)})`; });
      const fl = pr(t, 13.76, 13.98, E.inCubic);
      show(flood, fl > 0);
      flood.style.transform = `translate(${mix(369, 0, fl)}px,${mix(588, 0, fl)}px) scale(${mix(0.196, 1, fl)},${mix(0.021, 1, fl)})`;
    });
  }

  /* ------------------------------------------------ 14 - 16  Word. Excel. */
  [['word', 'Word.', '#2456d6', 14, 15.1, 14], ['excel', 'Excel.', '#12804a', 14.94, 16, 15]].forEach(([id, label, bg, a, b, on], n) => {
    const sc = scene(bg);
    const w = words(sc, label, 'left:52px;top:-4px;font-size:330px');
    const H = n ? 610 : 760;
    const wrap = el(sc, 'c', '', `width:980px;height:${H}px`);
    const f = new Footage(wrap, id, 980, H, 'left:0;top:0;');
    const ring = n ? el(f.box, 'abs', '', 'width:122px;height:52px;border:6px solid #facc15;border-radius:16px;box-sizing:border-box') : null;
    live(sc, a, b, (t) => {
      const inn = n ? pr(t, 14.9, 15.12, E.io) : 1, out = n ? 0 : pr(t, 14.9, 15.12, E.io);
      sc.style.transform = `translateY(${n ? -1080 * (1 - inn) : 1080 * out}px)`;
      rise(w, t, on + 0.02, 0, 0.32);
      const k = n ? 1 : spring(t, 14.0, 1.6, 12);
      tf(wrap, { y: mix(900, 190, k), rx: 7, ry: n ? mix(7, 3, t - 15) : mix(-8, -3, t - 14), rz: n ? 1.4 : -1.4, s: 1 + 0.035 * hit(t, 15.66, 9) * n });
      if (n) {
        const h = held(t), i = h < 15.28 ? 0 : h < 15.62 ? 1 + clamp(Math.floor((h - 15.28) / 0.085), 0, 3) : 5;
        f.view(i, 412, 268, kf(t, 15, 1.38, 15.9, 1.42, E.lin));
        const [x, y] = f.at(684, 255); tf(ring, { x: x - 61, y: y - 26, s: 1 + 0.6 * hit(t, 15.66, 10), o: held(t) > 15.65 ? 1 : 0 });
      } else f.view(clamp(Math.floor((held(t) - 14.28) / 0.034), 0, 17), 500, kf(t, 14, 440, 15, 430, E.lin), kf(t, 14, 1.12, 14.9, 1.2, E.lin));
      f.sheen.style.transform = `translateX(${mix(-900, 1300, pr(t, on + 0.1, on + 0.8, E.cubic))}px)`;
    });
  });

  /* ------------------------------------------------ 16 - 18  the wall of 74 */
  {
    const sc = scene('radial-gradient(900px 900px at 50% 50%, #0c3532 0%, #061110 70%)');
    const wall = el(sc, 'c', '', 'width:1840px;height:1716px;transform-style:preserve-3d');
    const cards = [...Array(74)].map((_, i) => {
      const last = i >= 70, x = (i % 5) * 368 + (last ? 184 : 0), y = Math.floor(i / 5) * 114;
      const c = el(wall, 'abs', `<img src="/work/footage/cards/${String(i).padStart(3, '0')}.png" style="width:344px;height:90px;display:block">`, `left:${x}px;top:${y}px;width:344px;height:90px;border-radius:16px;overflow:hidden;box-shadow:0 0 0 2px rgba(153,246,228,.28);background:#0a0a0a`);
      c.dataset.d = Math.hypot(x + 172 - 920, (y + 45 - 858) * 1.1);
      return c;
    });
    const shade = el(sc, 'abs', '', 'inset:0;background:radial-gradient(620px 420px at 50% 50%, rgba(4,14,13,.95) 30%, rgba(4,14,13,.0) 100%)');
    const big = el(sc, 'c h', '74', 'font-size:520px;font-weight:900;letter-spacing:-.07em;white-space:nowrap');
    const sub = words(sc, '*tools* *in* *one* *tab*', 'left:0;width:1080px;text-align:center;top:716px;font-size:128px;color:#99f6e4');
    live(sc, 16, 18, (t) => {
      const back = pr(t, 16, 17.1, E.io), off = pr(t, 17.86, 17.99, E.inCubic);
      tf(wall, { x: mix(0, -20, back), y: mix(0, 0, back), z: 0, s: mix(2.7, 0.93, back) * (1 + 0.05 * pr(t, 17, 18, E.lin)), rx: mix(0, 34, back), rz: mix(0, -17, back) + (t - 16) * 1.5 });
      cards.forEach((c, i) => { const d = +c.dataset.d, p = pr(t, 15.86 + d / 2600, 16.2 + d / 2600, E.back), wv = Math.exp(-(((t - 17) * 1500 - d) ** 2) / 26000) * (t > 17 ? 1 : 0); c.style.transform = `translateZ(${(1 - p) * 500 + wv * 90}px) scale(${Math.max(0, p)})`; c.style.boxShadow = `0 0 0 ${2 + wv * 5}px rgba(${wv > 0.02 ? '94,234,212' : '153,246,228'},${0.28 + wv * 0.7})`; });
      const cnt = pr(t, 16.3, 17, E.outCubic);
      big.textContent = Math.max(1, Math.round(74 * pr(held(t), 16.3, 17, E.outCubic)));
      shade.style.opacity = pr(t, 16.3, 16.7, E.lin);
      tf(big, { y: -70, s: (0.72 + 0.28 * cnt) * (1 + 0.2 * hit(t, 17, 8)), o: pr(t, 16.24, 16.4, E.lin) });
      rise(sub, t, 17.0, 0.07, 0.34);
      sc.style.transform = off > 0 ? `scale(${1 + off * 0.1},${Math.max(0.004, 1 - off)})` : '';
      sc.style.filter = off > 0 ? `brightness(${1 + off * 6})` : 'none';
    });
  }

  /* ------------------------------------------------ 18 - 20  the dare */
  {
    const sc = scene('#050607');
    const w = words(sc, 'Now turn *off*/your Wi-Fi.', 'left:64px;top:76px;font-size:168px');
    const wifi = el(sc, 'c', `<svg width="330" height="250" viewBox="0 0 24 18" fill="none" stroke-width="2.3" stroke-linecap="round" style="overflow:visible"><path d="M1.6 6.2a15 15 0 0 1 20.8 0"/><path d="M5.2 10a10 10 0 0 1 13.6 0"/><path d="M8.7 13.6a5 5 0 0 1 6.6 0"/><path d="M12 17h.01" stroke-width="3"/></svg>`);
    const arcs = [...wifi.querySelectorAll('path')].reverse();
    const tog = el(sc, 'c', '', 'width:380px;height:206px;border-radius:120px');
    const knob = el(tog, 'abs', '', 'left:15px;top:15px;width:176px;height:176px;border-radius:50%;background:#fff;box-shadow:0 12px 26px rgba(0,0,0,.45)');
    const cur = pointer(sc);
    live(sc, 18, 20, (t) => {
      const off = pr(t, 19.0, 19.16, E.cubic);
      rise(w, t, [18.06, 18.16, 18.3, 18.48, 18.6], 0, 0.4);
      const inn = spring(t, 18.2, 1.7, 9);
      tf(tog, { y: 300, s: inn * (1 - 0.07 * (t < 19 ? pr(t, 18.92, 19) : 1 - pr(t, 19, 19.2))) });
      tog.style.background = `rgb(${mix(20, 52, off)},${mix(184, 55, off)},${mix(166, 60, off)})`;
      tog.style.boxShadow = `0 0 ${120 * (1 - off)}px ${20 * (1 - off)}px rgba(20,184,166,.45), inset 0 0 0 3px rgba(255,255,255,.14)`;
      knob.style.transform = `translateX(${174 * (1 - off)}px) scaleX(${1 + 0.25 * Math.sin(Math.PI * off)})`;
      tf(wifi, { y: 40, s: inn });
      arcs.forEach((a, i) => { const dead = held(t) > 19.08 + (3 - i) * 0.11; a.setAttribute('stroke', dead ? '#33373c' : '#2dd4bf'); a.style.opacity = !dead && t < 19 ? 0.65 + 0.35 * Math.sin(t * 9 - i * 1.1) : 1; });
      cur(...[mix(1010, 640, pr(t, 18.45, 18.92, E.cubic)) + 60 * pr(t, 19.4, 20, E.cubic), mix(1180, 856, pr(t, 18.45, 18.92, E.cubic)) + 60 * pr(t, 19.4, 20, E.cubic)], t, [19.0], 1.25);
      sc.style.filter = `brightness(${1 - 0.0 * off})`;
    });
  }

  /* ------------------------------------------------ 20 - 22  still works */
  {
    const sc = scene('#0b0c0e');
    const glow = el(sc, 'c', '', 'width:1500px;height:1100px;background:radial-gradient(closest-side,rgba(20,184,166,.55),transparent)');
    const w = words(sc, 'Still *works.*', 'left:56px;top:70px;font-size:216px');
    const pill = el(sc, 'abs', '<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#ff6a5f" stroke-width="2.4" stroke-linecap="round" style="vertical-align:-9px;margin-right:14px"><path d="M2 8.8a15 15 0 0 1 4.2-2.6M10.7 5a16 16 0 0 1 11.3 3.8M5 12.9a10 10 0 0 1 5.2-2.7M15.8 11.1a10 10 0 0 1 3.2 1.8M8.5 16.4a5 5 0 0 1 7 0M12 20h.01M2 2l20 20"/></svg>No internet', 'left:64px;top:96px;font:700 50px/86px Inter;letter-spacing:-.03em;color:#fff;background:#231210;border-radius:50px;padding:0 38px 0 28px;box-shadow:0 0 0 3px #6b2822');
    const wrap = el(sc, 'c', '', 'width:980px;height:800px');
    const f = new Footage(wrap, 'offline', 980, 800, 'left:0;top:0;');
    const flash = el(f.box, 'abs', '', 'inset:0;background:#14b8a6');
    const cur = pointer(wrap);
    // the app's own confirmation, lifted out of the same still
    const toast = el(sc, 'c', '', 'width:900px;height:190px');
    const tf2 = new Footage(toast, 'offline', 900, 190, 'left:0;top:0;border-radius:34px;background:#141414;');
    live(sc, 20, 22, (t) => {
      const inn = spring(t, 20.0, 1.5, 10);
      const i = held(t) < 20.62 ? 2 : 3, B = META.offline.button, bx = B.x + B.width / 2, by = B.y + B.height / 2;
      tf(glow, { y: 200, s: 0.6 + 0.5 * pr(t, 20.62, 21.1), o: pr(t, 20.6, 20.8, E.lin) });
      tf(wrap, { y: mix(1000, 200, inn), rx: mix(30, 6, inn), ry: mix(6, 2, pr(t, 20, 22, E.lin)), rz: mix(-5, 1, inn), s: 1 + 0.02 * hit(t, 21, 9) - 0.03 * pr(t, 20.7, 21) });
      f.view(i, kf(t, 20.1, 520, 20.5, 660, E.io, 20.68, 660, E.lin, 21.0, 540, E.io), kf(t, 20.1, 500, 20.5, 500, E.io, 21, 500, E.io), kf(t, 20.1, 1.02, 20.5, 1.4, E.io, 20.68, 1.4, E.lin, 21, 1.04, E.io, 22, 1.08, E.lin));
      flash.style.opacity = 0.5 * hit(t, 20.62, 12) + (held(t) > 20.62 ? 0 : -1);
      f.sheen.style.transform = `translateX(${mix(-900, 1300, pr(t, 20.2, 21.1, E.cubic))}px)`;
      cur(...f.at(mix(500, bx, pr(t, 20.12, 20.52, E.cubic)), mix(900, by + 4, pr(t, 20.12, 20.52, E.cubic))), t, [20.6]);
      const T = META.offline.toast;
      tf2.view(3, T.x + T.width / 2, T.y + T.height / 2, 900 / (T.width + 4));
      tf2.sheen.style.transform = `translateX(${mix(-900, 1200, pr(t, 21.05, 21.7, E.cubic))}px)`;
      const pop = spring(t, 20.74, 1.9, 9);
      show(toast, t > 20.74);
      tf(toast, { y: mix(620, 330, pop), s: (0.6 + 0.4 * pop) * (1 + 0.04 * hit(t, 21, 9)), rz: mix(8, -2, pop) });
      tf(pill, { s: spring(t, 20.08, 2.4, 10), o: 1 - pr(t, 20.86, 20.96, E.lin) }); pill.style.transformOrigin = '0 50%';
      rise(w, t, [21.0, 21.08], 0, 0.32);
    });
  }

  /* ------------------------------------------------ 22 - 24  four slams */
  [['No', 'uploads.', '#ff3b2f', '#0b0404'], ['No', 'sign-up.', '#f4f2ec', '#0b0c0e'], ['No', 'watermark.', '#14b8a6', '#04201d'], ['No', 'cost.', '#0b0c0e', '#ffffff']].forEach(([a, b, bg, fg], n) => {
    const t0 = 22 + n * 0.5, sc = scene(bg);
    const box = el(sc, 'c', '', 'width:960px;height:900px');
    const l2 = el(box, 'abs h', b, `left:0;bottom:120px;color:${fg};font-weight:900;white-space:nowrap;line-height:.95`);
    const l1 = el(box, 'abs h', `<span class="em">${a}</span>`, `left:0;color:${fg};white-space:nowrap;line-height:.9`);
    requestAnimationFrame(() => {}); // layout happens in ready()
    sc.fit = () => { fit(l2, 950); const fs = Math.min(330, parseFloat(l2.style.fontSize)); l2.style.fontSize = fs + 'px'; l1.style.fontSize = Math.max(250, fs * 1.05) + 'px'; l1.style.bottom = 120 + fs * 0.93 + 'px'; };
    fits.push(sc);
    const dot = n === 3 ? el(sc, 'c', '', 'width:100px;height:100px;border-radius:50%;background:#f4f2ec') : null;
    live(sc, t0, n === 3 ? 24.2 : t0 + 0.5, (t) => {
      const u = t - t0, p = pr(u, 0, 0.11, E.outCubic), d = n % 2 ? 1 : -1, f = Math.floor(t * 60), sh = hit(u, 0.05, 13) * 16;
      tf(box, { x: wob(f, 1) * sh, y: -95 + wob(f, 2) * sh, s: mix(1.7, 1, p) * (1 + 0.07 * u), rz: d * mix(9, 2, p) });
      l1.style.transform = `translateX(${(1 - pr(u, 0, 0.16, E.out)) * -500}px)`;
      if (dot) { const g = pr(t, 23.8, 24.12, E.inCubic); show(dot, g > 0); tf(dot, { x: 243, y: 177, s: 0.75 + g * 24 }); }
    });
  });

  /* ------------------------------------------------ 24 - 28  end card, then loops into the first frame */
  {
    const sc = scene('var(--paper)');
    const glow = el(sc, 'c', '', 'width:1300px;height:1300px;border-radius:50%;background:radial-gradient(closest-side,rgba(20,184,166,.2),transparent)');
    const logo = el(sc, 'c', LOGO(), 'width:300px;height:300px;filter:drop-shadow(0 34px 40px rgba(15,118,110,.32))');
    const name = words(sc, 'Open Folio', 'left:0;width:1080px;text-align:center;top:392px;font-size:196px;color:#0b0c0e;word-spacing:-.27em');
    name[1].style.color = '#0f766e';
    const tag = words(sc, '*Free* *and* *open* *source.*', 'left:0;width:1080px;text-align:center;top:606px;font-size:104px;color:#0b0c0e');
    const url = el(sc, 'c', '<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#2dd4bf" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><rect x="4" y="11" width="16" height="10" rx="2.5"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg><span></span><i style="width:5px;height:56px;background:#2dd4bf;margin-left:-14px"></i>', 'width:868px;height:132px;border-radius:70px;background:#0b0c0e;color:#fff;font:700 54px Inter;letter-spacing:-.035em;display:flex;align-items:center;justify-content:center;gap:22px;box-shadow:0 34px 60px rgba(11,12,14,.28);white-space:nowrap');
    const [txt, caret] = [url.querySelector('span'), url.querySelector('i')];
    const ADDRESS = 'openfolio-nine.vercel.app';
    const cur = pointer(sc);
    const [tile] = [logo.querySelector('.tile')]; tile.style.transformOrigin = '18px 18px';
    live(sc, 24.1, 28.01, (t) => {
      const k = spring(t, 24.1, 1.9, 7), beat = [24.5, 25, 25.5, 26, 26.5, 27].reduce((a, b) => Math.max(a, hit(t, b, 8)), 0);
      tf(glow, { y: -150, s: 1 + 0.06 * beat });
      tf(logo, { y: -310 + (1 - k) * 60, s: k * (1 + 0.035 * beat), rz: (1 - k) * -20 });
      rise(name, t, 24.28, 0.08); rise(tag, t, 24.6, 0.07);
      const u = spring(t, 25.0, 1.9, 9), n = clamp(Math.floor((held(t) - 25.12) / 0.034), 0, ADDRESS.length);
      txt.textContent = ADDRESS.slice(0, n); caret.style.opacity = n < ADDRESS.length || Math.floor(t * 3) % 2 ? 1 : 0;
      const press = t < 26.5 ? pr(t, 26.42, 26.5) : 1 - pr(t, 26.5, 26.75);
      tf(url, { y: 300, s: u * (1 - 0.05 * press) });
      url.style.background = held(t) > 26.49 ? '#0f766e' : '#0b0c0e';
      cur(mix(1180, 800, pr(t, 25.9, 26.42, E.cubic)), mix(1180, 868, pr(t, 25.9, 26.42, E.cubic)), t, [26.5], 1.2);
    });
  }
}

const fits = [];
let META = {};
window.ready = (async () => {
  const doc = new DOMParser().parseFromString(await (await fetch('/src/props/statement.html')).text(), 'text/html');
  for (const n of ['edit', 'sign', 'offline']) META[n] = await (await fetch(`/work/footage/${n}.json`)).json();
  build(doc.querySelector('.pg').outerHTML);
  await Promise.all([...document.fonts].map((f) => f.load()));
  fits.forEach((s) => { s.style.display = ''; s.fit(); });
  await Promise.all([...document.images].map((i) => i.decode()));
})();
window.seek = async (t) => {
  pending = [];
  updates.forEach((u) => u(t));
  await Promise.all(pending);
};
window.DURATION = DURATION;
