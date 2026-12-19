<div align="center">

# Scale-Free Letter Recognition: Every Pixel Is a Tiny Neural Network, No Global View, No Training
### Cellular Weight-Space Programming

**Arash Moaddel**

[🌐 **Online demo**](https://cellular-wsp-letter-recognition.onrender.com) &nbsp;·&nbsp;
[📄 **Article**](https://comp-minds-research.onrender.com/letters/letters.html) &nbsp;·&nbsp;
[🧠 **Network view**](https://cellular-wsp-letter-recognition.onrender.com/viz/) &nbsp;·&nbsp;
[📝 **Citation**](#-citation)

</div>

---

Letter recognition is treated here as a problem of distributed agency. Each ink pixel is a cell that runs the same small neural network and sees only its 3 × 3 neighbourhood. No cell sees the whole letter and nothing sees the whole sheet, yet the cells of a letter come to agree on what it is. Because the computation is local, recognition is scale-free: any number of letters, anywhere on a sheet, are read at once, each by its own cells, with no weight changed. The network was not trained. An AI agent (Claude Fable 5.2, in Claude Code) programmed its weights directly in weight space: of **339,593 numbers**, **2,723 are non-zero**, and each belongs to a named line of a short program: work out where you are, tell the whole letter what you see, then vote. Everything in this repository runs in the browser, computed from those weights.

<p align="center"><img src="assets/letters-network-tour.gif" width="100%" alt="Tour of the 3D network view: one cell's network, unit by unit, while a letter is read"><br>
<sub><b>Inside one cell.</b> The 3D network view: every unit and weight of the cell's rule, animated while the letter A is read. <a href="assets/letters-network-tour.mp4">MP4</a></sub></p>

## ✨ Key results

| | |
|---|---|
| 🔢 **Size** | **2,723** non-zero numbers of 339,593 (74 channels, two hidden layers of 320 units) |
| 🔤 **Printed letters** | **525 / 546** (96.2%) in the 21 design fonts and **62 / 78** (79.5%) in three held-out fonts, after 300 steps; within a letter, 99.6% of cells agree on average |
| ✍️ **Pen-drawn letters** | **93.3%** of unseen generated pen-drawn letters (58.7% with votes counted on fonts only); the author's 13 drawings from 7 to 13 correct (not an independent test) |
| 🧩 **Many letters at once** | **47 / 48** pen-drawn letters and **69 / 72** printed letters read correctly on random sheets; with noise off, every number of every cell is bit-identical to reading each letter alone |
| 📏 **Large letters** | letters 46 to 50 cells tall agree at 96%, after one constant (how far a feature bit reaches) was set to 100 cells |
| ⏱️ **Agent time** | the first working version took **69 minutes** |

No gradient was computed and no loss was minimised: the structure of the program, and the form of every weight, was written by construction. Two things were taken from images: the choice of the 40 features, and the 26 × 40 voting table with its 26 offsets (1,066 numbers in all), counted from 546 printed and 7,800 generated letters.

## 🕹️ Demos

| | Page | What it does |
|---|---|---|
| 🧠 | [`viz/`](viz/) | **Inside one cell, in 3D.** The cell's network drawn from its weights (input, 3 × 3 gather, two hidden layers, outputs and residual update), each unit labelled with the program line it belongs to, beside a letter being read. Orbit, zoom, click a node for a plain-language explanation. |
| 🔤 | [`letters/`](letters/) | **Read a letter.** Pick a letter in one of 24 fonts or a hand-drawn example, or draw your own block capital, and watch the cells agree. Inspect any cell (its position, the 40 feature bits it has received, its 26 letter scores) or paint one register over the whole letter. |
| 🧩 | [`many-letters/`](many-letters/) | **Many letters at once.** The same weights on a 96 × 96 sheet: four pen-drawn letters in four corners, up to seven printed letters at random places and sizes, or your own capitals anywhere, each read by its own cells. |

`index.html` is a hub page that links to all three.

## 🚀 Run locally

No build step and no dependencies: the pages are static files (the 3D view loads three.js from jsDelivr). Serve the folder and open the hub:

```bash
python3 -m http.server 8000   # then open http://localhost:8000
```

## 📁 Repository layout

```
.
├── index.html               hub page: links to the three demos
├── js/
│   ├── automaton.js         the automaton's step in plain JavaScript, from its non-zero weights (window.LetterCA)
│   ├── blog.js              the two live demos: the letter reader with its cell inspector, and the many-letter sheet
│   └── samples-data.js      the font sprite (26 letters × 24 fonts), the 40 feature definitions, the hand-drawn examples
├── models/
│   ├── model-data.js        the letter automaton: 2,723 non-zero numbers of 339,593
│   └── model-graph.js       the letter automaton as a full graph model (every tensor), for the 3D view
├── letters/index.html       demo: read a letter
├── many-letters/index.html  demo: many letters on one sheet
├── viz/index.html           the 3D network view (three.js)
└── assets/                  the hub's network-view image, favicon
```

## 👥 Author

- **Arash Moaddel**, PhD

The weights, the program and the demos were produced by **Claude Fable 5.2** (Anthropic), working as a coding agent in Claude Code, which programmed the weight space directly.

## 📝 Citation

If you use this work, please cite:

```bibtex
@misc{moaddel2026letters,
  title  = {{Scale-Free Letter Recognition: Every Pixel Is a Tiny Neural Network, No Global View, No Training}},
  author = {Moaddel, Arash},
  year   = {2026},
  month  = dec,
  note   = {Article, ibiLAB, Copenhagen},
  url    = {https://comp-minds-research.onrender.com/letters/letters.html}
}
```

## 🙏 Acknowledgements

The 3D view uses [three.js](https://threejs.org/).
