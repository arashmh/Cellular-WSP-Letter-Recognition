/* The interactive demos: the live letter reader (#ca, with its inspector) and many letters on one sheet (#mca).
 * Plain script, no build step, works from disk. Needs, in this order: models/model-data.js js/samples-data.js
 * js/automaton.js js/blog.js. Each demo runs only if its canvas is on the page. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const LETTERS = LetterCA.LETTERS, CH = LetterCA.CH, COLORS = LetterCA.COLORS;
  const rgb = c => 'rgb(' + c.join(',') + ')';

  // a Play/Pause button whose width never changes: both labels sit in one grid cell, the unused one hidden
  function playLabel(btn, playing) {
    btn.innerHTML = '<span class="pp"><span' + (playing ? ' class="off"' : '') + '>▶ Play</span><span' + (playing ? '' : ' class="off"') + '>❚❚ Pause</span></span>';
  }
  const NS = 'http://www.w3.org/2000/svg';
  const css = getComputedStyle(document.documentElement);
  const V = n => css.getPropertyValue(n).trim();
  const ACC = V('--accent'), WARM = V('--warm'), RULE = V('--rule'), DIM = V('--dim'), INK = V('--ink'), FAINT = V('--faint');

  // ---------------------------------------------------------------- tooltip
  const tip = $('tip');
  function showTip(e, html) {
    tip.innerHTML = html; tip.style.display = 'block';
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let x = e.clientX + 14, y = e.clientY + 16;
    if (x + w > innerWidth - 8) x = e.clientX - w - 14;
    if (y + h > innerHeight - 8) y = e.clientY - h - 14;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  const hideTip = () => { tip.style.display = 'none'; };
  function hover(el, html) {
    el.addEventListener('mousemove', e => showTip(e, typeof html === 'function' ? html() : html));
    el.addEventListener('mouseleave', hideTip);
  }

  // ---------------------------------------------------------------- register groups
  const GROUPS = [
    { key: 'ink', name: 'ink (input)', from: 0, to: 0, color: '#1b1d21', what: c => 'Channel 0: the ink. Only the page writes it; the network copies it unchanged.' },
    { key: 'pos', name: 'position U D L R', from: 1, to: 4, color: '#2b5fae', what: c => 'Channel ' + c + ': distance to the ' + ['top', 'bottom', 'left', 'right'][c - 1] + ' edge of the letter (register ' + 'UDLR'[c - 1] + '). Spreads one cell per step by "largest neighbour plus one".' },
    { key: 'run', name: 'ink runs LR UR', from: 5, to: 6, color: '#7a3fe0', what: c => 'Channel ' + c + ': unbroken ink ' + (c === 5 ? 'to the left (LR)' : 'above (UR)') + '. A long run marks a bar or a stem.' },
    { key: 'clk', name: 'clock', from: 7, to: 7, color: '#d99a2b', what: c => 'Channel 7: the cell\'s age, counted up to 20. While it is below 20 the cell announces nothing and shows no letter.' },
    { key: 'bit', name: '40 feature bits', from: 8, to: 47, color: '#0f6e63', what: c => 'Channel ' + c + ': feature bit ' + (c - 8) + '. On anywhere means: some cell is ' + featText(c - 8) + '.' },
    { key: 'out', name: '26 letter scores', from: 48, to: 73, color: '#c2531b', what: c => 'Channel ' + c + ': score of the letter ' + LETTERS[c - 48] + ', a weighted sum of the 40 bits.' },
  ];
  const groupOf = c => GROUPS.find(g => c >= g.from && c <= g.to);

  const MODS = { '*': 'any ink', N: 'an edge facing up', S: 'an edge facing down', W: 'an edge facing left', E: 'an edge facing right',
    'HR0.5': 'on a horizontal run longer than half the width', 'HR0.8': 'on a horizontal run longer than 80% of the width',
    'VR0.5': 'on a vertical run longer than half the height', 'VR0.8': 'on a vertical run longer than 80% of the height' };
  const pct = v => Math.round(v * 100) + '%';
  function featText(k) {
    const f = LETTER_FEATURES[k];
    const zone = (a, lo, hi) => (a[0] === 0 && a[1] === 1) ? '' : lo + ' ' + pct(a[0]) + '–' + pct(a[1]);
    const parts = [zone(f.x, 'x', ''), zone(f.y, 'y', '')].filter(Boolean).join(', ');
    return (MODS[f.mod] || f.mod) + (parts ? ' with ' + parts + ' of the letter\'s box (x from the left, y from the top)' : ' anywhere in the letter');
  }

  // ---------------------------------------------------------------- Figure 1: the live automaton
  const N = 56, SCALE = 10;
  const ca = new LetterCA(N);
  const live = {
    paused: false, tool: 'pen', view: 'letter', bit: 4, speed: 3, acc: 0, sel: null, visible: true,
    current: null,   // {kind:'font', L, s} | {kind:'draw', i}
  };
  const spriteImg = new Image();
  let spriteCtx = null;
  const fontSample = new Array(26).fill(0);

  function fontImage(L, s) {
    const d = spriteCtx.getImageData(s * 28, L * 28, 28, 28).data, a = new Float32Array(784);
    for (let i = 0; i < 784; i++) a[i] = d[i * 4 + 2] / 255;
    return a;
  }
  function drawingImage(i) {
    const d = AUTHOR_DRAWINGS[i], bin = atob(d.px), a = new Float32Array(d.h * d.w);
    for (let k = 0; k < a.length; k++) a[k] = bin.charCodeAt(k) / 255;
    return { a, h: d.h, w: d.w };
  }
  if ($('ca')) {
  function loadCurrent() {
    const c = live.current;
    if (!c) { ca.clear(); return; }
    if (c.kind === 'font') ca.load(fontImage(c.L, c.s), 28, 28);
    else { const d = drawingImage(c.i); ca.load(d.a, d.h, d.w); }
  }
  function thumb(cv, img, h, w, color) {
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d'), im = ctx.createImageData(w, h);
    for (let i = 0; i < h * w; i++) {
      const a = img[i];
      for (let k = 0; k < 3; k++) im.data[i * 4 + k] = Math.round(255 + (color[k] - 255) * a);
      im.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(im, 0, 0);
  }

  function buildPickers() {
    const box = $('letters');
    for (let L = 0; L < 26; L++) {
      const cv = document.createElement('canvas');
      thumb(cv, fontImage(L, 0), 28, 28, COLORS[L]);
      cv.title = 'Load a printed ' + LETTERS[L] + ' (click again for the next font)';
      cv.onclick = () => {
        live.current = { kind: 'font', L, s: fontSample[L] };
        fontSample[L] = (fontSample[L] + 1) % 24;
        thumb(cv, fontImage(L, fontSample[L]), 28, 28, COLORS[L]);
        loadCurrent(); live.paused = false; syncPlay();
      };
      box.appendChild(cv);
    }
    const dbox = $('drawings');
    AUTHOR_DRAWINGS.forEach((d, i) => {
      const wrap = document.createElement('div'); wrap.className = 'dwrap';
      const cv = document.createElement('canvas');
      // square thumbnail: centre the drawing
      const S = Math.max(d.h, d.w) + 4, a = new Float32Array(S * S), src = drawingImage(i);
      const oy = (S - d.h) >> 1, ox = (S - d.w) >> 1;
      for (let y = 0; y < d.h; y++) for (let x = 0; x < d.w; x++) a[(y + oy) * S + x + ox] = src.a[y * d.w + x];
      const li = LETTERS.indexOf(d.letter[0]);
      thumb(cv, a, S, S, d.set === 'pair' ? [40, 40, 40] : COLORS[li]);
      cv.title = d.set === 'large' ? 'A large hand-drawn ' + d.letter + ' (' + d.h + ' cells tall)' :
        d.set === 'pair' ? 'A hand-drawn R beside a D: the drawing that first showed the start-up fault' :
          'A hand-drawn ' + d.letter + ', one of the 13 that exposed the weakness on pen strokes';
      cv.onclick = () => { live.current = { kind: 'draw', i }; loadCurrent(); live.paused = false; syncPlay(); };
      const lab = document.createElement('span'); lab.textContent = '';
      wrap.appendChild(cv); wrap.appendChild(lab);
      dbox.appendChild(wrap);
    });
  }

  // drawing with the page's brush (2-cell line + disc), rasterised on a grid-size canvas
  const brush = document.createElement('canvas'); brush.width = N; brush.height = N;
  const bctx = brush.getContext('2d', { willReadFrequently: true });
  function stroke(x0, y0, x1, y1) {
    bctx.clearRect(0, 0, N, N);
    bctx.strokeStyle = bctx.fillStyle = '#ff0000';
    bctx.lineWidth = 2;
    bctx.beginPath(); bctx.moveTo(x0, y0); bctx.lineTo(x1, y1); bctx.stroke();
    bctx.beginPath(); bctx.arc(x1, y1, 1, 0, 2 * Math.PI); bctx.fill(); bctx.lineWidth = 1; bctx.stroke();
    const d = bctx.getImageData(0, 0, N, N).data, erase = live.tool === 'rub';
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4, a = (d[i] / 255) * (d[i + 3] / 255);
      if (a > 0) ca.paint(y, x, a, erase);
    }
  }

  const cvs = $('ca'), ctx = cvs.getContext('2d');
  const off = document.createElement('canvas'); off.width = N; off.height = N;
  const octx = off.getContext('2d'), oimg = octx.createImageData(N, N);
  function gridPos(e) {
    const r = cvs.getBoundingClientRect();
    return [Math.floor((e.clientX - r.left) / r.width * N), Math.floor((e.clientY - r.top) / r.height * N)];
  }
  let drawing = false, last = null;
  cvs.addEventListener('pointerdown', e => {
    const [x, y] = gridPos(e);
    if (live.tool === 'insp') { live.sel = (x >= 0 && y >= 0 && x < N && y < N) ? [y, x] : null; renderInspector(true); return; }
    drawing = true; last = [x, y]; cvs.setPointerCapture(e.pointerId);
    live.current = live.current || { kind: 'user' };
    stroke(x, y, x, y);
  });
  cvs.addEventListener('pointermove', e => {
    if (!drawing) return;
    const [x, y] = gridPos(e);
    stroke(last[0], last[1], x, y); last = [x, y];
  });
  const endDraw = () => { drawing = false; };
  cvs.addEventListener('pointerup', endDraw); cvs.addEventListener('pointercancel', endDraw);

  function viewValue(o, s) {
    switch (live.view) {
      case 'U': return Math.min(1, s[o + CH.U] / 40);
      case 'L': return Math.min(1, s[o + CH.L] / 40);
      case 'LR': return Math.min(1, s[o + CH.LR] / 30);
      case 'AGE': return Math.min(1, s[o + CH.AGE] / 20);
      case 'bit': return Math.min(1, Math.max(0, s[o + CH.BIT0 + live.bit]) / 100);
    }
    return 0;
  }
  function ramp(t) {   // white -> teal -> dark
    const a = [236, 246, 243], b = [15, 110, 99], c = [10, 40, 36];
    const m = t < 0.6 ? t / 0.6 : (t - 0.6) / 0.4, p = t < 0.6 ? a : b, q = t < 0.6 ? b : c;
    return [0, 1, 2].map(k => Math.round(p[k] + (q[k] - p[k]) * m));
  }
  function draw() {
    const s = ca.state, d = oimg.data, C = LETTER_MODEL.channels;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const o = (y * N + x) * C, i = (y * N + x) * 4, ink = s[o];
      let col = [255, 255, 255];
      if (ink > 0.1) {
        let base;
        if (live.view === 'letter') { const a = ca.answer(y, x); base = a >= 0 ? COLORS[a] : [0, 0, 0]; }
        else if (live.view === 'bit') base = s[o + CH.BIT0 + live.bit] > 8 ? ramp(0.35 + 0.65 * viewValue(o, s)) : [215, 218, 222];
        else base = ramp(0.15 + 0.85 * viewValue(o, s));
        const a = Math.min(1, ink);
        col = base.map(v => Math.round(255 + (v - 255) * a));
      }
      d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = 255;
    }
    octx.putImageData(oimg, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(off, 0, 0, N * SCALE, N * SCALE);
    if (live.sel) {
      ctx.strokeStyle = '#000'; ctx.lineWidth = 3;
      ctx.strokeRect(live.sel[1] * SCALE + 1.5, live.sel[0] * SCALE + 1.5, SCALE - 3, SCALE - 3);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1;
      ctx.strokeRect(live.sel[1] * SCALE + 3.5, live.sel[0] * SCALE + 3.5, SCALE - 7, SCALE - 7);
    }
    $('hud').textContent = 'step ' + ca.steps + (ca.steps > 0 && ca.steps <= 20 ? ' · cells quiet' : '');
    const v = ca.verdict(), ps = ca.pieces(12);
    if (ps.length > 1) {   // several letters: each is read by its own cells (section 5)
      const read = ps.filter(p => p.letter);
      $('vL').innerHTML = read.length ? read.map(p => '<span style="color:' + rgb(COLORS[p.index]) + '">' + p.letter + '</span>').join(' ') : '?';
      $('vL').style.color = FAINT;
      $('vS').textContent = ps.length + ' letters, each read by its own cells';
    }
    else if (!v.live) { $('vL').textContent = '–'; $('vL').style.color = FAINT; $('vS').textContent = 'draw a capital letter'; }
    else if (!v.letter) { $('vL').textContent = '?'; $('vL').style.color = FAINT; $('vS').textContent = 'cells are finding their position'; }
    else { $('vL').textContent = v.letter; $('vL').style.color = rgb(COLORS[v.index]); $('vS').textContent = Math.round(v.share * 100) + '% of cells agree'; }
  }

  // inspector
  let inspTick = 0;
  function renderInspector(force) {
    const box = $('insp');
    if (!live.sel) {
      if (force || !box.dataset.empty) {
        box.dataset.empty = '1';
        box.innerHTML = '<div class="empty">' + (live.tool === 'insp' ? 'Click an ink cell to read its 74 numbers.' : 'Choose <b>⌕ Inspect a cell</b> and click a cell to read its 74 numbers while it runs.') + '</div>';
      }
      return;
    }
    delete box.dataset.empty;
    const [y, x] = live.sel, c = ca.cell(y, x);
    if (!(c[0] > 0.1)) { box.innerHTML = '<div class="empty">No ink here, so there is no cell. Click on the letter.</div>'; return; }
    const U = c[CH.U], D = c[CH.D], L = c[CH.L], R = c[CH.R];
    const fx = (L - 1) / Math.max(1e-6, (L - 1) + (R - 1)), fy = (U - 1) / Math.max(1e-6, (U - 1) + (D - 1));
    const f1 = v => (Math.round(v * 10) / 10).toFixed(1);
    const hid = ca.hidden(y, x);
    let a1 = 0, a2 = 0; hid.h1.forEach(v => { if (v > 1e-6) a1++; }); hid.h2.forEach(v => { if (v > 1e-6) a2++; });
    let best = 0; for (let l = 1; l < 26; l++) if (c[CH.OUT0 + l] > c[CH.OUT0 + best]) best = l;
    let mx = 0.3; for (let l = 0; l < 26; l++) mx = Math.max(mx, c[CH.OUT0 + l]);
    let h = '<h4>Where am I? · row ' + y + ', column ' + x + '</h4><div class="kv">' +
      [['U', U, 'from top'], ['D', D, 'from bottom'], ['L', L, 'from left'], ['R', R, 'from right'],
        ['x', fx, 'across the box'], ['y', fy, 'down the box'], ['LR', c[CH.LR], 'ink run left'], ['age', c[CH.AGE], c[CH.AGE] < 20 ? 'quiet' : 'speaking']]
        .map(([k, v, s]) => '<div><span>' + k + '</span><b>' + (k === 'x' || k === 'y' ? (isFinite(v) ? pct(Math.max(0, Math.min(1, v))) : '–') : f1(v)) + '</b><span>' + s + '</span></div>').join('') + '</div>';
    h += '<h4>40 feature bits this cell has received</h4><div class="bits" id="ibits">';
    for (let k = 0; k < 40; k++) {
      const v = c[CH.BIT0 + k], on = v > 8, t = Math.min(1, Math.max(0, v) / 100);
      h += '<div data-k="' + k + '" style="background:' + (on ? rgb(ramp(0.35 + 0.65 * t)) : '#fff') + '"></div>';
    }
    h += '</div><h4>26 letter scores · showing ' + (c[CH.OUT0 + best] > 0.3 ? LETTERS[best] : 'nothing yet') + '</h4><div class="scores">';
    for (let l = 0; l < 26; l++) {
      const v = Math.max(0, c[CH.OUT0 + l]);
      h += '<div title="' + LETTERS[l] + ': ' + v.toFixed(2) + '" style="height:' + Math.max(2, 100 * v / mx) + '%;' + (l === best && v > 0.3 ? 'background:' + rgb(COLORS[l]) : '') + '"></div>';
      if (l === 12) h += '';
    }
    h += '</div><div class="slab">' + LETTERS.split('').map(l => '<span>' + l + '</span>').join('') + '</div>';
    h += '<h4>Network units active in this cell right now</h4><div class="units">layer 1: ' + a1 + ' of 313 · layer 2: ' + a2 + ' of 184</div>';
    box.innerHTML = h;
    box.querySelectorAll('#ibits div').forEach(el => {
      const k = +el.dataset.k;
      hover(el, () => '<b>Bit ' + k + (ca.cell(y, x)[CH.BIT0 + k] > 8 ? ' · on' : ' · off') + '</b> (value ' + ca.cell(y, x)[CH.BIT0 + k].toFixed(1) + ')<br>Some cell is ' + featText(k) + '.');
    });
  }
  // the score bars are 26 in a 13-column grid: switch to 26 columns
  const st = document.createElement('style');
  st.textContent = '#insp .scores, #insp .slab { grid-template-columns: repeat(26, 1fr); gap: 2px; }';
  document.head.appendChild(st);

  function syncPlay() { playLabel($('play'), !live.paused); }
  syncPlay();
  $('play').onclick = () => { live.paused = !live.paused; syncPlay(); };
  $('step1').onclick = () => { ca.step(); live.paused = true; syncPlay(); draw(); renderInspector(); };
  $('reload').onclick = () => { loadCurrent(); draw(); };
  $('clear').onclick = () => { live.current = null; live.sel = null; ca.clear(); draw(); renderInspector(true); };
  $('speed').onchange = e => { live.speed = parseFloat(e.target.value); };
  $('tool').querySelectorAll('button').forEach(b => b.onclick = () => {
    $('tool').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    live.tool = b.dataset.t; cvs.classList.toggle('inspect', live.tool === 'insp'); renderInspector(true);
  });
  const bitsel = $('bitsel');
  for (let k = 0; k < 40; k++) {
    const o = document.createElement('option'); o.value = k;
    o.textContent = 'bit ' + k + ': ' + featText(k).replace(' of the letter\'s box (x from the left, y from the top)', '');
    bitsel.appendChild(o);
  }
  bitsel.value = 4;
  bitsel.onchange = () => { live.bit = +bitsel.value; draw(); };
  $('view').onchange = e => { live.view = e.target.value; bitsel.style.display = live.view === 'bit' ? '' : 'none'; draw(); };

  if ('IntersectionObserver' in window) new IntersectionObserver(es => es.forEach(en => { live.visible = en.isIntersecting; })).observe(cvs);

  function frame() {
    if (!live.paused && live.visible && spriteCtx) {
      live.acc += live.speed;
      const t0 = performance.now();
      while (live.acc >= 1 && performance.now() - t0 < 14) { ca.step(); live.acc -= 1; }
      if (live.acc > 3) live.acc = 0;   // do not pile up when the machine is slow
    }
    if (live.visible) {
      draw();
      if (live.sel && ++inspTick % 6 === 0) renderInspector();
    }
    requestAnimationFrame(frame);
  }

  spriteImg.onload = () => {
    const c = document.createElement('canvas'); c.width = spriteImg.width; c.height = spriteImg.height;
    spriteCtx = c.getContext('2d', { willReadFrequently: true }); spriteCtx.drawImage(spriteImg, 0, 0);
    buildPickers();
    live.current = { kind: 'font', L: 17, s: 0 }; fontSample[17] = 1;   // start with an R, as in the paper's Fig. 2
    loadCurrent();
    requestAnimationFrame(frame);
    if ($('mca')) multiInit();
  };
  spriteImg.src = LETTER_SPRITE;
  } else if ($('mca')) {   // the sheet alone: it only needs the font sprite
    spriteImg.onload = () => {
      const c = document.createElement('canvas'); c.width = spriteImg.width; c.height = spriteImg.height;
      spriteCtx = c.getContext('2d', { willReadFrequently: true }); spriteCtx.drawImage(spriteImg, 0, 0);
      multiInit();
    };
    spriteImg.src = LETTER_SPRITE;
  }

  // ---------------------------------------------------------------- Figure 6: many letters on one sheet
  // The same automaton and the same weights as Figure 1, on a larger 96 x 96 grid. The page only puts ink down and,
  // afterwards, reads each piece of ink's majority answer to draw the labels; it never tells the cells where a letter is.
  function multiInit() {
    const MN = 96, MS = 6;
    const mca = new LetterCA(MN);
    const ms = { paused: false, tool: 'pen', view: 'letter', speed: 3, acc: 0, visible: true, scene: 'vawq', seed: 1 };
    const mcv = $('mca'), mctx = mcv.getContext('2d');
    const moff = document.createElement('canvas'); moff.width = MN; moff.height = MN;
    const moctx = moff.getContext('2d'), mimg = moctx.createImageData(MN, MN);
    const pen = document.createElement('canvas'); pen.width = MN; pen.height = MN;
    const pctx = pen.getContext('2d', { willReadFrequently: true });

    // a letter as pen strokes in its unit box (x right, y down); Q is a ring with a tail
    const SHAPES = {
      V: [[[0, 0], [0.5, 1], [1, 0]]],
      A: [[[0, 1], [0.5, 0], [1, 1]], [[0.22, 0.62], [0.78, 0.62]]],
      W: [[[0, 0], [0.25, 1], [0.5, 0.35], [0.75, 1], [1, 0]]],
    };
    function penLetter(L, x, y, h, w) {
      pctx.strokeStyle = '#000'; pctx.lineWidth = 2; pctx.lineJoin = pctx.lineCap = 'round';
      if (L === 'Q') {
        pctx.beginPath(); pctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, 2 * Math.PI); pctx.stroke();
        pctx.beginPath(); pctx.moveTo(x + 0.6 * w, y + 0.7 * h); pctx.lineTo(x + 1.02 * w, y + 1.08 * h); pctx.stroke();
        return;
      }
      SHAPES[L].forEach(pl => {
        pctx.beginPath();
        pl.forEach(([u, v], i) => (i ? pctx.lineTo : pctx.moveTo).call(pctx, x + u * w, y + v * h));
        pctx.stroke();
      });
    }
    function inkFromPen() {
      const d = pctx.getImageData(0, 0, MN, MN).data;
      for (let i = 0; i < MN * MN; i++) { const a = d[i * 4 + 3] / 255; if (a > 0) mca.state[i * LETTER_MODEL.channels] = Math.min(1, mca.state[i * LETTER_MODEL.channels] + a); }
    }
    // small seeded random numbers, so that "Shuffle" layouts can be revisited
    function rnd() { ms.seed = (ms.seed * 1103515245 + 12345) & 0x7fffffff; return ms.seed / 0x7fffffff; }
    function fits(boxes, x, y, w, h) {
      return boxes.every(([bx, by, bw, bh]) => x + w + 2 <= bx || bx + bw + 2 <= x || y + h + 2 <= by || by + bh + 2 <= y);
    }
    function scene() {
      mca.clear(); pctx.clearRect(0, 0, MN, MN);
      if (ms.scene === 'vawq') {
        // the test layout of section 5: four letters, four places, four sizes (18 to 39 cells tall, as drawn)
        penLetter('V', 6, 8, 16, 14); penLetter('A', 56, 4, 30, 24); penLetter('W', 8, 52, 20, 30); penLetter('Q', 58, 52, 34, 28);
        inkFromPen();
      } else if (ms.scene === 'shuffle') {
        // printed letters from the post's fonts, at random places and at 1 to 1.5 times their size
        const boxes = [], C = LETTER_MODEL.channels;
        for (let n = 0, tries = 0; n < 7 && tries < 400; tries++) {
          const L = Math.floor(rnd() * 26), f = Math.floor(rnd() * 24), k = 1 + 0.5 * rnd();
          const img = fontImage(L, f);
          let r0 = 28, r1 = -1, c0 = 28, c1 = -1;
          for (let yy = 0; yy < 28; yy++) for (let xx = 0; xx < 28; xx++) if (img[yy * 28 + xx] > 0.1) { r0 = Math.min(r0, yy); r1 = Math.max(r1, yy); c0 = Math.min(c0, xx); c1 = Math.max(c1, xx); }
          if (r1 < 0) continue;
          const h = Math.round((r1 - r0 + 1) * k), w = Math.round((c1 - c0 + 1) * k);
          const x = 1 + Math.floor(rnd() * (MN - w - 2)), y = 1 + Math.floor(rnd() * (MN - h - 2));
          if (!fits(boxes, x, y, w, h)) continue;
          boxes.push([x, y, w, h]); n++;
          for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {   // bilinear resample
            const sy = r0 + (yy + 0.5) / k - 0.5, sx = c0 + (xx + 0.5) / k - 0.5;
            const y0 = Math.max(0, Math.floor(sy)), x0 = Math.max(0, Math.floor(sx)), y1 = Math.min(27, y0 + 1), x1 = Math.min(27, x0 + 1);
            const fy = sy - y0, fx = sx - x0;
            const v = img[y0 * 28 + x0] * (1 - fy) * (1 - fx) + img[y0 * 28 + x1] * (1 - fy) * fx + img[y1 * 28 + x0] * fy * (1 - fx) + img[y1 * 28 + x1] * fy * fx;
            mca.state[((y + yy) * MN + x + xx) * C] = v;
          }
        }
      }
    }

    // drawing: the page's brush, as in Figure 1
    function mstroke(x0, y0, x1, y1) {
      pctx.clearRect(0, 0, MN, MN);
      pctx.strokeStyle = pctx.fillStyle = '#ff0000'; pctx.lineWidth = 2;
      pctx.beginPath(); pctx.moveTo(x0, y0); pctx.lineTo(x1, y1); pctx.stroke();
      pctx.beginPath(); pctx.arc(x1, y1, 1, 0, 2 * Math.PI); pctx.fill(); pctx.lineWidth = 1; pctx.stroke();
      const d = pctx.getImageData(0, 0, MN, MN).data, erase = ms.tool === 'rub';
      for (let y = 0; y < MN; y++) for (let x = 0; x < MN; x++) {
        const i = (y * MN + x) * 4, a = (d[i] / 255) * (d[i + 3] / 255);
        if (a > 0) mca.paint(y, x, a, erase);
      }
    }
    function mpos(e) {
      const r = mcv.getBoundingClientRect();
      return [Math.floor((e.clientX - r.left) / r.width * MN), Math.floor((e.clientY - r.top) / r.height * MN)];
    }
    let mdown = false, mlast = null;
    mcv.addEventListener('pointerdown', e => { mdown = true; mlast = mpos(e); mcv.setPointerCapture(e.pointerId); ms.scene = 'own'; mstroke(mlast[0], mlast[1], mlast[0], mlast[1]); });
    mcv.addEventListener('pointermove', e => {
      if (mdown) { const p = mpos(e); mstroke(mlast[0], mlast[1], p[0], p[1]); mlast = p; return; }
      const [x, y] = mpos(e), hit = lastPieces.find(p => x >= p.x0 - 1 && x <= p.x1 + 1 && y >= p.y0 - 1 && y <= p.y1 + 1);
      if (hit) showTip(e, '<b>' + (hit.letter || '?') + '</b> · ' + Math.round(hit.share * 100) + '% of its ' + hit.cells + ' cells agree<br>' + (hit.y1 - hit.y0 + 1) + ' cells tall, ' + (hit.x1 - hit.x0 + 1) + ' wide. These cells never exchange a number with any other letter.');
      else hideTip();
    });
    mcv.addEventListener('mouseleave', hideTip);
    const mend = () => { mdown = false; };
    mcv.addEventListener('pointerup', mend); mcv.addEventListener('pointercancel', mend);

    let lastPieces = [];
    function mdraw() {
      const s = mca.state, d = mimg.data, C = LETTER_MODEL.channels;
      for (let y = 0; y < MN; y++) for (let x = 0; x < MN; x++) {
        const o = (y * MN + x) * C, i = (y * MN + x) * 4, ink = s[o];
        let col = [255, 255, 255];
        if (ink > 0.1) {
          let base;
          if (ms.view === 'letter') { const a = mca.answer(y, x); base = a >= 0 ? COLORS[a] : [0, 0, 0]; }
          else {   // where the cell thinks it is inside its own letter's box, 0 at one edge, 1 at the other
            const A = ms.view === 'x' ? s[o + CH.L] : s[o + CH.U], B = ms.view === 'x' ? s[o + CH.R] : s[o + CH.D];
            const t = (A - 1) / Math.max(1e-6, (A - 1) + (B - 1));
            base = A + B > 2.5 ? ramp(0.08 + 0.92 * Math.max(0, Math.min(1, t))) : [215, 218, 222];
          }
          const a = Math.min(1, ink);
          col = base.map(v => Math.round(255 + (v - 255) * a));
        }
        d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = 255;
      }
      moctx.putImageData(mimg, 0, 0);
      mctx.imageSmoothingEnabled = false;
      mctx.drawImage(moff, 0, 0, MN * MS, MN * MS);
      lastPieces = mca.pieces(12);
      // the labels: read from the cells' own answers, piece by piece
      mctx.font = '700 15px ' + V('--sans');
      lastPieces.forEach(p => {
        const x = p.x0 * MS - 4, y = p.y0 * MS - 4, w = (p.x1 - p.x0 + 1) * MS + 8, h = (p.y1 - p.y0 + 1) * MS + 8;
        const c = p.letter && mca.steps > 20 ? rgb(COLORS[p.index]) : '#9aa0a6';
        mctx.setLineDash([4, 4]); mctx.strokeStyle = c; mctx.lineWidth = 1.5; mctx.strokeRect(x + 0.5, y + 0.5, w, h); mctx.setLineDash([]);
        const t = (p.letter && mca.steps > 20 ? p.letter + ' · ' + Math.round(p.share * 100) + '%' : '…');
        const tw = mctx.measureText(t).width + 12, ty = y > 22 ? y - 21 : y + h + 3;
        mctx.fillStyle = c; mctx.beginPath(); mctx.roundRect(x, ty, tw, 19, 5); mctx.fill();
        mctx.fillStyle = '#fff'; mctx.fillText(t, x + 6, ty + 14.5);
      });
      $('mhud').textContent = 'step ' + mca.steps + (mca.steps > 0 && mca.steps <= 20 ? ' · cells quiet' : '');
      const read = lastPieces.filter(p => p.letter && mca.steps > 20);
      $('mlist').innerHTML = !lastPieces.length ? '<div class="empty">Draw some capital letters anywhere on the sheet, at any size, with a gap between them.</div>' :
        lastPieces.slice().sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0).map(p => {
          const ok = p.letter && mca.steps > 20;
          return '<div class="row"><b style="background:' + (ok ? rgb(COLORS[p.index]) : '#c7cbd0') + '">' + (ok ? p.letter : '…') + '</b><span>' +
            (ok ? Math.round(p.share * 100) + '% of ' + p.cells + ' cells agree' : p.cells + ' cells, still finding their place') +
            '</span><i>' + (p.y1 - p.y0 + 1) + ' tall</i></div>';
        }).join('');
      $('mcount').textContent = lastPieces.length ? read.length + ' of ' + lastPieces.length + ' read' : '';
    }

    function msync() { playLabel($('mplay'), !ms.paused); }
    $('mplay').onclick = () => { ms.paused = !ms.paused; msync(); };
    $('mrestart').onclick = () => {
      if (ms.scene === 'own') { const C = LETTER_MODEL.channels; for (let i = 0; i < MN * MN; i++) for (let c = 1; c < C; c++) mca.state[i * C + c] = 0; mca.steps = 0; }
      else scene();
      ms.paused = false; msync();
    };
    $('mclear').onclick = () => { ms.scene = 'own'; mca.clear(); };
    $('mscene').querySelectorAll('button').forEach(b => b.onclick = () => {
      ms.scene = b.dataset.s; if (ms.scene === 'shuffle') ms.seed = (ms.seed * 7 + 13) & 0xffff || 1;
      scene(); ms.paused = false; msync();
    });
    $('mtool').querySelectorAll('button').forEach(b => b.onclick = () => {
      $('mtool').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); ms.tool = b.dataset.t;
    });
    $('mview').onchange = e => { ms.view = e.target.value; };
    if ('IntersectionObserver' in window) new IntersectionObserver(es => es.forEach(en => { ms.visible = en.isIntersecting; })).observe(mcv);
    function mframe() {
      if (!ms.paused && ms.visible) {
        ms.acc += ms.speed;
        const t0 = performance.now();
        while (ms.acc >= 1 && performance.now() - t0 < 14) { mca.step(); ms.acc -= 1; }
        if (ms.acc > 3) ms.acc = 0;
      }
      if (ms.visible) mdraw();
      requestAnimationFrame(mframe);
    }
    scene(); msync();
    requestAnimationFrame(mframe);
  }

})();
