<div align="center">
  <img src="docs/assets/hero-banner.svg" alt="Signy — Real-time Austrian Sign Language (ÖGS) translation in the browser" width="100%" />
  <p>
    <a href="https://2628-45bhif-syp.github.io/signy/"><strong>Launch Live App</strong></a> ·
    <a href="#why-signy">Why Signy</a> ·
    <a href="#architecture">Architecture</a> ·
    <a href="#frame-budget">Frame Budget</a> ·
    <a href="#live-app">Live App</a> ·
    <a href="#quickstart">Quickstart</a> ·
    <a href="#documentation">Docs</a>
  </p>
</div>

---

## Why Signy

Tapping out messages on a phone crawls at **~35 WPM**; natural signing runs at **120–150 WPM**. For deaf signers in Austria, **Austrian Sign Language (ÖGS)** is a primary language with its own grammar — not signed German text.

Hand-only gesture recognition misses half the meaning because **ÖGS grammar lives on the face**:

| Facial Cue | Grammar | Example (Same Hand Signs) |
| :--- | :--- | :--- |
| Neutral brows, steady head | Statement | *"Du kommst mit."* |
| Raised eyebrows | Decision question | *"Kommst du mit?"* |
| Lateral head shake | Negation | *"Du kommst nicht mit."* |

**Signy** is a **100% client-side offline PWA** that tracks hands, facial expressions, and upper-body pose simultaneously in the browser — zero cloud video uploads, DSGVO-safe by design, with **Counter** (mounted) and **Partner** (handheld) layouts so both hands stay free to sign.

---

## Architecture

<div align="center">
  <img src="docs/assets/architecture.svg" alt="Signy client-side pipeline architecture" width="100%" />
</div>

- **Parallel MediaPipe Tracking:** Dedicated Web Workers run hand, face (478 landmarks + 52 blendshapes), and pose detection off the main thread using local WASM and `.task` assets.
- **Segmentation & Synthesis:** Gesture Activity Detection (GAD) buffers signs until a `~0.8 s` hand-rest pause, then pairs glosses with facial grammar under constrained decoding (`temp <= 0.2`) for text output and Web Speech TTS.
- **Two-Way Dialog:** A hearing partner speaks into the microphone and Web Speech STT transcribes responses back into the shared conversation view.

---

## Frame Budget

<div align="center">
  <img src="docs/assets/frame-budget.svg" alt="Signy 33 ms frame budget at 30 FPS" width="100%" />
</div>

Signy targets **~26 ms per frame** inside a **33 ms (30 FPS)** ceiling across capture (`~2 ms`), MediaPipe tracking (`~13 ms`), landmark filtering (`~1 ms`), inference (`~4 ms`), and UI rendering (`~6 ms`), leaving `~7 ms` thermal headroom. Downstream pruning cuts raw landmarks by ~87% down to 42 hand points, 12 pose points, and 52 facial blendshapes (see [`docs/sys-spec.md`](docs/sys-spec.md)).

---

## Live App

> **Try Signy live in your browser (HTTPS):** **[https://2628-45bhif-syp.github.io/signy/](https://2628-45bhif-syp.github.io/signy/)**  
> Auto-deployed from verified `main` releases via GitHub Pages for real desktop and mobile WebRTC camera testing.

<div align="center">
  <img src="docs/assets/demo-tracking.gif" alt="Signy live 3-worker MediaPipe tracking overlay" width="520" />
  <br />
  <sub>Live MediaPipe Web Worker overlay capturing face contours, upper-body pose, and left/right hand landmarks.</sub>
</div>

<br />

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/screenshot-translator.png" alt="Signy Translator view" width="100%" />
      <br />
      <sub><strong>Translator</strong> — WebRTC camera feed, compute delegate badge, skeleton toggle, and coordinate readouts.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/screenshot-library.png" alt="Signy ÖGS Sign Library view" width="100%" />
      <br />
      <sub><strong>Sign Library</strong> — Offline ÖGS reference videos with CC BY-SA 4.0 attribution.</sub>
    </td>
  </tr>
</table>

---

## Quickstart

**Prerequisites:** Node.js `>= 18`, npm `>= 9`.

```bash
git clone https://github.com/2628-45bhif-syp/signy.git
cd signy/frontend
npm ci
npm run dev
```

| Command | Description |
| :--- | :--- |
| `npm run dev` | Copy local MediaPipe WASM (`predev`) and start Vite dev server |
| `npm run lint` | Run ESLint across `src/` |
| `npm test` | Run Vitest unit and component tests |
| `npm run build` | Type-check (`tsc -b`) and build production bundle (`dist/`) |
| `npm run test:smoke` | Verify required `dist/` assets and boot built app in headless Chromium |

---

## Documentation

- [`docs/sys-spec.md`](docs/sys-spec.md) — System specification, 33 ms frame budget, and architecture
- [`docs/backlog.md`](docs/backlog.md) — Living Epics, User Stories, and Task breakdown
- [`docs/branching-strat.md`](docs/branching-strat.md) — Git-Flow branching model and CI quality gates
- [`docs/project-proposal.md`](docs/project-proposal.md) — Project scope, ergonomic modes, and fallback strategy
- [`frontend/README.md`](frontend/README.md) — Frontend tracking modules and local assets
- [`pitch/pitch.html`](pitch/pitch.html) — Reveal.js pitch deck (`./pitch/start-presentation.sh`)

---

## Attribution

ÖGS reference videos listed in [`frontend/public/signs/signs.json`](frontend/public/signs/signs.json) are sourced from **equalizent ST GmbH / Ausstellung Hands Up** via [Kulturpool](https://kulturpool.at/) under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

SYP4 project at **HTL Leonding**.
