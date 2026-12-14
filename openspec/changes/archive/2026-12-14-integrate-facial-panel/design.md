# Design

## Context

See [proposal.md](proposal.md) for motivation. `LiveCamera.tsx` currently renders `.camera-card` followed by `<HandCoordinates frame={lastFrame} />` inside a React fragment (parent `.app-main` is a flex column with vertical gaps). `FacialExpressionPanel.tsx` and its responsive dark-glass CSS (`.facial-expression-panel`) are already present on `dev` (#33), and `useFacialExpression(lastFrame)` is merged on `dev` (#38).

## Goals / Non-Goals

**Goals:**
- Render `<FacialExpressionPanel state={facialExpression} />` directly below `<HandCoordinates frame={lastFrame} />` in `LiveCamera.tsx`, driven by `useFacialExpression(lastFrame)`.
- Keep facial expression tracking active when the skeleton overlay toggle is turned off (`drawSkeleton: false` only suppresses canvas drawing, not `lastFrame` updates).
- Verify live detection, face-loss `"Not detected"` fallback, and skeleton-hidden continuity in `LiveCamera.test.tsx`.
- Measure `createFacialStateClassifier().update(frame)` inside `pipeline.perf.test.ts` (`t1..t2` `mapping` stage) and verify `appProcessing.p95 < 33 ms`.

**Non-Goals:**
- Changing the visual design or CSS of `FacialExpressionPanel` (already completed in #33).
- Emitting `GrammarContext` to sentence translation buffers (scoped to Story #4, tasks #34 and #35).
- Adding a separate camera/tracking enable toggle beyond existing camera error and skeleton visibility controls.

## Decisions

### D1: Call `useFacialExpression(lastFrame)` unconditionally before early returns in `LiveCamera`
- **Choice:** Invoke `const facialExpression = useFacialExpression(lastFrame);` directly after `useTracker(...)` (before the `if (cameraError)` early return) to obey React's Rules of Hooks, and render `<FacialExpressionPanel state={facialExpression} />` immediately after `<HandCoordinates frame={lastFrame} />`.
- **Why:** Keeps hook call order unconditional, automatically renders the dark-glass 2-column Grammar/Tone panel below the 3-column Head/Hands readout using `.app-main`'s existing column gap, and relies on `useFacialExpression` + `FacialExpressionPanel`'s `memo` comparator to avoid 30 FPS re-render overhead.

### D2: Update existing `LiveCamera.test.tsx` `"Not detected"` assertions and add end-to-end facial tests
- **Choice:** Update the three existing `getAllByText('Not detected').toHaveLength(3)` checks in `LiveCamera.test.tsx` to `5` (3 coordinate entries + 2 facial entries), and add dedicated integration tests covering:
  - `"Not detected"` in `facial-grammar` and `facial-tone` when `lastFrame` is `null` or `face` / `blendshapes` are empty.
  - Multi-frame sustained eyebrow raise (`Question`) and Duchenne smile (`Positive`) updating live DOM text, followed by face-loss reset back to `"Not detected"`.
  - Continuous facial panel updates after clicking `Hide Skeleton`.
- **Why:** Exercises the real `useFacialExpression` -> `createFacialStateClassifier` -> `FacialExpressionPanel` chain inside `LiveCamera` without mocking the classifier or hook.

### D3: Include `createFacialStateClassifier()` inside `pipeline.perf.test.ts` `mapping` stage
- **Choice:** Instantiate `createFacialStateClassifier()` once before the benchmark loop in `pipeline.perf.test.ts`, call `const expression = facialClassifier.update(frame);` inside `t1..t2` alongside `selectHeadPoint` and `selectHandPoint`, count `framesWithExpression` (`expression !== null`), and assert `framesWithExpression > 0` alongside `summary.mapping.p95 < 33` and `summary.appProcessing.p95 < 33`.
- **Why:** Measures real-world JS overhead against MediaPipe's actual 478-landmark + 52-blendshape output from the 640x480 video fixture inside the existing 33 ms `appProcessing` gate.

## Risks / Trade-offs

- **Perf test requires Chromium browser via Vitest browser mode (`npm run test:perf`)** -> Run `npm run test:perf` locally in addition to `npm test` to confirm real MediaPipe + classifier timings pass `< 33 ms`. If the headless environment lacks WebGL, the tracker automatically falls back to CPU delegate while `appProcessing` (`mapping + draw`) remains strictly `< 33 ms`.
