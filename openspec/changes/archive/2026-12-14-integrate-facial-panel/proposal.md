# Proposal

## Why

Story #26 requires displaying live grammatical non-manual markers (`Statement` / `Question` / `Negation`) and emotional tone (`Neutral` / `Positive` / `Urgent`) in a readout panel directly below the live camera view within the 33 ms per-frame processing budget. All building blocks are now merged on `dev` (#32 static scorer, #33 `FacialExpressionPanel`, #36 head-shake detector, #37 hysteresis classifier, #38 `useFacialExpression` hook), leaving Task #39 to wire them into `LiveCamera`, verify end-to-end UI and frame-budget performance, and sync the specifications.

## What Changes

- Wire `useFacialExpression(lastFrame)` and `<FacialExpressionPanel state={facialExpression} />` directly below `<HandCoordinates frame={lastFrame} />` in `frontend/src/components/LiveCamera.tsx`, ensuring live updates continue even when the skeleton overlay is hidden and `"Not detected"` is shown when no face is visible or tracking is inactive.
- Update and expand integration tests in `frontend/src/components/LiveCamera.test.tsx` to cover `"Not detected"` fallbacks, multi-frame live detected facial states (`Statement` / `Question` / `Negation`, `Neutral` / `Positive` / `Urgent`), face-loss reset, and continuous updates while the skeleton overlay is hidden.
- Invoke `createFacialStateClassifier()` inside the per-frame `mapping` / `appProcessing` timing stage of `frontend/src/tracking/pipeline.perf.test.ts` and assert `p95 < 33 ms` alongside non-zero classified frames.
- Sync `openspec/specs/landmark-tracking/spec.md` (live facial expression panel readout and updated 33 ms pipeline budget) and `openspec/specs/facial-expression/spec.md` (live readout panel UI contract).

## Capabilities

### New Capabilities
<!-- None; extends existing landmark-tracking and facial-expression capabilities. -->

### Modified Capabilities
- `landmark-tracking`: Add the live facial expression and emotion panel readout requirement below the camera view, and update `Frame Processing Budget Under 33 ms` to include facial state classification in application frame processing.
- `facial-expression`: Add the live facial expression readout panel presentation requirement (`Grammar` and `Tone` labels, `"Not detected"` fallback, `aria-live="polite"`).

## Impact

- Modified files: `frontend/src/components/LiveCamera.tsx`, `frontend/src/components/LiveCamera.test.tsx`, `frontend/src/tracking/pipeline.perf.test.ts`.
- Synced specs: `openspec/specs/landmark-tracking/spec.md`, `openspec/specs/facial-expression/spec.md`.
- Completes the final task (#39) of User Story #26 without adding any external dependencies or ML models.
