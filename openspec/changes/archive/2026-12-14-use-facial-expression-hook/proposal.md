# Proposal

## Why

Story #26 requires displaying live facial grammar and emotional tone below the camera feed, and the pure-TypeScript facial state classifier (`createFacialStateClassifier`) is already implemented on `dev` (#37). Components such as `LiveCamera` need a dedicated React hook (Task #38) to own the stateful classifier across 30 FPS `TrackingFrame` updates, reset immediately on tracking or face loss, and avoid triggering unnecessary React re-renders when discrete expression states have not changed.

## What Changes

- Add `useFacialExpression(frame: TrackingFrame | null, options?: Partial<FacialStateOptions>): FacialExpressionState | null` in `frontend/src/hooks/useFacialExpression.ts`.
- Own the `FacialStateClassifier` instance in a React ref, feed each distinct `TrackingFrame` through `classifier.update(frame)`, and reset cleanly whenever `frame` becomes `null`, `frame.face` is empty, or `frame.blendshapes` is empty.
- Preserve reference stability of the returned `FacialExpressionState` across frames when `sentenceType`, `tone`, and `headShakeActive` are unchanged (avoiding 30 FPS re-renders from continuous score drift), while immediately emitting `null` on face or tracking loss.
- Add unit tests in `frontend/src/hooks/useFacialExpression.test.tsx` covering multi-frame sustained detection, face-loss and `null`-frame reset, and render stability under unchanged states.

## Capabilities

### New Capabilities
<!-- None; extends the existing facial-expression capability. -->

### Modified Capabilities
- `facial-expression`: Add requirements for the `useFacialExpression` React hook bridging live `TrackingFrame` streams to the stateful facial state classifier with face-loss reset and reference stability.

## Impact

- New files: `frontend/src/hooks/useFacialExpression.ts`, `frontend/src/hooks/useFacialExpression.test.tsx`.
- Consumes `createFacialStateClassifier` from `frontend/src/tracking/facialStateClassifier.ts`, `FacialExpressionState` from `frontend/src/tracking/facialExpressions.ts`, and `TrackingFrame` from `frontend/src/tracking/types.ts`.
- Unblocks Task #39 (`LiveCamera` integration with `FacialExpressionPanel`); introduces no new dependencies or ML models.
