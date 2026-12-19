/* The letter automaton, run in plain JavaScript from its non-zero weights (models/model-data.js).
 *
 * One step, at every ink cell (image value > 0.1), exactly as the TensorFlow.js graph in models/model-graph.js computes it:
 *   h1 = ReLU(3x3 conv of the 74-channel state, zero padded + b1)      320 units
 *   h2 = ReLU(h1 W2 + b2)                                              320 units
 *   s[1:] += h2 W3 + b3 + noise                                        73 channels; channel 0 (the ink) never changes
 * Cells without ink are not updated. Every ink cell updates every step (the page feeds an update share of 1.0).
 */
(function () {
  'use strict';
  const M = window.LETTER_MODEL;
  const C = M.channels, H1 = M.hidden1, H2 = M.hidden2;
  const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const CH = { U: 1, D: 2, L: 3, R: 4, LR: 5, UR: 6, AGE: 7, BIT0: 8, OUT0: 48 };

  // flatten the sparse lists into typed arrays: [start, end) per unit
  function pack(lists, idxOf) {
    const start = new Int32Array(lists.length + 1);
    let n = 0;
    lists.forEach((l, i) => { start[i] = n; n += l.length; });
    start[lists.length] = n;
    const idx = new Int32Array(n), w = new Float32Array(n);
    let k = 0;
    lists.forEach(l => l.forEach(t => { idx[k] = idxOf(t); w[k] = t[t.length - 1]; k++; }));
    return { start, idx, w };
  }
  const P1 = pack(M.l1, t => t[0] * C + t[1]);   // tap * C + channel
  const P2 = pack(M.l2, t => t[0]);
  const P3 = pack(M.l3, t => t[0]);
  const B1 = Float32Array.from(M.b1), B2 = Float32Array.from(M.b2), B3 = Float32Array.from(M.b3);
  const OUT = M.outputs;

  function gauss() {   // Box-Muller
    let u = 0, v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  class LetterCA {
    constructor(size) {
      this.N = size;
      this.state = new Float32Array(size * size * C);
      this.next = new Float32Array(size * size * C);
      this.patch = new Float32Array(9 * C);
      this.h1 = new Float32Array(H1);
      this.h2 = new Float32Array(H2);
      this.noise = 0.02;
      this.steps = 0;
    }
    clear() { this.state.fill(0); this.steps = 0; }
    ink(y, x) { return this.state[(y * this.N + x) * C]; }
    cell(y, x) { const o = (y * this.N + x) * C; return this.state.subarray(o, o + C); }

    // place a grey image (Float32Array h*w, values 0..1) centred in the grid, all other channels zero
    load(img, h, w) {
      this.clear();
      const N = this.N, oy = Math.floor((N - h) / 2), ox = Math.floor((N - w) / 2);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const gy = y + oy, gx = x + ox;
        if (gy < 0 || gx < 0 || gy >= N || gx >= N) continue;
        this.state[(gy * N + gx) * C] = img[y * w + x];
      }
    }

    // the page's brush: s <- s(1 - a) + [a, 0, ...]   (erase: s <- s(1 - a), then dead cells forget)
    paint(y, x, a, erase) {
      const N = this.N;
      if (y < 0 || x < 0 || y >= N || x >= N || a <= 0) return;
      const o = (y * N + x) * C, s = this.state;
      for (let c = 0; c < C; c++) s[o + c] *= (1 - a);
      if (!erase) s[o] += a;
      else if (s[o] <= 0.1) for (let c = 1; c < C; c++) s[o + c] = 0;
    }

    // hidden activations of one cell, for the inspector (does not change the state)
    hidden(y, x) {
      this._gather(y, x);
      this._layers();
      return { h1: Float32Array.from(this.h1), h2: Float32Array.from(this.h2) };
    }
    _gather(y, x) {
      const N = this.N, s = this.state, p = this.patch;
      for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) {
        const yy = y + dy - 1, xx = x + dx - 1, base = (dy * 3 + dx) * C;
        if (yy < 0 || xx < 0 || yy >= N || xx >= N) { p.fill(0, base, base + C); continue; }
        const o = (yy * N + xx) * C;
        for (let c = 0; c < C; c++) p[base + c] = s[o + c];
      }
    }
    _layers() {
      const p = this.patch, h1 = this.h1, h2 = this.h2;
      for (let u = 0; u < H1; u++) {
        let a = B1[u];
        for (let k = P1.start[u]; k < P1.start[u + 1]; k++) a += P1.w[k] * p[P1.idx[k]];
        h1[u] = a > 0 ? a : 0;
      }
      for (let u = 0; u < H2; u++) {
        let a = B2[u];
        for (let k = P2.start[u]; k < P2.start[u + 1]; k++) a += P2.w[k] * h1[P2.idx[k]];
        h2[u] = a > 0 ? a : 0;
      }
    }

    step() {
      const N = this.N, s = this.state, nx = this.next;
      nx.set(s);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const o = (y * N + x) * C;
        if (!(s[o] > 0.1)) continue;
        this._gather(y, x);
        this._layers();
        const h2 = this.h2;
        for (let j = 0; j < OUT; j++) {
          let a = B3[j];
          for (let k = P3.start[j]; k < P3.start[j + 1]; k++) a += P3.w[k] * h2[P3.idx[k]];
          if (this.noise) a += this.noise * gauss();
          nx[o + 1 + j] = s[o + 1 + j] + a;
        }
      }
      this.state = nx; this.next = s;
      this.steps++;
    }

    // the letter a cell shows: arg-max score if it beats 0.3 (as in the page), else -1 (black, undecided)
    answer(y, x) {
      const o = (y * this.N + x) * C, s = this.state;
      if (!(s[o] > 0.1)) return -2;
      let best = 0, bv = -Infinity;
      for (let l = 0; l < 26; l++) { const v = s[o + CH.OUT0 + l]; if (v > bv) { bv = v; best = l; } }
      return bv > 0.3 ? best : -1;
    }
    // majority letter of the ink cells and the share of ink cells that show it
    verdict() {
      const N = this.N, votes = new Array(26).fill(0);
      let live = 0;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const a = this.answer(y, x);
        if (a === -2) continue;
        live++;
        if (a >= 0) votes[a]++;
      }
      let best = 0;
      for (let l = 1; l < 26; l++) if (votes[l] > votes[best]) best = l;
      return { live, letter: live && votes[best] ? LETTERS[best] : null, index: best, share: live ? votes[best] / live : 0 };
    }
    // the same vote, taken separately inside every connected piece of ink (8-connected, as a 3 x 3 neighbourhood
    // sees it). This only reads the cells' answers; nothing here is fed back into the automaton.
    pieces(minCells) {
      const N = this.N, s = this.state, lab = this._lab || (this._lab = new Int32Array(N * N));
      lab.fill(-1);
      const out = [], stack = [];
      for (let i = 0; i < N * N; i++) {
        if (lab[i] >= 0 || !(s[i * C] > 0.1)) continue;
        const id = out.length, votes = new Array(26).fill(0);
        let n = 0, y0 = N, y1 = 0, x0 = N, x1 = 0;
        lab[i] = id; stack.push(i);
        while (stack.length) {
          const j = stack.pop(), y = (j / N) | 0, x = j - y * N;
          n++; if (y < y0) y0 = y; if (y > y1) y1 = y; if (x < x0) x0 = x; if (x > x1) x1 = x;
          const a = this.answer(y, x); if (a >= 0) votes[a]++;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const yy = y + dy, xx = x + dx;
            if (yy < 0 || xx < 0 || yy >= N || xx >= N) continue;
            const k = yy * N + xx;
            if (lab[k] < 0 && s[k * C] > 0.1) { lab[k] = id; stack.push(k); }
          }
        }
        let best = 0;
        for (let l = 1; l < 26; l++) if (votes[l] > votes[best]) best = l;
        out.push({ cells: n, y0, y1, x0, x1, index: best, letter: votes[best] ? LETTERS[best] : null, share: votes[best] / n });
      }
      return out.filter(p => p.cells >= (minCells || 1));
    }
  }

  // colours: the same palette as the interactive page
  function hsl2rgb(h, sat, l) {
    const f = n => { const k = (n + h / 30) % 12; const a = sat * Math.min(l, 1 - l);
      return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
    return [f(0), f(8), f(4)];
  }
  const COLORS = [];
  for (let i = 0; i < 26; i++) COLORS.push(hsl2rgb((i * 360 / 26 * 7) % 360, 0.85, [0.42, 0.6, 0.5][i % 3]));

  window.LetterCA = LetterCA;
  window.LetterCA.LETTERS = LETTERS;
  window.LetterCA.CH = CH;
  window.LetterCA.COLORS = COLORS;
})();
