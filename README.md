<div align="center">
  <img src="docs/assets/hero-banner.svg" alt="Signy — Real-time Austrian Sign Language (ÖGS) browser translator" width="100%" />
  <br />
  <p>
    <a href="https://2628-45bhif-syp.github.io/signy/"><strong>Launch Live App</strong></a> ·
    <a href="#live-demo"><strong>Live Demo</strong></a> ·
    <a href="#honest-status-whats-live-vs-whats-next"><strong>Project Status</strong></a> ·
    <a href="#benchmarks-no-cherry-picking"><strong>Benchmarks</strong></a> ·
    <a href="#architecture"><strong>Architecture</strong></a> ·
    <a href="#quickstart"><strong>Quickstart</strong></a> ·
    <a href="#documentation"><strong>Docs</strong></a>
  </p>
</div>

---

## Why Signy Exists

Tapping out sentences in a notes app crawls at **~35 WPM**. Natural signing runs at **120–150 WPM** — and for Austria's ~10,000–15,000 deaf signers, **Austrian Sign Language (ÖGS)** is their native language, not German text.

Existing sign-recognition demos miss half the language because they only watch hands:

| Same Hands (`[DU] [MITKOMMEN]`) | Non-Manual Facial Cue | Meaning in ÖGS → German |
| :--- | :--- | :--- |
| Neutral expression | Neutral brows, steady head | *"Du kommst mit."* *(Statement)* |
| Raised eyebrows | `browInnerUp` / `browOuterUp` | *"Kommst du mit?"* *(Question — flips syntax)* |
| Head shake | Lateral yaw oscillation | *"Du kommst **nicht** mit."* *(Negation — no hand sign for "not")* |

**Signy** tracks **hands, face (478 landmarks + 52 blendshapes), and upper-body pose simultaneously** inside a **100% client-side offline PWA** — zero backend, zero cloud video uploads, DSGVO-safe by architecture.

---

## Live Demo

