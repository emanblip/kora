/* Kora 30-second promo — deterministic timeline. window.seek(seconds) renders any frame. */
(() => {
  'use strict';

  const FPS = 30;
  const DURATION = 30;
  const TAU = Math.PI * 2;
  const $ = (id) => document.getElementById(id);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lin = (t, a, b) => clamp((t - a) / (b - a));
  const mix = (a, b, p) => a + (b - a) * p;
  const frac = (x) => x - Math.floor(x);
  const eo3 = (p) => 1 - Math.pow(1 - p, 3);
  const eo5 = (p) => 1 - Math.pow(1 - p, 5);
  const eio = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
  const eob = (p, s = 1.70158) => 1 + (s + 1) * Math.pow(p - 1, 3) + s * Math.pow(p - 1, 2);
  const pulse = (t, a, b, f = 0.12) => eo3(lin(t, a, a + f)) * (1 - eo3(lin(t, b - f, b)));
  const bump = (t, at, w = 0.08) => Math.exp(-Math.pow((t - at) / w, 2));
  const n2 = (v) => (Math.round(v * 100) / 100).toFixed(2);
  const clamp255 = (v) => Math.max(0, Math.min(255, Math.round(v)));
  const makeRng = (seed) => { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };

  const els = {};
  const ids = [
    's1','s1-blob-a','s1-blob-b','s1-fx','s1-inner','s1-eyebrow','s1-title','s1-card','s1-typed','s1-last','s1-caret','s1-send','s1-ring','s1-ring2','s1-arc','s1-chips','s1-ring-a','s1-ring-b','s1-emblem','s1-foot',
    's2','s2-glow-a','s2-glow-b','s2-fx','s2-inner','s2-eyebrow','s2-t1','s2-t2','s2-orb','s2-phone','s2-livepill','s2-build','s2-progress','s2-dots','s2-pct','s2-scan','s2-pops','s2-site','s2-dwtop','s2-dwkicker','s2-dwh','s2-dwp','s2-dwcard','s2-dwinput','s2-dwtyped','s2-dwcaret','s2-dwbtn','s2-dwstat','s2-dwtask','s2-agentpill',
    's3','s3-blob-a','s3-blob-b','s3-fx','s3-inner','s3-t1','s3-t2','s3-ask','s3-asktext','s3-phone','s3-pvtitle-a','s3-pvtitle-b','s3-before','s3-after-clip','s3-after','s3-newh','s3-hline','s3-sweep','s3-sweepsparks','s3-chipa','s3-chipb','s3-toast',
    's4','s4-ring','s4-blob','s4-fx','s4-inner','s4-t1','s4-t2','s4-burst','s4-phone','s4-starters','s4-preview','s4-surprise','s4-trustline','s4-score','s4-plus','s4-qprog','s4-qstatus','s4-ripple','s4-cursor','s4-cursor-ring',
    's5','s5-ring-a','s5-ring-b','s5-fx','s5-inner','s5-t1','s5-t2','s5-browser','s5-sharebtn','s5-sharering','s5-site','s5-made','s5-chat','s5-link','s5-copy','s5-copytext','s5-foot','s5-sparks',
    's6','s6-blob-a','s6-blob-b','s6-fx','s6-inner','s6-eyebrow','s6-t1','s6-t2','s6-orb','s6-hub','s6-orbit','s6-pulse-a','s6-pulse-b','s6-wire-glow-top','s6-wire-glow-right','s6-center','s6-orb-travel','s6-toast','s6-foot',
    's7','s7-fx','s7-inner','s7-emblem','s7-halo','s7-pulse-a','s7-pulse-b','s7-orbit-a','s7-orbit-b','s7-star','s7-word','s7-tag1','s7-tag2','s7-cta','s7-shine','s7-trust','s7-foot','s7-confetti',
    'flash'
  ];
  ids.forEach((id) => { els[id] = $(id); });

  const q = (sel, root = document) => root.querySelector(sel);
  const qa = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const S1_CHIPS = qa('[data-s1-chip]');
  const S3_SPARKS = qa('.s3-spark');
  const S4_CARDS = qa('[data-st]');
  const S4_OPTS = qa('[data-opt]');
  const S6_SRC = qa('[data-src]');
  const S6_TRUST = qa('[data-tr]');
  const DELAY = [0, 0.11, 0.22, 0.33];

  const S1_TEXT = 'idk make a website';
  const S2_TASK = 'Walk 10 min';

  /* ====================================================================== */
  /*                            KINETIC TYPOGRAPHY                          */
  /* ====================================================================== */

  // Wrap each word of a plain-text element in a span, so words can rise one by one.
  function splitWords(el) {
    const text = el.textContent;
    el.textContent = '';
    const out = [];
    text.split(/(\s+)/).forEach((part) => {
      if (!part) return;
      if (/^\s+$/.test(part)) {
        el.appendChild(document.createTextNode(' '));
      } else {
        const sp = document.createElement('span');
        sp.className = 'w';
        sp.textContent = part;
        el.appendChild(sp);
        out.push(sp);
      }
    });
    return out;
  }

  // Wrap words in an element that holds inline markup (marks, bold), keeping the markup.
  function wrapMarkedWords(root) {
    const words = [];
    const walk = (node) => {
      Array.from(node.childNodes).forEach((child) => {
        if (child.nodeType === Node.TEXT_NODE) {
          const frag = document.createDocumentFragment();
          child.textContent.split(/(\s+)/).forEach((part) => {
            if (!part) return;
            if (/^\s+$/.test(part)) {
              frag.appendChild(document.createTextNode(' '));
            } else {
              const sp = document.createElement('span');
              sp.className = 'wd';
              sp.textContent = part;
              frag.appendChild(sp);
              words.push(sp);
            }
          });
          child.replaceWith(frag);
        } else if (child.nodeType === Node.ELEMENT_NODE) {
          walk(child);
        }
      });
    };
    walk(root);
    return words;
  }

  const S1_WORDS = splitWords(els['s1-title']);
  const S2_T1W = splitWords(els['s2-t1']);
  const S2_T2W = splitWords(els['s2-t2']);
  const S3_T1W = splitWords(els['s3-t1']);
  const S3_T2W = splitWords(els['s3-t2']);
  const S4_T1W = splitWords(els['s4-t1']);
  const S4_T2W = splitWords(els['s4-t2']);
  const S5_T1W = splitWords(els['s5-t1']);
  const S5_T2W = splitWords(els['s5-t2']);
  const S6_T1W = splitWords(els['s6-t1']);
  const S6_T2W = splitWords(els['s6-t2']);
  const S7_TAG1W = splitWords(els['s7-tag1']);
  const S7_TAG2W = splitWords(els['s7-tag2']);
  const S7_LETTERS = qa('.lt', els['s7-word']);
  const ASK_WORDS = wrapMarkedWords(els['s3-asktext']);
  S3_SPARKS.forEach((el) => { el.textContent = '✦'; });

  function setWords(words, L, start, step, dur = 0.48) {
    words.forEach((w, i) => {
      const p = lin(L, start + i * step, start + i * step + dur);
      const e = eo5(p);
      w.style.opacity = n2(clamp(p * 2.4));
      w.style.transform = `translate3d(0, ${n2((1 - e) * 118)}%, 0) rotate(${n2((1 - e) * 3.4)}deg)`;
    });
  }
  function setFadeUp(el, p, dist = 24) {
    const e = eo5(p);
    el.style.opacity = n2(clamp(p * 1.5));
    el.style.transform = `translate3d(0, ${n2((1 - e) * dist)}px, 0)`;
  }

  /* ====================================================================== */
  /*                           AMBIENT SPARK FIELDS                         */
  /* ====================================================================== */

  const FX = [];
  const FX_KINDS = ['star', 'dot', 'dot', 'star', 'ring'];
  function buildFx(id, cfg) {
    const root = els[id];
    if (!root) return;
    const rnd = makeRng(cfg.seed);
    const items = [];
    for (let i = 0; i < cfg.count; i++) {
      const kind = FX_KINDS[Math.floor(rnd() * FX_KINDS.length)];
      const el = document.createElement('i');
      el.className = 'fpart fp-' + kind;
      const size = mix(cfg.size[0], cfg.size[1], rnd());
      if (kind === 'star') { el.textContent = '✦'; el.style.fontSize = `${n2(size)}px`; }
      else { el.style.width = `${n2(size)}px`; el.style.height = `${n2(size)}px`; }
      root.appendChild(el);
      items.push({
        el, kind, size,
        x: mix(cfg.area[0], cfg.area[2], rnd()),
        y: mix(cfg.area[1], cfg.area[3], rnd()),
        rot: rnd() * 70 - 35,
        vr: (rnd() - 0.5) * cfg.spin,
        sway: mix(8, cfg.sway, rnd()),
        sw: mix(0.3, 1.0, rnd()),
        ph: rnd() * TAU,
        tw: mix(0.8, 2.6, rnd()),
        drift: (rnd() - 0.5) * cfg.drift,
        rise: mix(0.4, 1.1, rnd()) * cfg.rise,
        base: mix(cfg.alpha[0], cfg.alpha[1], rnd()),
        delay: rnd() * cfg.stagger
      });
    }
    FX.push({ items, cfg });
  }
  buildFx('s1-fx', { seed: 0x51a1, count: 16, kinds: FX_KINDS, area: [46, 250, 1034, 1790], size: [17, 40], alpha: [0.28, 0.62], sway: 26, spin: 14, drift: 8, rise: 7, stagger: 0.9, fade: 0.6, t0: -0.1, t1: 4.7, wrapY: false });
  buildFx('s2-fx', { seed: 0x52a2, count: 18, kinds: FX_KINDS, area: [36, 180, 1044, 1870], size: [14, 34], alpha: [0.3, 0.68], sway: 20, spin: 12, drift: 5, rise: 6, stagger: 0.8, fade: 0.6, t0: 4.05, t1: 10.55, wrapY: false });
  buildFx('s3-fx', { seed: 0x53a3, count: 15, kinds: FX_KINDS, area: [44, 240, 1036, 1800], size: [15, 36], alpha: [0.26, 0.58], sway: 22, spin: 14, drift: 7, rise: 7, stagger: 0.8, fade: 0.6, t0: 10.05, t1: 14.55, wrapY: false });
  buildFx('s4-fx', { seed: 0x54a4, count: 16, kinds: FX_KINDS, area: [40, 150, 1040, 1850], size: [16, 40], alpha: [0.2, 0.5], sway: 24, spin: 16, drift: 6, rise: 7, stagger: 0.8, fade: 0.6, t0: 14.05, t1: 18.55, wrapY: false });
  buildFx('s5-fx', { seed: 0x55a5, count: 15, kinds: FX_KINDS, area: [44, 180, 1036, 1830], size: [15, 34], alpha: [0.2, 0.46], sway: 22, spin: 14, drift: 6, rise: 8, stagger: 0.8, fade: 0.6, t0: 18.05, t1: 22.55, wrapY: false });
  buildFx('s6-fx', { seed: 0x56a6, count: 16, kinds: FX_KINDS, area: [40, 180, 1040, 1860], size: [14, 36], alpha: [0.26, 0.6], sway: 22, spin: 14, drift: 6, rise: 6, stagger: 0.8, fade: 0.6, t0: 22.05, t1: 26.75, wrapY: false });
  buildFx('s7-fx', { seed: 0x57a7, count: 28, kinds: FX_KINDS, area: [36, 90, 1044, 1880], size: [12, 32], alpha: [0.3, 0.78], sway: 18, spin: 12, drift: 3, rise: 4, stagger: 1.0, fade: 0.9, t0: 26.0, t1: 30.0, wrapY: false });

  function updateFx(t) {
    for (const { items, cfg } of FX) {
      if (t < cfg.t0 - 0.1 || t > cfg.t1 + 0.1) continue;
      for (const p of items) {
        const app = clamp((t - cfg.t0 - p.delay) / cfg.fade);
        if (app <= 0) { p.el.style.opacity = '0'; continue; }
        const x = p.x + Math.sin(t * p.sw + p.ph) * p.sway + p.drift * (t - cfg.t0) * 10;
        const y = p.y + Math.cos(t * p.sw * 0.83 + p.ph * 1.37) * p.sway * 0.78 - p.rise * (t - cfg.t0) * 11;
        const tw = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * p.tw + p.ph * 2.1));
        const op = app * p.base * tw;
        p.el.style.opacity = op < 0.006 ? '0' : n2(clamp(op));
        p.el.style.transform = `translate3d(${n2(x - p.size / 2)}px, ${n2(y - p.size / 2)}px, 0) rotate(${n2(p.rot + t * p.vr)}deg)`;
      }
    }
  }

  /* ====================================================================== */
  /*                     S2 BUILD SPARKS + S3 SWEEP SPARKS                  */
  /* ====================================================================== */

  const S2_POPS = [];
  {
    const rnd = makeRng(0x2b0b);
    const pal = ['#FF5A2A', '#D8F36B', '#23211C', '#FFD24A'];
    for (let i = 0; i < 12; i++) {
      const el = document.createElement('i');
      el.className = 'pop-spark';
      const size = Math.round(9 + rnd() * 12);
      el.style.background = pal[i % 4];
      el.style.width = `${size}px`;
      el.style.height = `${size}px`;
      el.style.marginLeft = `${-size / 2}px`;
      el.style.marginTop = `${-size / 2}px`;
      els['s2-pops'].appendChild(el);
      const a = (i / 12) * TAU + rnd() * 0.5;
      S2_POPS.push({ el, size, dx: Math.cos(a) * (90 + rnd() * 160), dy: Math.sin(a) * (80 + rnd() * 130) - 18, delay: rnd() * 0.06, rot: rnd() * 180 });
    }
  }

  const S3_SWEEPSPARKS = [];
  {
    const rnd = makeRng(0x3c0c);
    const pal = ['#FF5A2A', '#FFD24A', '#D8F36B', '#FFF6E8'];
    for (let i = 0; i < 8; i++) {
      const el = document.createElement('i');
      el.className = 'sweep-spark';
      const size = Math.round(9 + rnd() * 15);
      el.style.background = pal[i % 4];
      els['s3-sweepsparks'].appendChild(el);
      S3_SWEEPSPARKS.push({ el, x: 46 + rnd() * 520, y: 70 + i * 128 + rnd() * 60, size, swing: 6 + rnd() * 12, spin: 90 + rnd() * 140, ph: rnd() * 6 });
    }
  }

  /* ====================================================================== */
  /*                          S5 COPY SPARK BURST                           */
  /* ====================================================================== */

  const S5_SPARKS = [];
  {
    const rnd = makeRng(0x5d0d);
    const pal = ['#D8F36B', '#FFF6E8', '#23211C', '#FFD24A'];
    for (let i = 0; i < 22; i++) {
      const el = document.createElement('span');
      const mod = i % 5;
      el.className = 's5-spark' + (mod === 2 ? ' s5-spark--star' : mod === 4 ? ' s5-spark--ring' : '');
      const color = pal[i % 4];
      el.style.background = color;
      if (mod === 4) el.style.borderColor = color;
      els['s5-sparks'].appendChild(el);
      const a = (-166 + (i / 21) * 196 + ((i * 47) % 23) - 11) * Math.PI / 180;
      S5_SPARKS.push({
        el,
        dx: Math.cos(a) * (105 + rnd() * 190),
        dy: Math.sin(a) * (105 + rnd() * 160) - 20,
        size: Math.round(8 + rnd() * 16),
        delay: (i % 5) * 0.028 + rnd() * 0.05,
        dur: 0.62 + rnd() * 0.36,
        rot: rnd() * 220,
        vr: (rnd() - 0.5) * 380
      });
    }
  }

  /* ====================================================================== */
  /*                          S6 HUB PULSES + TRAILS                        */
  /* ====================================================================== */

  const S6_TRAILS = [];
  for (let i = 0; i < 4; i++) {
    const el = document.createElement('i');
    el.className = 'orb-trail';
    els['s6-hub'].insertBefore(el, els['s6-orb-travel']);
    S6_TRAILS.push(el);
  }

  /* ====================================================================== */
  /*                            S7 CONFETTI + DUST                          */
  /* ====================================================================== */

  const CONFETTI = [];
  const CTA_CONFETTI = [];
  const DUST = [];
  const C_COLORS = ['#D8F36B', '#FF5A2A', '#F6F0E4', '#FFD24A', '#C7F36B', '#FFF6E8'];
  const C_SHAPES = ['star', 'ribbon', 'dot', 'ribbon', 'star', 'dot', 'ring'];
  {
    const rnd = makeRng(0x57c1);
    for (let i = 0; i < 92; i++) {
      const ang = rnd() * TAU;
      const sp = 210 + rnd() * 620;
      CONFETTI.push({
        x: 540 + (rnd() - 0.5) * 30, y: 448 + (rnd() - 0.5) * 30,
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 170,
        size: 8 + rnd() * 15,
        color: C_COLORS[Math.floor(rnd() * C_COLORS.length)],
        delay: rnd() * 0.16,
        dur: 1.2 + rnd() * 0.8,
        shape: C_SHAPES[Math.floor(rnd() * C_SHAPES.length)],
        rot: rnd() * Math.PI * 2,
        vr: (rnd() - 0.5) * 9,
        sway: (rnd() - 0.5) * 90,
        ph: rnd() * TAU
      });
    }
    for (let i = 0; i < 26; i++) {
      const ang = -Math.PI * (0.1 + rnd() * 0.8);
      const sp = 150 + rnd() * 330;
      CTA_CONFETTI.push({
        x: 540 + (rnd() - 0.5) * 120, y: 1250 + (rnd() - 0.5) * 20,
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
        size: 7 + rnd() * 11,
        color: C_COLORS[Math.floor(rnd() * C_COLORS.length)],
        delay: rnd() * 0.12, dur: 0.85 + rnd() * 0.5,
        shape: C_SHAPES[Math.floor(rnd() * C_SHAPES.length)],
        rot: rnd() * 6, vr: (rnd() - 0.5) * 10, sway: (rnd() - 0.5) * 46, ph: rnd() * TAU
      });
    }
    for (let i = 0; i < 34; i++) {
      DUST.push({
        x: 30 + rnd() * 1020, y: 60 + rnd() * 1860,
        vy: 20 + rnd() * 46, amp: 10 + rnd() * 26, sw: 0.4 + rnd() * 0.8, ph: rnd() * TAU,
        size: 2.5 + rnd() * 4.5, tw: 0.7 + rnd() * 2.2,
        color: rnd() > 0.35 ? '#D8F36B' : '#FFF6E8', a: 0.25 + rnd() * 0.4,
        delay: rnd() * 0.8
      });
    }
  }
  const cctx = els['s7-confetti'].getContext('2d');

  function drawStar(ctx, r) {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU - Math.PI / 2;
      const rr = i % 2 === 0 ? r : r * 0.34;
      ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
  }
  function drawPiece(p, x, y, rot, scale, alpha, flutter) {
    cctx.save();
    cctx.globalAlpha = clamp(alpha);
    cctx.translate(x, y);
    cctx.rotate(rot);
    cctx.fillStyle = p.color;
    if (p.shape === 'star') {
      drawStar(cctx, p.size * scale);
      cctx.fill();
    } else if (p.shape === 'dot') {
      cctx.beginPath();
      cctx.arc(0, 0, p.size * 0.52 * scale, 0, TAU);
      cctx.fill();
    } else if (p.shape === 'ring') {
      cctx.strokeStyle = p.color;
      cctx.lineWidth = Math.max(2.2, p.size * 0.2);
      cctx.beginPath();
      cctx.arc(0, 0, p.size * 0.6 * scale, 0, TAU);
      cctx.stroke();
    } else {
      const w = p.size * 2.1 * scale, h = p.size * 0.58 * scale;
      cctx.scale(1, flutter);
      cctx.beginPath();
      cctx.roundRect(-w / 2, -h / 2, w, h, h / 2);
      cctx.fill();
    }
    cctx.restore();
  }
  function drawConfetti(local, fade) {
    cctx.clearRect(0, 0, 1080, 1920);
    const drawSet = (set, start) => {
      set.forEach((p) => {
        const lt = local - start - p.delay;
        if (lt <= 0 || lt >= p.dur) return;
        const k = lt / p.dur;
        const drag = (1 - Math.exp(-3.1 * lt)) / 3.1;
        const x = p.x + p.vx * drag + Math.sin(k * TAU + p.ph) * p.sway * k;
        const y = p.y + p.vy * drag + 500 * lt * lt;
        const alpha = Math.pow(1 - k, 1.35) * fade;
        const flutter = 0.42 + 0.58 * Math.abs(Math.cos(p.ph + lt * 7.5));
        drawPiece(p, x, y, p.rot + p.vr * lt, 1, alpha, flutter);
      });
    };
    drawSet(CONFETTI, 0.16);
    drawSet(CTA_CONFETTI, 1.62);
    // slow golden dust drifting through the end card
    const dustT = local - 0.9;
    if (dustT > 0) {
      for (const d of DUST) {
        const lt = dustT - d.delay;
        if (lt <= 0) continue;
        const y = (d.y + d.vy * lt) % 1920;
        const x = d.x + Math.sin(lt * d.sw + d.ph) * d.amp;
        const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(lt * d.tw + d.ph));
        cctx.save();
        cctx.globalAlpha = clamp(d.a * tw * clamp(lt / 0.7) * fade);
        cctx.fillStyle = d.color;
        cctx.beginPath();
        cctx.arc(x, y, d.size, 0, TAU);
        cctx.fill();
        cctx.restore();
      }
    }
  }

  /* ====================================================================== */
  /*                                  SETUP                                 */
  /* ====================================================================== */

  const T = {
    quizCard: { x: 345, y: 1070 },
    mars: { x: 400, y: 1180 },
    copy: { x: 840, y: 1500 }
  };
  const W_LEN = { top: 170, right: 36 };

  function centerOf(el) {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  function measureTargets() {
    qa('.scene').forEach((s) => { s.style.display = 'block'; });
    try {
      const qc = q('[data-st="2"]');
      const r = qc.getBoundingClientRect();
      T.quizCard = { x: r.left + r.width * 0.54, y: r.top + r.height * 0.56 };
      T.mars = centerOf(q('[data-opt="1"]'));
      T.mars.x = T.mars.x - 70;
      T.copy = centerOf(els['s5-copy']);
      // underline position under the new "Daily Wins" heading
      const hn = els['s3-newh'];
      els['s3-hline'].style.left = `${hn.offsetLeft}px`;
      els['s3-hline'].style.top = `${hn.offsetTop + hn.offsetHeight - 4}px`;
      els['s3-hline'].style.width = `${Math.round(hn.offsetWidth * 0.84)}px`;
      W_LEN.top = els['s6-wire-glow-top'].getTotalLength();
      W_LEN.right = els['s6-wire-glow-right'].getTotalLength();
    } finally {
      qa('.scene').forEach((s) => { s.style.display = 'none'; });
    }
  }

  // Card sheen for the S1 prompt card (background position is animated per frame).
  els['s1-card'].style.backgroundImage = 'linear-gradient(105deg, #23211C 0%, #23211C 33%, #3B362C 46%, #23211C 59%, #23211C 100%)';
  els['s1-card'].style.backgroundSize = '300% 100%';

  /* ---------- state flags ---------- */
  let lastCopyState = null;
  function setCopyState(copied) {
    if (lastCopyState === copied) return;
    lastCopyState = copied;
    els['s5-copytext'].innerHTML = copied
      ? '<svg class="ic"><use href="#i-check"/></svg>Copied!'
      : '<svg class="ic"><use href="#i-copy"/></svg>Copy link';
    els['s5-copy'].classList.toggle('copied', copied);
  }
  let lastS2Btn = null;
  function setS2Button(label) {
    if (lastS2Btn === label) return;
    lastS2Btn = label;
    els['s2-dwbtn'].textContent = label;
  }
  let lastS2Stat = null;
  function setS2Stat(label) {
    if (lastS2Stat === label) return;
    lastS2Stat = label;
    els['s2-dwstat'].textContent = label;
  }
  let lastS4Status = null;
  function setS4Status(label) {
    if (lastS4Status === label) return;
    lastS4Status = label;
    els['s4-qstatus'].textContent = label;
    els['s4-qstatus'].style.color = label === 'Correct!' ? '#1B8A52' : '#4C5D83';
  }

  function bez(sx, sy, ex, ey, bend, p) {
    const mx = (sx + ex) / 2, my = (sy + ey) / 2;
    const nx = -(ey - sy), ny = (ex - sx);
    const len = Math.hypot(nx, ny) || 1;
    const cx = mx + (nx / len) * bend, cy = my + (ny / len) * bend;
    const u = 1 - p;
    return { x: u * u * sx + 2 * u * p * cx + p * p * ex, y: u * u * sy + 2 * u * p * cy + p * p * ey };
  }

  /* ====================================================================== */
  /*                              SCENE UPDATES                             */
  /* ====================================================================== */

  function updateS1(t) {
    const drift = Math.sin(t * 0.5);
    els['s1-blob-a'].style.transform = `translate(${n2(drift * 34 - t * 9)}px, ${n2(Math.cos(t * 0.4) * 30)}px) scale(${n2(1 + 0.045 * Math.sin(t * 0.7))})`;
    els['s1-blob-b'].style.transform = `translate(${n2(Math.cos(t * 0.45) * 28 + t * 7)}px, ${n2(drift * 24)}px)`;

    // eyebrow
    const pEye = lin(t, -0.22, 0.14);
    els['s1-eyebrow'].style.opacity = n2(clamp(pEye * 1.6));
    els['s1-eyebrow'].style.transform = `translateY(${n2((1 - eo5(pEye)) * 24)}px) scale(${n2(0.9 + 0.1 * eob(pEye, 1.6))})`;

    // title: word-by-word rise
    setWords(S1_WORDS, t, -0.16, 0.075, 0.56);

    // prompt card
    const pCard = lin(t, -0.15, 0.38);
    const cardIntro = eo5(pCard);
    const press = eio(lin(t, 3.58, 4.25));
    const cardScale = 0.94 + 0.06 * cardIntro + 0.025 * press;
    els['s1-card'].style.opacity = n2(clamp(pCard * 2));
    els['s1-card'].style.transform = `translateY(${n2((1 - cardIntro) * 96)}px) scale(${n2(cardScale)}) rotate(${n2((1 - cardIntro) * -1.6)}deg)`;
    const sheen1 = eio(lin(t, 0.92, 1.86));
    const sheen2 = eio(lin(t, 2.66, 3.42));
    els['s1-card'].style.backgroundPosition = `${n2(100 - 100 * sheen1 - 100 * sheen2 * 0.85)}% 0`;

    // typing: one character every 0.062 s, first at 0.522 s, last at 1.576 s
    const T0 = 0.46, STEP = 0.062;
    const n = Math.floor(clamp((t - T0) / STEP, 0, S1_TEXT.length));
    const prefix = n > 0 ? S1_TEXT.slice(0, n - 1) : '';
    const last = n > 0 ? S1_TEXT.slice(n - 1, n) : '';
    if (els['s1-typed'].textContent !== prefix) els['s1-typed'].textContent = prefix;
    const lastEl = els['s1-last'];
    if (lastEl.textContent !== last) lastEl.textContent = last;
    if (last) {
      const age = t - (T0 + (n - 1) * STEP);
      const ap = clamp(age / 0.17);
      const ae = eo5(ap);
      lastEl.style.opacity = n2(clamp(age / 0.045));
      lastEl.style.transform = `translateY(${n2((1 - ae) * -44)}%) scale(${n2(0.7 + 0.3 * eob(ap, 2.6))})`;
    } else {
      lastEl.style.opacity = '0';
    }
    const typingDone = n >= S1_TEXT.length;
    let caretOp = 0;
    if (t > 0.36 && t < 3.6) caretOp = typingDone ? (Math.sin(t * 11) > 0 ? 1 : 0.08) : 1;
    els['s1-caret'].style.opacity = n2(caretOp * clamp(lin(t, 0.32, 0.48)));

    // send button: gentle breathing, two invite ripples, then the big press
    const invite = 0.1 * bump(t, 2.26, 0.1) + 0.12 * bump(t, 2.86, 0.11);
    const tapDown = -0.16 * bump(t, 3.58, 0.05);
    const breathe = 0.03 * Math.sin(t * 3.4) * lin(t, 2.0, 2.4) * (1 - lin(t, 3.5, 3.62));
    const sendScale = 1 + invite + tapDown + breathe + 0.09 * press;
    els['s1-send'].style.transform = `scale(${n2(sendScale)})`;
    els['s1-send'].style.background = t > 3.52 ? '#FF7A45' : '#D8F36B';
    els['s1-send'].style.boxShadow = `0 ${n2(14 + 6 * press)}px ${n2(26 + 26 * press)}px rgba(${t > 3.52 ? '255, 120, 60' : '0, 0, 0'}, ${n2(t > 3.52 ? 0.4 + 0.4 * press : 0.28)})`;

    const pRing = lin(t, 3.58, 4.05);
    els['s1-ring'].style.opacity = n2(pRing > 0 && pRing < 1 ? (1 - pRing) * 0.9 : 0);
    els['s1-ring'].style.transform = `scale(${n2(1 + 1.35 * eo3(pRing))})`;
    let softP = -1;
    for (const at of [2.26, 2.86]) { const sp = lin(t, at, at + 0.46); if (sp > 0 && sp < 1) softP = sp; }
    els['s1-ring2'].style.opacity = n2(softP >= 0 ? (1 - softP) * 0.6 : 0);
    els['s1-ring2'].style.transform = `scale(${n2(0.95 + 1.0 * eo3(Math.max(0, softP)))})`;

    // chips
    Array.from(els['s1-chips'].children).forEach((chip, i) => {
      const p = lin(t, 1.02 + i * 0.12, 1.46 + i * 0.12);
      const e = eob(p, 1.8);
      chip.style.opacity = n2(clamp(p * 1.6));
      chip.style.transform = `translateY(${n2((1 - e) * 28)}px) scale(${n2(0.72 + 0.28 * e)})`;
    });

    // emblem: floating disc, rotating energy arc, breathing rings
    const pEmb = lin(t, -0.08, 0.64);
    const embIn = eob(pEmb, 1.35);
    const floatY = Math.sin(t * 1.15) * 10 * lin(t, 0.6, 1.0);
    const embPulse = 1 + 0.022 * Math.sin(t * 2.6) * lin(t, 0.7, 1.2);
    els['s1-emblem'].style.opacity = n2(clamp(pEmb * 2.4));
    els['s1-emblem'].style.transform = `translateY(${n2(floatY)}px) scale(${n2((0.55 + 0.45 * embIn) * embPulse * (1 + 0.03 * press))})`;
    q('svg', els['s1-emblem']).style.transform = `rotate(${n2(-7 + Math.sin(t * 0.9) * 6 + press * 14)}deg) scale(${n2(1 + 0.045 * Math.sin(t * 1.9))})`;
    els['s1-arc'].style.opacity = n2(eo3(lin(t, 0.22, 0.9)) * (0.72 + 0.28 * (0.5 + 0.5 * Math.sin(t * 2.2))));
    els['s1-arc'].style.transform = `rotate(${n2(t * 62)}deg)`;
    els['s1-ring-a'].style.opacity = n2(eo3(lin(t, 0.15, 0.7)) * 0.9);
    els['s1-ring-b'].style.opacity = n2(eo3(lin(t, 0.25, 0.8)) * 0.85);
    els['s1-ring-a'].style.transform = `rotate(${n2(t * 9)}deg)`;
    els['s1-ring-b'].style.transform = `rotate(${n2(-t * 5.4)}deg)`;

    // orbit chips
    const baseAngles = [-137, -38, 49, 139];
    S1_CHIPS.forEach((chip, i) => {
      const p = lin(t, 0.5 + i * 0.11, 0.96 + i * 0.11);
      const a = (baseAngles[i] + t * 2.6) * Math.PI / 180;
      const rx = 348, ry = 262;
      const x = Math.cos(a) * rx;
      const y = Math.sin(a) * ry + Math.sin(t * 1.5 + i * 1.7) * 6;
      const rot = Math.sin(t * 1.1 + i * 1.3) * 4;
      const bob = 1 + 0.03 * Math.sin(t * 2.1 + i * 1.9) * lin(t, 1.0, 1.4);
      const sc = (0.45 + 0.55 * eob(p, 1.8)) * bob * (1 + 0.04 * press);
      chip.style.opacity = n2(clamp(p * 2));
      chip.style.transform = `translate(calc(-50% + ${n2(x)}px), calc(-50% + ${n2(y)}px)) rotate(${n2(rot)}deg) scale(${n2(sc)})`;
    });

    // footer
    const pFoot = lin(t, 1.28, 1.72);
    els['s1-foot'].style.opacity = n2(eo3(pFoot));
    els['s1-foot'].style.transform = `translateY(${n2((1 - eo5(pFoot)) * 20)}px)`;

    // exit push
    const ex = eio(lin(t, 3.82, 4.5));
    els['s1-inner'].style.transform = `scale(${n2(1 + ex * 0.065)})`;
  }

  function updateS2(t) {
    const L = t - 4;
    const g1 = Math.sin(t * 0.4);
    els['s2-glow-a'].style.transform = `translate(${n2(g1 * 30)}px, ${n2(Math.cos(t * 0.35) * 34)}px) scale(${n2(1 + 0.05 * Math.sin(t * 0.8))})`;
    els['s2-glow-b'].style.transform = `translate(${n2(Math.cos(t * 0.36) * 28)}px, ${n2(g1 * 24 - t * 4)}px) scale(${n2(1 + 0.05 * Math.cos(t * 0.7))})`;

    // eyebrow + kinetic title
    const pEye = lin(L, 0.12, 0.5);
    els['s2-eyebrow'].style.opacity = n2(eo3(pEye));
    els['s2-eyebrow'].style.transform = `translateY(${n2((1 - eo5(pEye)) * 18)}px) scale(${n2(0.9 + 0.1 * eob(pEye, 1.6))})`;
    setWords(S2_T1W, L, 0.2, 0.09, 0.52);
    setWords(S2_T2W, L, 0.4, 0.09, 0.52);

    // orb badge
    const pOrb = lin(L, 0.52, 0.98);
    els['s2-orb'].style.opacity = n2(clamp(pOrb * 2.5));
    els['s2-orb'].style.transform = `scale(${n2(0.45 + 0.55 * eob(pOrb, 1.9))}) rotate(${n2(Math.sin(t * 1.1) * 2.2)}deg)`;
    q('.orb-ring', els['s2-orb']).style.transform = `rotate(${n2(L * 30)}deg)`;
    q('.orb-core', els['s2-orb']).style.transform = `translateY(${n2(Math.sin(t * 1.8) * 4)}px) scale(${n2(1 + 0.04 * Math.sin(t * 4.2))})`;

    // phone
    const pIn = eo5(lin(L, 0.02, 0.78));
    const push = eio(lin(L, 4.15, 6.0));
    const phoneScale = (0.93 + 0.07 * pIn) * (1 + 0.024 * push);
    const phoneY = (1 - pIn) * 360 - 4 * push + Math.sin((L - 0.7) * 1.2) * 2.5 * lin(L, 0.7, 1.2);
    els['s2-phone'].style.opacity = n2(clamp(lin(L, 0.02, 0.24) * 1.6));
    els['s2-phone'].style.transform = `translateY(${n2(phoneY)}px) rotate(${n2((1 - pIn) * 2.6)}deg) scale(${n2(phoneScale)})`;

    // build layer
    const buildOp = lin(L, 0.3, 0.54) * (1 - eo3(lin(L, 1.6, 1.86)));
    els['s2-build'].style.display = L < 1.92 ? 'flex' : 'none';
    els['s2-build'].style.opacity = n2(buildOp);
    const progress = eio(lin(L, 0.6, 1.62));
    els['s2-progress'].style.width = `${n2(progress * 100)}%`;
    const pct = `${Math.round(progress * 100)}%`;
    if (els['s2-pct'].textContent !== pct) els['s2-pct'].textContent = pct;
    els['s2-dots'].textContent = '.'.repeat(1 + Math.floor(L * 2.4) % 3);
    const orbEl = q('.build-orb', els['s2-build']);
    orbEl.style.transform = `rotate(${n2(L * 95)}deg) scale(${n2(1 + 0.06 * Math.sin(L * 8))})`;
    orbEl.style.boxShadow = `0 14px 30px rgba(35, 33, 28, 0.2), 0 0 0 ${n2(7 + 5 * Math.sin(L * 7))}px rgba(216, 243, 107, 0.22)`;
    const shim = frac(L * 0.8);
    qa('.sk:not(.sk-card)', els['s2-build']).forEach((el, i) => {
      el.style.backgroundPosition = `${n2(100 - frac(shim + i * 0.17) * 200)}% 0`;
    });
    const pScan = lin(L, 0.5, 1.66);
    els['s2-scan'].style.opacity = n2(pScan > 0 && pScan < 1 ? 0.85 * Math.sin(Math.PI * pScan) : 0);
    els['s2-scan'].style.transform = `translateY(${n2(eio(pScan) * 690)}px)`;
    S2_POPS.forEach((p) => {
      const lt = L - 1.62 - p.delay;
      if (lt <= 0 || lt >= 0.62) { p.el.style.opacity = '0'; return; }
      const k = lt / 0.62;
      const e = eo3(k);
      p.el.style.opacity = n2((1 - k) * (1 - k) * 0.95);
      p.el.style.transform = `translate(${n2(p.dx * e)}px, ${n2(p.dy * e + 95 * k * k)}px) rotate(${n2(p.rot + 170 * k)}deg) scale(${n2(0.5 + 0.7 * e)})`;
    });

    // site reveal: unfold upward from behind the build layer, sharpening as it lands
    const pRev = eio(lin(L, 1.64, 2.14));
    const revT = 1 - pRev;
    els['s2-site'].style.clipPath = pRev >= 1 ? 'none' : `inset(0 0 ${n2(revT * 100)}% 0)`;
    els['s2-site'].style.transform = pRev >= 1 ? 'none' : `translateY(${n2(revT * 30)}px) scale(${n2(1 + 0.022 * revT)})`;
    els['s2-site'].style.filter = pRev >= 1 ? 'none' : `blur(${n2(revT * 5)}px)`;

    // site content stagger
    setFadeUp(els['s2-dwtop'], lin(L, 1.8, 2.16), 16);
    setFadeUp(els['s2-dwkicker'], lin(L, 1.9, 2.26), 16);
    const pH = lin(L, 1.98, 2.42);
    els['s2-dwh'].style.opacity = n2(clamp(pH * 1.8));
    els['s2-dwh'].style.transform = `translateY(${n2((1 - eo5(pH)) * 30)}px) scale(${n2(0.94 + 0.06 * eob(pH, 1.7))})`;
    setFadeUp(els['s2-dwp'], lin(L, 2.12, 2.54), 20);
    setFadeUp(els['s2-dwcard'], lin(L, 2.28, 2.8), 46);

    // live pill
    const pLive = lin(L, 2.0, 2.38);
    els['s2-livepill'].style.opacity = n2(clamp(pLive * 2.6));
    els['s2-livepill'].style.transform = `scale(${n2((0.4 + 0.6 * eob(pLive, 2.4)) * (1 + 0.07 * bump(L, 2.06, 0.12)))})`;
    els['s2-livepill'].style.boxShadow = `0 0 0 ${n2(3 + 2.4 * (0.5 + 0.5 * Math.sin(t * 5.2)))}px rgba(27, 138, 82, 0.15)`;
    q('i', els['s2-livepill']).style.transform = `scale(${n2(1 + 0.35 * Math.max(0, Math.sin(t * 6.2)))})`;

    // task typing
    const focus = pulse(L, 3.02, 4.7, 0.16);
    els['s2-dwinput'].style.borderColor = focus > 0.02 ? '#1E6B57' : 'rgba(22, 35, 31, 0.22)';
    els['s2-dwinput'].style.boxShadow = focus > 0.01 ? `0 0 0 ${n2(5 * focus)}px rgba(30, 107, 87, 0.17)` : 'none';
    const nTask = Math.floor(clamp((L - 3.2) / 0.56, 0, 1) * S2_TASK.length);
    const taskTyped = S2_TASK.slice(0, nTask);
    if (els['s2-dwtyped'].textContent !== taskTyped) els['s2-dwtyped'].textContent = taskTyped;
    const typingTask = L >= 3.2 && L < 3.82;
    let dwCaretOp = 0;
    if (L >= 3.04 && L < 4.12) dwCaretOp = typingTask ? 1 : (Math.sin(L * 12) > 0 ? 1 : 0.1);
    els['s2-dwtyped'].style.marginRight = taskTyped.length > 0 ? '2px' : '0px';
    els['s2-dwcaret'].style.opacity = n2(dwCaretOp);

    // add button
    const bPress = -0.1 * bump(L, 4.06, 0.06) + 0.06 * bump(L, 4.22, 0.13);
    els['s2-dwbtn'].style.transform = `scale(${n2(1 + bPress)})`;
    els['s2-dwbtn'].style.boxShadow = L > 3.9 ? `0 0 0 ${n2(7 * pulse(L, 3.92, 4.34, 0.06))}px rgba(30, 107, 87, 0.22)` : 'none';
    setS2Button(L >= 4.12 && L < 4.8 ? 'Added ✓' : 'Add task');

    // task row + stat
    const showTask = L >= 4.0;
    els['s2-dwtask'].style.display = showTask ? 'flex' : 'none';
    if (showTask) {
      const pTask = eo5(lin(L, 4.12, 4.48));
      els['s2-dwtask'].style.opacity = n2(pTask);
      els['s2-dwtask'].style.transform = `translateY(${n2((1 - pTask) * -10)}px) scale(${n2(0.95 + 0.05 * pTask)})`;
      q('.dw-check', els['s2-dwtask']).style.transform = `scale(${n2(1 + 0.22 * bump(L, 4.3, 0.1))})`;
    }
    setS2Stat(L >= 4.2 ? '0 left · 1 total' : '0 left · 0 total');

    // agent pill glow
    const glow = pulse(L, 4.55, 5.9, 0.3);
    els['s2-agentpill'].style.boxShadow = `0 0 0 ${n2(4 * glow)}px rgba(216, 243, 107, ${n2(0.35 * glow)})`;
  }

  function updateS3(t) {
    const L = t - 10;
    els['s3-blob-a'].style.transform = `translate(${n2(Math.sin(t * 0.5) * 34)}px, ${n2(Math.cos(t * 0.42) * 28)}px) scale(${n2(1 + 0.04 * Math.sin(t * 0.6))})`;
    els['s3-blob-b'].style.transform = `translate(${n2(Math.cos(t * 0.44) * 30)}px, ${n2(Math.sin(t * 0.5) * 28)}px)`;

    setWords(S3_T1W, L, 0.24, 0.08, 0.46);
    setWords(S3_T2W, L, 0.42, 0.08, 0.46);

    // ask card
    const pAsk = lin(L, 0.3, 0.76);
    els['s3-ask'].style.opacity = n2(clamp(pAsk * 2));
    els['s3-ask'].style.transform = `translateY(${n2((1 - eo5(pAsk)) * 48)}px) scale(${n2(0.95 + 0.05 * eo5(pAsk))})`;
    ASK_WORDS.forEach((w, i) => {
      const p = lin(L, 0.5 + i * 0.05, 0.68 + i * 0.05);
      w.style.opacity = n2(eo3(p));
      w.style.transform = `translateY(${n2((1 - eo5(p)) * 10)}px)`;
    });
    const askPulse = bump(L, 1.2, 0.1) + 0.5 * bump(L, 0.86, 0.08);
    const askSend = q('.ask-send', els['s3-ask']);
    askSend.style.transform = `scale(${n2(1 + 0.1 * askPulse)})`;
    askSend.style.boxShadow = askPulse > 0.02 ? `0 0 0 ${n2(12 * askPulse)}px rgba(35, 33, 28, ${n2(0.16 * askPulse)})` : 'none';

    // phone
    const pPhone = lin(L, 0.28, 0.94);
    const push = eio(lin(L, 2.7, 4.0));
    const phScale = (0.94 + 0.06 * eo5(pPhone)) * (1 + 0.012 * push);
    const phY = (1 - eo5(pPhone)) * 100 + Math.sin((L - 0.9) * 1.15) * 2.2 * lin(L, 0.9, 1.4);
    els['s3-phone'].style.opacity = n2(clamp(pPhone * 2.2));
    els['s3-phone'].style.transform = `translateY(${n2(phY)}px) scale(${n2(phScale)})`;

    // theme transition (paint sweeps up the page)
    const pTheme = eio(lin(L, 1.55, 2.22));
    els['s3-after-clip'].style.clipPath = pTheme <= 0 ? 'inset(0 0 100% 0)' : (pTheme >= 1 ? 'inset(0 0 0% 0)' : `inset(0 0 ${n2((1 - pTheme) * 100)}% 0)`);
    els['s3-before'].style.transform = `translateY(${n2(-12 * pTheme)}px)`;
    const sweeping = pTheme > 0.001 && pTheme < 0.999;
    els['s3-sweep'].style.display = sweeping ? 'block' : 'none';
    const sweepY = pTheme * 1132;
    els['s3-sweep'].style.top = `${n2(sweepY - 9)}px`;
    S3_SWEEPSPARKS.forEach((sp, i) => {
      if (!sweeping) { sp.el.style.opacity = '0'; return; }
      const d = (sweepY - sp.y) / 74;
      const k = Math.exp(-d * d);
      sp.el.style.opacity = n2(k * 0.95);
      sp.el.style.width = `${sp.size}px`;
      sp.el.style.height = `${sp.size}px`;
      sp.el.style.marginLeft = `${-sp.size / 2}px`;
      sp.el.style.marginTop = `${-sp.size / 2}px`;
      sp.el.style.transform = `translate(${n2(sp.x + Math.sin(t * 2.6 + sp.ph) * sp.swing)}px, ${n2(sp.y - 26 + d * 16)}px) rotate(${n2(L * sp.spin + i * 40)}deg) scale(${n2(0.4 + 0.85 * k)})`;
    });

    // new heading + underline draw
    const pNew = lin(L, 1.82, 2.28);
    const newE = eo5(pNew);
    els['s3-newh'].style.opacity = n2(clamp(lin(L, 1.74, 2.0) * 1.6));
    els['s3-newh'].style.transform = `translateY(${n2((1 - newE) * 30)}px) scale(${n2(0.9 + 0.1 * eob(pNew, 1.8))})`;
    els['s3-newh'].style.textShadow = `0 ${n2(10 * (1 - newE))}px ${n2(24 * (1 - newE))}px rgba(228, 74, 27, ${n2(0.24 * (1 - newE))})`;
    const pLine = eio(lin(L, 1.94, 2.48));
    els['s3-hline'].style.opacity = n2(clamp(lin(L, 1.9, 2.06)));
    els['s3-hline'].style.transform = `scaleX(${n2(pLine)})`;
    els['s3-after'].style.transform = `translateY(${n2(Math.sin((L - 2.3) * 1.6) * 2.2 * lin(L, 2.3, 2.8))}px)`;

    // browser title swap
    els['s3-pvtitle-a'].style.opacity = n2(1 - eo3(lin(pTheme, 0.2, 0.58)));
    els['s3-pvtitle-b'].style.opacity = n2(eo3(lin(pTheme, 0.42, 0.82)));

    // sparks
    const spA = lin(L, 1.86, 2.08) * (1 - lin(L, 2.42, 2.72));
    const spB = lin(L, 2.02, 2.26) * (1 - lin(L, 2.58, 2.86));
    S3_SPARKS[0].style.opacity = n2(spA);
    S3_SPARKS[0].style.transform = `translateY(${n2(-24 * eo3(lin(L, 1.86, 2.5)))}px) rotate(${n2(20 * lin(L, 1.86, 2.6))}deg) scale(${n2(0.5 + 0.5 * eob(lin(L, 1.86, 2.2)))})`;
    S3_SPARKS[1].style.opacity = n2(spB);
    S3_SPARKS[1].style.transform = `translateY(${n2(-18 * eo3(lin(L, 2.02, 2.6)))}px) rotate(${n2(-18 * lin(L, 2.02, 2.7))}deg) scale(${n2(0.5 + 0.5 * eob(lin(L, 2.02, 2.34)))})`;

    // floating chips
    const pA = lin(L, 1.96, 2.38);
    els['s3-chipa'].style.opacity = n2(clamp(pA * 2.5));
    els['s3-chipa'].style.transform = `translateY(${n2((1 - eo5(pA)) * 38 - 5 + Math.sin(t * 1.8) * 2.4)}px) rotate(${n2(-5 + Math.sin(t * 1.4) * 1.4 + 3)}deg) scale(${n2(0.6 + 0.4 * eob(pA, 2.0))})`;
    const pB = lin(L, 2.18, 2.6);
    els['s3-chipb'].style.opacity = n2(clamp(pB * 2.5));
    els['s3-chipb'].style.transform = `translateY(${n2((1 - eo5(pB)) * 38 - 4 + Math.sin(t * 1.6 + 1) * 2.4)}px) rotate(${n2(4 + Math.cos(t * 1.25) * 1.4 - 2)}deg) scale(${n2(0.6 + 0.4 * eob(pB, 2.0))})`;

    // toast
    const pT = lin(L, 2.46, 2.88);
    els['s3-toast'].style.opacity = n2(clamp(pT * 2.4));
    els['s3-toast'].style.transform = `translate(-50%, ${n2((1 - eo5(pT)) * 46)}px) scale(${n2(0.78 + 0.22 * eob(pT, 1.9))})`;
    q('.toast-ic', els['s3-toast']).style.transform = `scale(${n2(1 + 0.18 * bump(L, 2.62, 0.12))}) rotate(${n2(-10 * bump(L, 2.62, 0.12))}deg)`;
  }

  function updateS4(t) {
    const L = t - 14;
    els['s4-ring'].style.transform = `rotate(${n2(t * 4.5)}deg) scale(${n2(1 + 0.02 * Math.sin(t * 0.9))})`;
    els['s4-blob'].style.transform = `translate(${n2(Math.sin(t * 0.5) * 30)}px, ${n2(Math.cos(t * 0.45) * 26)}px) scale(${n2(1 + 0.05 * Math.sin(t * 0.7))})`;

    setWords(S4_T1W, L, 0.18, 0.08, 0.5);
    setWords(S4_T2W, L, 0.36, 0.08, 0.5);

    const pBurst = lin(L, 0.52, 0.98);
    els['s4-burst'].style.opacity = n2(clamp(pBurst * 2.5));
    els['s4-burst'].style.transform = `rotate(${n2(8 + Math.sin(t * 1.5) * 3 + (1 - eo5(pBurst)) * 14)}deg) scale(${n2((0.3 + 0.7 * eob(pBurst, 2.1)) * (1 + 0.04 * Math.sin(t * 2.4)))})`;

    // phone
    const pIn = eo5(lin(L, 0.02, 0.8));
    const floatY = Math.sin((L - 0.8) * 1.1) * 2.6 * lin(L, 0.8, 1.2);
    els['s4-phone'].style.opacity = n2(clamp(lin(L, 0.02, 0.24) * 1.6));
    els['s4-phone'].style.transform = `translateY(${n2((1 - pIn) * 380 + floatY)}px) rotate(${n2((1 - pIn) * 4.2 - 1.1)}deg) scale(${n2(0.93 + 0.07 * pIn)})`;

    // starter cards in
    const hotWindows = [[0.42, 0.86], [0.95, 1.32], [1.45, 1.86], [2.5, 2.6]];
    S4_CARDS.forEach((card, i) => {
      const p = lin(L, 0.38 + DELAY[i], 0.76 + DELAY[i]);
      const h = pulse(L, hotWindows[i][0], hotWindows[i][1], 0.1);
      const tap = i === 2 ? bump(L, 2.1, 0.06) : 0;
      card.style.opacity = n2(clamp(p * 2.4));
      card.style.transform = `translateY(${n2((1 - eo5(p)) * 46)}px) scale(${n2((0.7 + 0.3 * eob(p, 1.7)) * (1 + 0.05 * h - 0.08 * tap))})`;
      card.style.borderColor = `rgba(35, 33, 28, ${n2(0.13 + 0.72 * h)})`;
      card.style.boxShadow = `0 ${n2(12 + 16 * h)}px ${n2(26 + 20 * h)}px rgba(35, 33, 28, ${n2(0.09 + 0.13 * h)})`;
      q('.st-ic', card).style.transform = `scale(${n2(1 + 0.09 * h - 0.08 * tap)}) rotate(${n2((i % 2 ? 1 : -1) * 3 * h)}deg)`;
    });
    const ripP = lin(L, 2.08, 2.54);
    if (ripP > 0 && ripP < 1) {
      els['s4-ripple'].style.opacity = n2((1 - ripP) * 0.9);
      els['s4-ripple'].style.transform = `scale(${n2(1 + 0.13 * eo3(ripP))})`;
    } else {
      els['s4-ripple'].style.opacity = '0';
    }

    const pSur = lin(L, 0.9, 1.28);
    els['s4-surprise'].style.opacity = n2(clamp(pSur * 1.6));
    els['s4-surprise'].style.transform = `translateY(${n2((1 - eo5(pSur)) * 28)}px) scale(${n2(0.9 + 0.1 * eo5(pSur))})`;
    setFadeUp(els['s4-trustline'], lin(L, 1.08, 1.44), 18);

    // starters view exit
    const pOut = eio(lin(L, 2.22, 2.48));
    els['s4-starters'].style.opacity = n2(1 - pOut);
    els['s4-starters'].style.transform = `translateY(${n2(-18 * pOut)}px) scale(${n2(1 - 0.035 * pOut)})`;

    // preview in
    const pPrev = lin(L, 2.3, 2.84);
    els['s4-preview'].style.opacity = n2(clamp(pPrev * 1.8));
    els['s4-preview'].style.transform = `translateX(${n2((1 - eo5(pPrev)) * 76)}px) translateY(${n2((1 - eo5(pPrev)) * 16)}px) scale(${n2(0.965 + 0.035 * eo5(pPrev))})`;

    // quiz answer
    const answered = L >= 3.05;
    S4_OPTS.forEach((opt) => {
      const idx = parseInt(opt.dataset.opt, 10);
      opt.classList.toggle('correct', idx === 1 && answered);
      opt.classList.toggle('dim', idx !== 1 && answered);
      if (idx === 1) {
        const tap = bump(L, 3.08, 0.07);
        const cel = bump(L, 3.32, 0.16);
        const rp = lin(L, 3.05, 3.52);
        opt.style.transform = `scale(${n2(1 - 0.035 * tap + 0.035 * answered + 0.025 * cel)})`;
        opt.style.boxShadow = answered && rp < 1 ? `0 0 0 ${n2(20 * eo3(rp))}px rgba(27, 138, 82, ${n2(0.3 * (1 - rp))})` : 'none';
      } else {
        opt.style.transform = 'scale(1)';
        opt.style.boxShadow = 'none';
      }
    });
    const pProg = eio(lin(L, 3.08, 3.48));
    els['s4-qprog'].style.width = `${n2(8 + 12 * pProg)}%`;
    els['s4-qprog'].style.background = answered ? '#1B8A52' : '#2F6FEB';
    setS4Status(answered ? 'Correct!' : 'Pick an answer');

    const pScore = lin(L, 3.12, 3.54);
    els['s4-score'].style.opacity = n2(clamp(pScore * 2.5));
    els['s4-score'].style.transform = `scale(${n2(0.4 + 0.6 * eob(pScore, 2.4))}) rotate(${n2((1 - pScore) * -8)}deg)`;
    const pp = lin(L, 3.12, 3.68);
    els['s4-plus'].style.opacity = n2(pp > 0 && pp < 1 ? clamp((1 - pp) * 3.2) : 0);
    els['s4-plus'].style.transform = `translateY(${n2(-36 * eo3(pp))}px) scale(${n2(0.7 + 0.5 * eob(clamp(pp * 3), 2.2))}) rotate(${n2(-8 - 6 * pp)}deg)`;

    // cursor with curved paths
    const cur = els['s4-cursor'];
    const ring = els['s4-cursor-ring'];
    let cx = 0, cy = 0, cop = 0, ringP = -1, press = 0;
    if (L >= 1.82 && L < 2.48) {
      const pm = eio(lin(L, 1.88, 2.09));
      const pt = bez(664, 1568, T.quizCard.x, T.quizCard.y, 78, pm);
      cx = pt.x; cy = pt.y;
      cop = lin(L, 1.82, 1.94) * (1 - lin(L, 2.32, 2.48));
      press = bump(L, 2.11, 0.055);
      ringP = lin(L, 2.1, 2.44);
    } else if (L >= 2.8 && L < 3.55) {
      const pm = eio(lin(L, 2.84, 3.02));
      const sx = T.quizCard.x + 96, sy = T.quizCard.y + 190;
      const pt = bez(sx, sy, T.mars.x, T.mars.y, -58, pm);
      cx = pt.x; cy = pt.y;
      cop = lin(L, 2.8, 2.92) * (1 - lin(L, 3.38, 3.54));
      press = bump(L, 3.06, 0.055);
      ringP = lin(L, 3.05, 3.38);
    }
    cur.style.opacity = n2(cop);
    cur.style.transform = `translate(${n2(cx - 9)}px, ${n2(cy - 5)}px) scale(${n2(1 - 0.14 * press)})`;
    if (ringP >= 0 && ringP < 1) {
      ring.style.opacity = n2((1 - ringP) * 0.9);
      ring.style.transform = `scale(${n2(0.35 + 1.2 * eo3(ringP))})`;
    } else {
      ring.style.opacity = '0';
    }
  }

  function updateS5(t) {
    const L = t - 18;
    els['s5-ring-a'].style.transform = `rotate(${n2(t * 5)}deg)`;
    els['s5-ring-b'].style.transform = `rotate(${n2(-t * 3.6)}deg)`;

    setWords(S5_T1W, L, 0.18, 0.08, 0.5);
    setWords(S5_T2W, L, 0.36, 0.08, 0.5);

    // browser card
    const pIn = lin(L, 0.18, 0.86);
    const inE = eo5(pIn);
    const browserRot = -4 + 2.4 * inE + Math.sin(t * 0.95) * 0.35;
    const browserY = (1 - inE) * 150 + Math.sin((L - 0.8) * 1.05) * 5 * lin(L, 0.8, 1.2);
    els['s5-browser'].style.opacity = n2(clamp(lin(L, 0.18, 0.36) * 2));
    els['s5-browser'].style.transform = `translateY(${n2(browserY)}px) translateX(${n2((1 - inE) * 20)}px) rotate(${n2(browserRot)}deg) scale(${n2(0.93 + 0.07 * inE)})`;
    els['s5-site'].style.transform = `scale(${n2(1.137 + 0.018 * lin(L, 0.8, 4.0))})`;

    // share tap
    const pShareTap = lin(L, 0.98, 1.36);
    els['s5-sharebtn'].style.transform = `scale(${n2(1 - 0.11 * bump(L, 1.0, 0.06) + 0.05 * bump(L, 1.2, 0.14))}) rotate(${n2(Math.sin(L * 1.5) * 3.5 * pulse(L, 0.88, 1.26, 0.1))}deg)`;
    els['s5-sharering'].style.opacity = n2(pShareTap > 0 && pShareTap < 1 ? (1 - pShareTap) * 0.9 : 0);
    els['s5-sharering'].style.transform = `scale(${n2(1 + 1.25 * eo3(pShareTap))})`;

    // link card
    const pLink = lin(L, 1.06, 1.52);
    els['s5-link'].style.opacity = n2(clamp(pLink * 2.5));
    els['s5-link'].style.transform = `translateY(${n2((1 - eo5(pLink)) * 92 + Math.sin((L - 1.5) * 1.1) * 4 * lin(L, 1.5, 1.9))}px) rotate(${n2(3 + Math.sin(L * 1.1 + 0.6) * 1.1 + (1 - eo5(pLink)) * 7)}deg) scale(${n2(0.8 + 0.2 * eob(pLink, 2.0))})`;

    // chat card
    const pChat = lin(L, 1.56, 2.06);
    els['s5-chat'].style.opacity = n2(clamp(pChat * 2.5));
    els['s5-chat'].style.transform = `translateY(${n2((1 - eo5(pChat)) * 112 + Math.sin((L - 2.0) * 1.05 + 1) * 4 * lin(L, 2.0, 2.4))}px) rotate(${n2(-4 + Math.sin(L * 1.05 + 1.4) * 1.1 + (1 - eo5(pChat)) * -6)}deg) scale(${n2(0.82 + 0.18 * eob(pChat, 1.9))})`;
    q('.cs-tag', els['s5-chat']).style.transform = `scale(${n2(1 + 0.16 * bump(L, 1.98, 0.12))}) rotate(${n2(-3 + 2 * Math.sin(L * 1.2))}deg)`;

    // copy button
    const copied = L >= 2.34;
    setCopyState(copied);
    const copyScale = 1 - 0.07 * bump(L, 2.24, 0.06) + 0.045 * bump(L, 2.46, 0.16);
    const copyGlow = pulse(L, 2.32, 2.9, 0.16);
    els['s5-copy'].style.transform = `scale(${n2(copyScale)})`;
    els['s5-copy'].style.boxShadow = copyGlow > 0.01 ? `0 0 0 ${n2(9 * copyGlow)}px rgba(216, 243, 107, ${n2(0.42 * copyGlow)})` : 'none';
    const urlPill = q('.url-pill', els['s5-browser']);
    const urlGlow = pulse(L, 2.3, 2.9, 0.14);
    urlPill.style.boxShadow = urlGlow > 0.01 ? `0 0 0 ${n2(5 * urlGlow)}px rgba(255, 90, 42, ${n2(0.3 * urlGlow)})` : 'none';

    // made badge
    const pMade = lin(L, 2.44, 2.88);
    els['s5-made'].style.opacity = n2(clamp(pMade * 2.5));
    els['s5-made'].style.transform = `rotate(${n2(5 + Math.sin(t * 1.4) * 1.4 + (1 - eo5(pMade)) * 12)}deg) scale(${n2((0.3 + 0.7 * eob(pMade, 2.3)) * (1 + 0.05 * pulse(L, 2.86, 3.5, 0.2)))})`;

    // footer
    const pFoot = lin(L, 2.64, 3.06);
    els['s5-foot'].style.opacity = n2(eo3(pFoot));
    els['s5-foot'].style.transform = `translateY(${n2((1 - eo5(pFoot)) * 18)}px)`;

    // sparks from the copy button
    S5_SPARKS.forEach((sp) => {
      const start = 2.34 + sp.delay;
      const p = lin(L, start, start + sp.dur);
      if (p <= 0 || p >= 1) { sp.el.style.opacity = '0'; return; }
      const e = eo3(p);
      const x = T.copy.x + sp.dx * e;
      const y = T.copy.y - 12 + sp.dy * e + 78 * p * p - 26 * Math.sin(p * Math.PI);
      sp.el.style.opacity = n2(Math.pow(1 - p, 1.4) * 0.96);
      sp.el.style.width = `${sp.size}px`;
      sp.el.style.height = `${sp.size}px`;
      sp.el.style.transform = `translate(${n2(x - sp.size / 2)}px, ${n2(y - sp.size / 2)}px) rotate(${n2(sp.rot + sp.vr * p)}deg) scale(${n2(0.55 + 0.65 * e)})`;
    });
  }

  /* S6 travel spark position at a given local time (used for the orb and its trail) */
  function orbAt(l) {
    if (l >= 1.62 && l < 1.93) {
      const p = eio(lin(l, 1.62, 1.9));
      return {
        x: 540, y: mix(634, 796, p),
        o: eo3(lin(l, 1.62, 1.68)) * (1 - lin(l, 1.86, 1.93)),
        s: 0.7 + 0.3 * Math.sin(clamp(lin(l, 1.62, 1.9)) * Math.PI)
      };
    }
    if (l >= 1.93 && l < 2.25) {
      const p = eio(lin(l, 1.94, 2.14));
      return {
        x: mix(696, 730, p), y: 948,
        o: lin(l, 1.93, 1.98) * (1 - lin(l, 2.13, 2.25)),
        s: 0.7 + 0.3 * Math.sin(clamp(lin(l, 1.94, 2.14)) * Math.PI)
      };
    }
    return { x: 540, y: 634, o: 0, s: 0.7 };
  }

  function updateS6(t) {
    const L = t - 22;
    els['s6-blob-a'].style.transform = `translate(${n2(Math.sin(t * 0.45) * 32)}px, ${n2(Math.cos(t * 0.4) * 28)}px) scale(${n2(1 + 0.04 * Math.sin(t * 0.6))})`;
    els['s6-blob-b'].style.transform = `translate(${n2(Math.cos(t * 0.42) * 28)}px, ${n2(Math.sin(t * 0.46) * 26)}px)`;

    const pEye = lin(L, 0.12, 0.5);
    els['s6-eyebrow'].style.opacity = n2(eo3(pEye));
    els['s6-eyebrow'].style.transform = `translateY(${n2((1 - eo5(pEye)) * 18)}px) scale(${n2(0.9 + 0.1 * eob(pEye, 1.6))})`;
    setWords(S6_T1W, L, 0.18, 0.08, 0.5);
    setWords(S6_T2W, L, 0.36, 0.08, 0.5);

    const pOrb = lin(L, 0.46, 0.92);
    els['s6-orb'].style.opacity = n2(clamp(pOrb * 2.5));
    els['s6-orb'].style.transform = `scale(${n2(0.4 + 0.6 * eob(pOrb, 2.0))}) rotate(${n2(Math.sin(t * 1.1) * 2.2)}deg)`;
    q('.orb-ring', els['s6-orb']).style.transform = `rotate(${n2(-L * 28)}deg)`;
    q('.orb-core', els['s6-orb']).style.transform = `translateY(${n2(Math.sin(t * 1.7) * 4)}px) scale(${n2(1 + 0.04 * Math.sin(t * 4.4))})`;

    // orbit ring + wires
    const pHub = lin(L, 0.16, 0.58);
    els['s6-orbit'].style.opacity = n2(eo3(pHub) * 0.95);
    els['s6-orbit'].style.transform = `rotate(${n2(L * 12)}deg) scale(${n2(0.8 + 0.2 * eo5(pHub))})`;
    qa('.wires path:not(.wire-glow)').forEach((p) => { p.style.opacity = n2(eo3(lin(L, 0.36, 0.86))); });

    // heartbeat rings around the hub
    [['s6-pulse-a', 0], ['s6-pulse-b', 0.5]].forEach(([id, phase]) => {
      const on = lin(L, 0.6, 0.8);
      const p = frac((L - 0.6) / 2.2 + phase);
      els[id].style.opacity = n2(on * (1 - p) * 0.4);
      els[id].style.transform = `scale(${n2(1 + 0.62 * p)})`;
    });

    // hub pill
    const hubHit = pulse(L, 1.62, 2.12, 0.14) + 0.6 * bump(L, 0.86, 0.14);
    const pHubPill = lin(L, 0.18, 0.64);
    els['s6-center'].style.opacity = n2(clamp(pHubPill * 2.5));
    els['s6-center'].style.transform = `scale(${n2((0.5 + 0.5 * eob(pHubPill, 2.1)) * (1 + 0.055 * hubHit))})`;
    els['s6-center'].style.boxShadow = `0 ${n2(24 + 8 * hubHit)}px ${n2(50 + 20 * hubHit)}px rgba(35, 33, 28, ${n2(0.28 + 0.1 * hubHit)}), 0 0 0 ${n2(7 * hubHit)}px rgba(216, 243, 107, ${n2(0.9 * clamp(hubHit))})`;
    q('.hub-star', els['s6-center']).style.transform = `rotate(${n2(hubHit * 35 + Math.sin(t * 1.8) * 5)}deg) scale(${n2(1 + 0.1 * hubHit)})`;

    // source cards
    const busy = lin(L, 1.48, 1.74);
    const answering = lin(L, 1.92, 2.14);
    const ansRipple = lin(L, 2.14, 2.64);
    S6_SRC.forEach((card, i) => {
      const p = lin(L, 0.34 + DELAY[i], 0.74 + DELAY[i]);
      let scale = (0.72 + 0.28 * eob(p, 1.9)) * (1 + 0.012 * Math.sin(t * 1.6 + i * 1.2));
      let tx = 0, ty = 0;
      if (i === 0) {
        scale *= 1 - 0.045 * busy;
        card.style.background = busy > 0.01 ? `rgb(${clamp255(mix(255, 253, busy))}, ${clamp255(mix(253, 246, busy))}, ${clamp255(mix(248, 232, busy))})` : '';
        card.style.borderColor = busy > 0.01 ? `rgba(${clamp255(mix(35, 196, busy))}, ${clamp255(mix(33, 132, busy))}, ${clamp255(mix(28, 24, busy))}, ${n2(0.14 + 0.55 * busy)})` : '';
        q('.src-mark', card).style.filter = `saturate(${n2(1 - 0.55 * busy)}) brightness(${n2(1 + 0.08 * busy)})`;
        const status = q('.src-status', card);
        q('em', status).textContent = busy > 0.5 ? 'Busy' : 'Live';
        q('.dot', status).style.background = busy > 0.5 ? '#D18A00' : '#1B8A52';
        const badge = q('[data-badge="0"]', card);
        badge.style.display = busy > 0.02 ? 'flex' : 'none';
        badge.style.opacity = n2(busy);
        badge.style.transform = `scale(${n2(0.7 + 0.3 * eob(clamp(busy * 1.4), 2.0))}) rotate(3deg)`;
      }
      if (i === 1) {
        const aPulse = 0.8 + 0.2 * (0.5 + 0.5 * Math.sin(t * 6.5));
        scale *= 1 + 0.065 * answering;
        tx = 8 * answering;
        card.style.borderColor = answering > 0.01 ? `rgba(35, 33, 28, ${n2(0.14 + 0.68 * answering)})` : '';
        const rip = answering > 0.02 && ansRipple > 0 && ansRipple < 1
          ? `, 0 0 0 ${n2(18 * eo3(ansRipple))}px rgba(27, 138, 82, ${n2(0.24 * (1 - ansRipple))})` : '';
        card.style.boxShadow = answering > 0.01
          ? `0 20px 42px rgba(35, 33, 28, ${n2(0.12 + 0.08 * answering)}), 0 0 0 ${n2(6 * answering)}px rgba(216, 243, 107, ${n2(aPulse)})${rip}`
          : '';
        const status = q('.src-status', card);
        q('em', status).textContent = answering > 0.5 ? 'Answering' : 'Live';
        q('.dot', status).style.background = '#1B8A52';
        q('.dot', status).style.boxShadow = answering > 0.5 ? `0 0 0 ${n2(4 + 2.5 * Math.sin(t * 6.5))}px rgba(27, 138, 82, 0.16)` : 'none';
        const badge = q('[data-badge="1"]', card);
        badge.style.display = answering > 0.02 ? 'flex' : 'none';
        badge.style.opacity = n2(answering);
        badge.style.transform = `scale(${n2(0.7 + 0.3 * eob(clamp(answering * 1.4), 2.0))}) rotate(-3deg)`;
      }
      card.style.opacity = n2(clamp(p * 2.4));
      card.style.transform = `translate(${n2(tx)}px, ${n2(ty + (1 - eo5(p)) * 38)}px) scale(${n2(scale)})`;
    });

    // travel spark + trail
    const os = orbAt(L);
    const orb = els['s6-orb-travel'];
    orb.style.opacity = n2(os.o);
    orb.style.transform = `translate(${n2(os.x)}px, ${n2(os.y)}px) translate(-50%, -50%) scale(${n2(os.s)})`;
    S6_TRAILS.forEach((el, k) => {
      const ts = orbAt(L - (k + 1) * 0.032);
      el.style.opacity = n2(ts.o * (1 - k * 0.2) * 0.5);
      el.style.transform = `translate(${n2(ts.x)}px, ${n2(ts.y)}px) translate(-50%, -50%) scale(${n2(ts.s * (0.82 - k * 0.15))})`;
    });

    // glow wires draw along their path
    const gTop = els['s6-wire-glow-top'];
    const gRight = els['s6-wire-glow-right'];
    const pGT = eio(lin(L, 1.62, 1.9));
    gTop.style.opacity = n2(lin(L, 1.6, 1.68) * (1 - lin(L, 1.9, 2.04)));
    gTop.style.strokeDasharray = `${n2(W_LEN.top)}`;
    gTop.style.strokeDashoffset = `${n2(W_LEN.top * (1 - pGT))}`;
    const pGR = eio(lin(L, 1.94, 2.14));
    gRight.style.opacity = n2(lin(L, 1.92, 1.98) * (1 - lin(L, 2.7, 3.1)));
    gRight.style.strokeDasharray = `${n2(W_LEN.right)}`;
    gRight.style.strokeDashoffset = `${n2(W_LEN.right * (1 - pGR))}`;

    // toast
    const pToast = lin(L, 2.12, 2.56);
    els['s6-toast'].style.opacity = n2(clamp(pToast * 2.4));
    els['s6-toast'].style.transform = `translate(-50%, ${n2((1 - eo5(pToast)) * 38)}px) scale(${n2(0.76 + 0.24 * eob(pToast, 2.0))})`;
    q('.toast-ic', els['s6-toast']).style.transform = `scale(${n2(1 + 0.16 * bump(L, 2.3, 0.12))}) rotate(${n2(8 * bump(L, 2.3, 0.12))}deg)`;

    // trust cards
    S6_TRUST.forEach((card, i) => {
      const p = lin(L, 2.36 + i * 0.12, 2.74 + i * 0.12);
      card.style.opacity = n2(clamp(p * 2.5));
      card.style.transform = `translateY(${n2((1 - eo5(p)) * 50)}px) scale(${n2(0.84 + 0.16 * eob(p, 1.8))})`;
      q('.tc-ic', card).style.transform = `scale(${n2(1 + 0.16 * bump(p, 0.74, 0.16))})`;
    });

    // footer line
    const pFoot = lin(L, 2.76, 3.18);
    els['s6-foot'].style.opacity = n2(eo3(pFoot));
    els['s6-foot'].style.transform = `translateY(${n2((1 - eo5(pFoot)) * 18)}px)`;
  }

  function updateS7(t) {
    const L = t - 26;
    const fade = 1 - eio(lin(L, 3.76, 4.0));

    // emblem
    const pEmb = lin(L, 0.1, 0.72);
    const embIn = eob(pEmb, 1.7);
    els['s7-emblem'].style.opacity = n2(eo3(lin(L, 0.08, 0.28)));
    els['s7-emblem'].style.transform = `scale(${n2(0.28 + 0.72 * embIn)})`;
    els['s7-orbit-a'].style.transform = `rotate(${n2(L * 20)}deg) scale(${n2(1 + 0.015 * Math.sin(L * 1.4))})`;
    els['s7-orbit-b'].style.transform = `rotate(${n2(-L * 11)}deg)`;
    const beat = 1 + 0.055 * Math.sin(L * 3.6) * lin(L, 0.7, 1.1);
    els['s7-star'].style.transform = `rotate(${n2(Math.sin(L * 1.25) * 8)}deg) scale(${n2(beat)})`;
    q('.s7-orange-dot', els['s7-emblem']).style.transform = `translateY(${n2(Math.sin(L * 2.2 + 1) * 5)}px) scale(${n2(1 + 0.12 * Math.sin(L * 3.6 + 0.7))})`;
    els['s7-halo'].style.opacity = n2(eo3(lin(L, 0.18, 1.0)) * (0.85 + 0.15 * Math.sin(L * 1.8)));
    els['s7-halo'].style.transform = `scale(${n2(1 + 0.07 * Math.sin(L * 1.5))})`;
    [['s7-pulse-a', 0], ['s7-pulse-b', 0.5]].forEach(([id, ph]) => {
      const on = lin(L, 0.62, 0.82);
      const p = frac((L - 0.62) / 2.6 + ph);
      els[id].style.opacity = n2(on * (1 - p) * 0.4);
      els[id].style.transform = `scale(${n2(0.72 + 1.05 * p)})`;
    });

    // wordmark: letters rise one by one
    S7_LETTERS.forEach((lt, i) => {
      const p = lin(L, 0.42 + i * 0.06, 0.94 + i * 0.06);
      const e = eo5(p);
      lt.style.opacity = n2(clamp(p * 2.4));
      lt.style.transform = `translateY(${n2((1 - e) * 86)}%) rotate(${n2((1 - e) * 8)}deg) scale(${n2(0.86 + 0.14 * e)})`;
    });

    // tagline words
    setWords(S7_TAG1W, L, 0.78, 0.085, 0.5);
    setWords(S7_TAG2W, L, 0.98, 0.09, 0.5);

    // CTA
    const pCta = lin(L, 1.46, 1.96);
    const ctaHit = bump(L, 2.0, 0.14);
    const ctaPulse = 1 + 0.038 * ctaHit + 0.022 * pulse(L, 2.55, 3.12, 0.2);
    els['s7-cta'].style.opacity = n2(clamp(lin(L, 1.44, 1.64) * 2));
    els['s7-cta'].style.transform = `translateY(${n2((1 - eo5(pCta)) * 38)}px) scale(${n2((0.5 + 0.5 * eob(pCta, 2.0)) * ctaPulse)})`;
    els['s7-cta'].style.boxShadow = `0 ${n2(16 + 4 * ctaHit)}px 0 rgba(0, 0, 0, 0.3), 0 36px 64px rgba(0, 0, 0, 0.42), 0 0 0 ${n2(10 * ctaHit)}px rgba(216, 243, 107, ${n2(0.3 * ctaHit)})`;
    const shineP = eio(lin(L, 2.18, 2.86));
    els['s7-shine'].style.left = `${n2(-160 + 900 * shineP)}px`;
    els['s7-shine'].style.opacity = L > 2.16 && L < 2.9 ? '1' : '0';
    q('.cta-arrow', els['s7-cta']).style.transform = `translateX(${n2(4.5 * Math.sin(L * 3.2) * lin(L, 2.1, 2.5) + 5 * bump(L, 2.02, 0.14))}px)`;

    // trust items + foot
    Array.from(els['s7-trust'].children).forEach((item, i) => {
      const p = lin(L, 1.9 + i * 0.07, 2.3 + i * 0.07);
      item.style.opacity = n2(eo3(p));
      item.style.transform = `translateY(${n2((1 - eo5(p)) * 18)}px)`;
    });
    const pFoot = lin(L, 2.16, 2.56);
    els['s7-foot'].style.opacity = n2(eo3(pFoot) * 0.95);
    els['s7-foot'].style.transform = `translateY(${n2((1 - eo5(pFoot)) * 16)}px)`;

    // camera + final fade (the twinkle field fades with the content)
    els['s7-inner'].style.opacity = n2(fade);
    els['s7-fx'].style.opacity = n2(fade);
    els['s7-inner'].style.transform = `scale(${n2(1 + 0.018 * eio(lin(L, 0, 4)))})`;

    drawConfetti(L, fade);
  }

  /* ====================================================================== */
  /*                                  SEEK                                  */
  /* ====================================================================== */
  function seek(time) {
    const t = clamp(time, 0, DURATION);

    /* ---------- visibility windows ---------- */
    els['s1'].style.display = t < 4.7 ? 'block' : 'none';
    els['s2'].style.display = t >= 4.0 && t < 10.52 ? 'block' : 'none';
    els['s3'].style.display = t >= 10.0 && t < 14.55 ? 'block' : 'none';
    els['s4'].style.display = t >= 14.0 && t < 18.56 ? 'block' : 'none';
    els['s5'].style.display = t >= 18.0 && t < 22.56 ? 'block' : 'none';
    els['s6'].style.display = t >= 22.0 && t < 26.8 ? 'block' : 'none';
    els['s7'].style.display = t >= 26.0 ? 'block' : 'none';

    /* ---------- S1 → S2 : iris from the send button ---------- */
    if (t >= 4.0 && t < 10.52) {
      const p = lin(t, 4.0, 4.66);
      els['s2'].style.clipPath = p >= 1 ? 'none' : `circle(${n2(1620 * eio(p))}px at 930px 666px)`;
    }

    /* ---------- scene panels sliding in ---------- */
    const slide = (el, t0, t1, axis) => {
      const p = lin(t, t0, t1);
      if (p >= 1) {
        el.style.transform = 'none';
        el.style.borderRadius = '0';
        el.style.boxShadow = 'none';
      } else if (p <= 0) {
        el.style.transform = axis === 'y' ? 'translate3d(0, 100%, 0)' : 'translate3d(100%, 0, 0)';
        el.style.borderRadius = axis === 'y' ? '56px 56px 0 0' : '56px 0 0 56px';
      } else {
        const e = eo5(p);
        el.style.transform = axis === 'y' ? `translate3d(0, ${n2((1 - e) * 100)}%, 0)` : `translate3d(${n2((1 - e) * 100)}%, 0, 0)`;
        el.style.borderRadius = axis === 'y' ? '56px 56px 0 0' : '56px 0 0 56px';
        el.style.boxShadow = axis === 'y' ? '0 -28px 80px rgba(20, 16, 10, 0.34)' : '-28px 0 80px rgba(20, 16, 10, 0.34)';
      }
    };
    if (t >= 10.0 && t < 14.55) slide(els['s3'], 10.0, 10.5, 'y');
    if (t >= 14.0 && t < 18.56) slide(els['s4'], 14.0, 14.48, 'x');
    if (t >= 18.0 && t < 22.56) slide(els['s5'], 18.0, 18.5, 'y');
    if (t >= 22.0 && t < 26.8) slide(els['s6'], 22.0, 22.48, 'x');

    /* ---------- S6 → S7 : iris from the hub ---------- */
    if (t >= 26.0) {
      const p = lin(t, 26.0, 26.7);
      els['s7'].style.clipPath = p >= 1 ? 'none' : `circle(${n2(1260 * eio(p))}px at 540px 950px)`;
    }

    /* ---------- content updates ---------- */
    if (t < 4.7) updateS1(t);
    if (t >= 4.0 && t < 10.52) updateS2(t);
    if (t >= 10.0 && t < 14.55) updateS3(t);
    if (t >= 14.0 && t < 18.56) updateS4(t);
    if (t >= 18.0 && t < 22.56) updateS5(t);
    if (t >= 22.0 && t < 26.8) updateS6(t);
    if (t >= 26.0) updateS7(t);
    updateFx(t);

    /* ---------- outgoing depth ---------- */
    if (t >= 10.0) {
      const p = eo3(lin(t, 10.0, 10.5));
      els['s2-inner'].style.transform = `translateY(${n2(-28 * p)}px) scale(${n2(1 + 0.025 * p)})`;
    } else if (t >= 4.0) {
      els['s2-inner'].style.transform = 'none';
    }
    // each scene resets its own exit state outside the exit window, so seek(t) is order-independent
    if (t >= 14.0) {
      const p = eo3(lin(t, 14.0, 14.5));
      els['s3-inner'].style.transform = `translateX(${n2(-70 * p)}px) scale(${n2(1 - 0.04 * p)})`;
    } else if (t >= 10.0) {
      els['s3-inner'].style.transform = 'none';
    }
    if (t >= 18.0) {
      const p = eo3(lin(t, 18.0, 18.5));
      els['s4-inner'].style.transform = `translateY(${n2(-50 * p)}px) scale(${n2(1 - 0.05 * p)})`;
    } else if (t >= 14.0) {
      els['s4-inner'].style.transform = 'none';
    }
    if (t >= 22.0) {
      const p = eo3(lin(t, 22.0, 22.5));
      els['s5-inner'].style.transform = `translateX(${n2(-80 * p)}px) scale(${n2(1 - 0.04 * p)})`;
    } else if (t >= 18.0) {
      els['s5-inner'].style.transform = 'none';
    }
    if (t >= 26.0) {
      const p = eo3(lin(t, 26.0, 26.7));
      els['s6-inner'].style.transform = `scale(${n2(1 + 0.028 * p)})`;
      els['s6-inner'].style.opacity = n2(1 - eo3(lin(t, 26.0, 26.16)));
    } else if (t >= 22.0) {
      els['s6-inner'].style.transform = 'none';
      els['s6-inner'].style.opacity = '1';
    }

    /* ---------- light flashes at the iris cuts, soft wash at the slide cuts ---------- */
    let flashOp = 0;
    let flashBg = '';
    if (t >= 3.96 && t < 4.5) {
      flashOp = 0.55 * Math.exp(-Math.pow((t - 4.05) / 0.16, 2));
      flashBg = 'radial-gradient(circle at 930px 666px, rgba(216, 243, 107, 0.95), rgba(255, 246, 232, 0.4) 34%, rgba(255, 246, 232, 0) 66%)';
    } else if (t >= 25.96 && t < 26.6) {
      flashOp = 0.5 * Math.exp(-Math.pow((t - 26.06) / 0.18, 2));
      flashBg = 'radial-gradient(circle at 540px 950px, rgba(216, 243, 107, 0.9), rgba(216, 243, 107, 0.25) 36%, rgba(216, 243, 107, 0) 68%)';
    } else {
      for (const b of [10.0, 14.0, 18.0, 22.0]) {
        const d = t - (b + 0.03);
        if (Math.abs(d) < 0.3) {
          const op = 0.09 * Math.exp(-Math.pow(d / 0.085, 2));
          if (op > flashOp) { flashOp = op; flashBg = '#FFFFFF'; }
        }
      }
    }
    els['flash'].style.opacity = n2(flashOp);
    els['flash'].style.background = flashBg || 'transparent';
  }

  /* expose for the renderer */
  window.seek = seek;
  window.PROMO = { fps: FPS, duration: DURATION, frames: FPS * DURATION };

  /* optional live preview with ?play=1 */
  function play() {
    const start = performance.now();
    const loop = (now) => {
      const t = ((now - start) / 1000) % DURATION;
      seek(t);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  async function boot() {
    try {
      await Promise.all([
        document.fonts.load('600 100px Fraunces'),
        document.fonts.load('italic 600 100px Fraunces'),
        document.fonts.load('700 30px "DM Sans"'),
        document.fonts.load('800 30px "DM Sans"')
      ]);
      await document.fonts.ready;
    } catch (e) { /* fonts fall back */ }
    measureTargets();
    seek(0);
    const params = new URLSearchParams(location.search);
    if (params.has('t')) seek(parseFloat(params.get('t')) || 0);
    if (params.get('play') === '1') play();
    window.__ready = true;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
