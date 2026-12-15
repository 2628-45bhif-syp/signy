# Proposal

## Why

The static blendshape scorer (#32) and the head-shake detector (#36) each report raw per-frame evidence, but nothing turns them into one stable facial state. Fed directly to translation or UI at 30 FPS, the raw scores flicker on single-frame spikes and on the brief mouth movements of silent German mouthing, so downstream consumers cannot rely on them (Issue #37).

## What Changes

- Add a stateful, pure-TypeScript facial state classifier in `frontend/src/tracking/facialStateClassifier.ts` (`createFacialStateClassifier()`) that consumes one `TrackingFrame | null` per frame and returns a `FacialExpressionState | null`.
- The classifier owns its own head-shake detector and calls the static scorer internally, so a caller makes one `update(frame)` call per frame and one `reset()` call.
- Smooth the `question`, `positive` and `urgent` scores with a time-based exponential moving average and gate each cue with time-based entry/exit hysteresis (higher enter threshold held for a minimum dwell time, lower exit threshold held for a minimum dwell time).
- Pass the head-shake detector's `active` flag through as negation without a second gate; the detector's existing ~0.5 s hold already debounces it.
- Apply precedence `negation > question > statement` for `sentenceType`, and suppress the `urgent` tone while a question or negation is active.
- Return `null` and reset all internal state immediately when no face or no blendshapes are present.
- Add a `confidence` field (`[0, 1]`) to `FacialExpressionState`. Existing fields (`sentenceType`, `tone`, `scores`, `headShakeActive`) stay unchanged; the change is additive.
- Unit tests in `frontend/src/tracking/facialStateClassifier.test.ts` covering hysteresis, precedence, urgent suppression, face-loss reset and the per-frame cost budget.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `facial-expression`: `FacialExpressionState` gains `confidence`; new requirements for smoothed, hysteresis-gated state classification, sentence-type and tone precedence, and face-loss reset.

## Impact

- New: `frontend/src/tracking/facialStateClassifier.ts`, `frontend/src/tracking/facialStateClassifier.test.ts`.
- Modified: `frontend/src/tracking/facialExpressions.ts` (type `FacialExpressionState` gains `confidence: number`). No current code constructs this type, so nothing else breaks.
- Depends on `headShake.ts` from #36 being present on the branch (it is, via commit `58b1719`; not yet on `dev`).
- No new dependencies and no extra ML models. Per-frame cost stays under 0.5 ms.
- Not wired into the UI or the translation pipeline in this change.