> **Try Signy live in your browser (HTTPS):** **[https://2628-45bhif-syp.github.io/signy/](https://2628-45bhif-syp.github.io/signy/)**  
> Auto-deployed from verified `main` releases via GitHub Pages for real desktop and mobile WebRTC camera testing.

Every frame below comes from the **actual Signy React frontend** running locally in Chromium against a real ÖGS sign video (*"Rettung"*), with all three MediaPipe Web Workers detecting landmarks and updating live coordinates in real time:

<div align="center">
  <img src="docs/assets/demo-tracking.gif" alt="Signy live 3-worker MediaPipe tracking on ÖGS sign Rettung" width="560" />
  <br />
  <sub>Real app capture · <code>15655.mp4</code> ("Rettung") · Cyan = face contours · Lime = pose · Pink = left hand · Orange = right hand</sub>
</div>

<br />

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/screenshot-translator.png" alt="Signy Translator view with live skeleton overlay and head/hand coordinates" width="100%" />
      <br />
      <sub><strong>Translator View</strong> — Live WebRTC feed, delegate badge (<code>CPU</code>/<code>GPU</code>), skeleton toggle, and inverted-Y Head/Left/Right readouts.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/screenshot-library.png" alt="Signy ÖGS Sign Library view with 33 categorized reference signs" width="100%" />
      <br />
      <sub><strong>ÖGS Sign Library</strong> — 33 offline reference videos across 5 categories with CC BY-SA 4.0 creator attribution.</sub>
    </td>
  </tr>
</table>

<details>
<summary><strong>Under the hood of the live overlay & coordinate readout</strong></summary>

- **Batched Canvas2D (`frontend/src/tracking/drawFrame.ts`)**: Renders `#38bdf8` face contours, `#a3e635` pose connectors, `#f472b6` left hand, and `#fb923c` right hand into single batched Canvas2D paths on a `desynchronized` 2D context (`4.4×` faster than MediaPipe `DrawingUtils` / `Path2D`).
- **Inverted-Y Coordinates (`frontend/src/tracking/hands.ts`)**: Raw MediaPipe `y` grows downward; `HandCoordinates.tsx` reports `1 - rawY` for nose tip (`Head`) and wrist (`Left hand` / `Right hand`) so moving upward increases `y`, or displays `Not detected` immediately when occluded.
- **No Cloud Dependency**: Every `.task` model (`hand_landmarker.task` 7.8 MB, `face_landmarker.task` 3.8 MB, `pose_landmarker_lite.task` 5.8 MB, fallback `holistic_landmarker.task` 13.7 MB) and WASM binary is bundled locally in `frontend/public/`.

</details>

---

## Honest Status: What's Live vs. What's Next

No vaporware claims. Here is exactly what runs in `dev` right now and what is actively under construction:

| Capability | Status | Reality Check |
| :--- | :---: | :--- |
| **Offline PWA & Zero-Upload Camera** | ✅ **Live** | WebRTC `640×480 @ 30 FPS` stream (`useCamera.ts`), local WASM + models, zero external network calls. |
| **3-Worker Parallel MediaPipe Pipeline** | ✅ **Live** | `HandLandmarker` + `FaceLandmarker` (52 blendshapes) + `PoseLandmarkerLite` run off main thread via `ImageBitmap`, with `HolisticLandmarker` fallback. |
| **Device-Aware Delegate Selection** | ✅ **Live** | Auto-routes Intel iGPUs (`Iris`/`UHD`/`Arc`) & software renderers to WASM SIMD CPU; discrete/mobile GPUs to WebGL (`?delegate=cpu\|gpu` override). |
| **Live Head & Hand Coordinate Readout** | ✅ **Live** | Real-time `x`/`y` (`1 - rawY`) readout for `Head`, `Left hand`, and `Right hand` with clean `"Not detected"` handling. |
| **33-Sign ÖGS Reference Library** | ✅ **Live** | Browsable JSON manifest (`signs.json`) across *Fragen, Personen, Kommunikation, Alltag, Notfall* with CC BY-SA 4.0 credits. |
| **Facial Expression & Tone Panel (`#26`, `#4`)** | 🚧 **Next** | 3 grammar states (`statement`, `question`, `negation`) + 3 affective tones (`neutral`, `positive`, `urgent`) in `< 0.5 ms` JS; split into 6 tasks (`#32`, `#33`, `#36`–`#39`). |
| **ÖGS Dataset & Core Sign Model (`#11`, `#10`)** | 🚧 **Next** | 5 team signers × 50 signs × 10 takes = **2,500 clips → 10,000+ augmented samples**; **30–50 core/emergency signs** (*Hilfe, Schmerz, Arzt, Allergie...*). |
| **GAD Pause Segmentation (`#3`, `#2`)** | 🚧 **Next** | Temporal gloss buffer + `~0.8 s` hand-rest pause trigger so signers never tap a button between sentences. |
| **Constrained German Synthesis (`#5`)** | 🚧 **Next** | Compact NLP synthesis (`temperature ≤ 0.2`) combining gloss order + facial grammar with strict anti-hallucination constraints. |
| **Two-Way Speech & Ergonomics (`#6`–`#9`)** | 🚧 **Next** | Web Speech TTS (mute toggle) + partner mic STT chat + **Counter** (stand) and **Partner** (handheld) layouts. |

<details>
<summary><strong>Active Backlog Epics & Tasks (from docs/backlog.md)</strong></summary>

- **Epic `#27` — Facial Expression & Non-Manual Grammar**: Story `#26` (6 tasks: `#32` blendshape scorer, `#36` 2D yaw head-shake detector, `#37` hysteresis classifier, `#38` `useFacialExpression` hook, `#33` live UI panel, `#39` `LiveCamera` integration) + Story `#4` (`#34`, `#35`).
- **Epic `#28` — ÖGS Dataset & Sign Recognition Pipeline**: Story `#11` (2,500 clips → >10k augmented), Story `#10` (30–50 core/emergency signs, `#23`), Story `#2` (gloss buffer & live display, `#21`, `#22`), Story `#3` (~0.8 s GAD pause detection).
- **Epic `#29` — German Sentence Synthesis & Two-Way Communication**: Story `#5` (`temp ≤ 0.2` synthesis), Story `#6` (TTS), Story `#7` (mic STT chat).
- **Epic `#30` — Ergonomic Modes**: Story `#8` (Counter mode), Story `#9` (Partner mode).
- **Epic `#31` — ÖGS Learning & Reference**: Story `#17` (33-sign library — **Done**), Story `#12` (interactive sign trainer).

</details>

---

## Benchmarks (No Cherry-Picking)

Measured on **Intel Core i5-12500H / Iris Xe iGPU** in headless Chromium (`640×480` sign fixture `12887.mp4`, 60 measured frames after 5 warm-up frames, **zero landmark pruning**):

<div align="center">
  <img src="docs/assets/perf-benchmark.svg" alt="Signy benchmark chart comparing 97.9 ms monolithic before vs 46.3 ms 3-worker parallel after and 0.09 ms main-thread block" width="100%" />
</div>

| Metric | Before (Monolithic Main Thread) | After (3 Parallel Workers) | Delta |
| :--- | :--- | :--- | :--- |
| **Total Frame Time** | `97.9 ms` (~10.2 FPS) | **`46.3 ms`** (~21.6 FPS) | **-52.7% latency (2.1× faster)** |
| **Main-Thread UI Block** | `~97.9 ms` (blocks React/UI) | **`0.09 ms`** (coords + Canvas2D) | **UI stays locked & responsive** |
| **Canvas2D Skeleton Draw** | MediaPipe `DrawingUtils` | **Batched paths + desync 2D** | **4.4× faster** |
| **Handedness Parity** | Baseline `HolisticLandmarker` | **29 / 29 frames matched** | **100% parity** (`< 0.15` norm dist) |

> **Engineering realtalk — the remaining `+13.3 ms` gap:**  
> We haven't crossed the **`33.0 ms` (30 FPS)** full-inference mark on Intel iGPU yet. On Alder Lake Iris Xe, WebGL2 `glFinish`/`readPixels` sync stalls actually run slower (~108 ms Holistic GPU) than single-threaded WASM SIMD XNNPACK CPU (~46–47 ms parallel), so `delegateSelector.ts` intentionally chooses CPU there while keeping GPU active on discrete and mobile GPUs.  
> **App-side processing (`Stage 2 + 3`) already takes `< 0.2 ms` (`p95`)**; closing the final `+13 ms` inference gap comes next via downstream landmark pruning (`#14`), adaptive cadence, and discrete/mobile GPU validation.

<details>
<summary><strong>Reproduce the Chromium benchmark yourself</strong></summary>

```bash
cd frontend
npm run test:perf
```

To force a delegate manually in the live app for side-by-side testing, append `?delegate=cpu` or `?delegate=gpu` to the dev URL.

</details>

---

## Architecture

Everything on the left runs **today in your browser** with zero network requests; everything on the right plugs cleanly onto the `TrackingFrame` stream next:

<div align="center">
  <img src="docs/assets/architecture.svg" alt="Signy client-side architecture diagram showing live 3-worker MediaPipe tracking and upcoming GAD, facial grammar, NLP, and TTS/STT stages" width="100%" />
</div>

<details>
<summary><strong>Key modules & data contract (frontend/src/tracking/)</strong></summary>

| File | Responsibility |
| :--- | :--- |
| `createTracker.ts` | Entry point: selects 3-worker parallel tracker when `Worker` + `createImageBitmap` exist, falling back to monolithic `HolisticLandmarker`. |
| `parallelTracker.ts` | Spawns 3 `ModalityWorkerClient` instances, dispatches 3 transferred `ImageBitmap`s concurrently per frame, merges into `TrackingFrame`. |
| `modalityWorker.ts` | Dedicated Web Worker hosting `HandLandmarker`, `FaceLandmarker` (with 52 blendshapes), or `PoseLandmarkerLite`. |
| `delegateSelector.ts` | Detects WebGL2 unmasked renderer; routes slow Intel/software renderers to WASM SIMD CPU and discrete/mobile GPUs to WebGL, with `?delegate=` override. |
| `drawFrame.ts` | Batched Canvas2D rendering on a cached `desynchronized` context (`#38bdf8` face, `#a3e635` pose, `#f472b6` left hand, `#fb923c` right hand). |
| `pipeline.perf.test.ts` | Real Chromium Playwright benchmark (`npm run test:perf`) timing Stage 1 (inference), Stage 2 (mapping/coords), Stage 3 (Canvas2D draw) + 29/29 handedness check. |

</details>

---

## Quickstart

**Prerequisites:** Node.js `>= 18`, npm `>= 9`.

```bash
git clone https://github.com/2628-45bhif-syp/signy.git
cd signy/frontend
npm install
npm run dev
```

`predev` and `prebuild` automatically copy MediaPipe WASM binaries to `frontend/public/mediapipe/wasm/` via `npm run copy-wasm`.

### Available Scripts (`frontend/package.json`)

| Command | What It Runs |
| :--- | :--- |
| `npm run dev` | Copies MediaPipe WASM (`predev`) and starts Vite dev server |
| `npm test` | Runs Vitest unit & component suite (jsdom, 13 test files / 50 tests) |
| `npm run test:perf` | Runs real headless Playwright Chromium 60-frame MediaPipe benchmark |
| `npm run build` | Type-checks with `tsc -b` and builds production bundle (`dist/`) |
| `npm run preview` | Serves production `dist/` bundle locally |

<details>
<summary><strong>Run the Reveal.js pitch presentation</strong></summary>

```bash
./pitch/start-presentation.sh
# or manually:
python3 -m http.server 8080
```

Open `http://localhost:8080/pitch/pitch.html`.

</details>

---

## Documentation

| Document | Contents |
| :--- | :--- |
| [System Specification (`docs/sys-spec.md`)](docs/sys-spec.md) | Functional & non-functional requirements, pruning spec, data models, milestones |
| [Product Backlog (`docs/backlog.md`)](docs/backlog.md) | 3-tier Epic → User Story → Task hierarchy (`#26`–`#39`, priorities & effort) |
| [Branching Strategy (`docs/branching-strat.md`)](docs/branching-strat.md) | Git-Flow rules (`main`, `dev`, `<type>/<issue>-<slug>`, release tags, branch retention) |
| [Project Proposal (`docs/project-proposal.md`)](docs/project-proposal.md) | SYP4 diploma project pitch, ergonomics, kill-list fallback plan |
| [Sprints (`docs/sprints.md`)](docs/sprints.md) | Sprint breakdown & task ownership links |
| [Tracking Spec (`openspec/specs/landmark-tracking/spec.md`)](openspec/specs/landmark-tracking/spec.md) | Formal behavioral & 33 ms performance requirements |
| [Frontend Guide (`frontend/README.md`)](frontend/README.md) | Frontend architecture & local asset details |
| [Pitch Deck (`pitch/pitch.html`)](pitch/pitch.html) | Interactive Reveal.js project slides |

---

## Attribution & Context

- **ÖGS Reference Videos (`frontend/public/signs/`):** 33 signs sourced from **equalizent ST GmbH / Ausstellung Hands Up** via [Kulturpool](https://kulturpool.at/) under **[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)** (exact source URLs & credits in [`frontend/public/signs/signs.json`](frontend/public/signs/signs.json)).
- **Team & Scope:** 5-person SYP4 diploma project at **HTL Leonding** (September 2026 – Spring 2028).
