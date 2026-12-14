# Tasks

## 1. Wire `FacialExpressionPanel` into `LiveCamera` and Integration Tests

- [x] 1.1 Update `frontend/src/components/LiveCamera.tsx` to call `useFacialExpression(lastFrame)` unconditionally before early returns and render `<FacialExpressionPanel state={facialExpression} />` directly below `<HandCoordinates frame={lastFrame} />`. Verify with `cd frontend && npm run lint && npm run build`.
- [x] 1.2 Update `frontend/src/components/LiveCamera.test.tsx`: update existing `"Not detected"` count assertions (3 -> 5) and add integration tests covering `"Not detected"` fallback when `lastFrame` is `null` or `face`/`blendshapes` are empty, live multi-frame detection (`Statement`/`Question`/`Negation` and `Neutral`/`Positive`/`Urgent`), immediate reset to `"Not detected"` on face loss, and continuous facial panel updates when the skeleton overlay is hidden. Verify with `cd frontend && npm test`.

## 2. Pipeline Performance Benchmark Coverage

- [x] 2.1 Update `frontend/src/tracking/pipeline.perf.test.ts` to instantiate `createFacialStateClassifier()`, invoke `facialClassifier.update(frame)` inside the `mapping` timing window (`t1..t2`), log and assert `framesWithExpression > 0`, and keep `summary.mapping.p95 < 33` and `summary.appProcessing.p95 < 33`. Verify with `cd frontend && npm run test:perf` (or report if browser environment unavailable).

## 3. Final Verification

- [x] 3.1 Run `cd frontend && npm run lint && npm test && npm run build`, `cd frontend && npm run test:smoke`, and `openspec validate integrate-facial-panel --strict` and confirm all checks pass on branch `feat/39-integrate-facial-panel`.
