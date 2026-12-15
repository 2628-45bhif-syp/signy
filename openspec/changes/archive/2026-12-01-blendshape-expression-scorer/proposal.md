## Why

Austrian Sign Language (ÖGS) conveys grammatical mood (such as questions) and emotional emphasis through non-manual facial markers alongside hand gestures. MediaPipe already extracts 52 facial blendshape coefficients per frame in the client-side tracking pipeline, but no module yet translates those raw blendshapes into normalized, mirror-safe expression scores or defines the shared facial expression types needed by downstream temporal classification (#37) and live UI readouts (#38, #33, #39).

## What Changes

- Add a pure, stateless TypeScript module `frontend/src/tracking/facialExpressions.ts` with zero React dependency and no extra ML models.
- Define and export the core facial expression domain types (`SentenceType`, `EmotionalTone`, `StaticBlendshapeScores`, `FacialExpressionState`) shared across Story #26 tasks.
- Implement a stateless per-frame static blendshape scorer that computes normalized `[0, 1]` scores for:
  - `question` (raised eyebrows: weighted `browInnerUp` + averaged `browOuterUpLeft`/`Right` with optional `eyeWideLeft`/`Right` boost, gated by low `browDown`)
  - `positive` (warm Duchenne smile: averaged `mouthSmileLeft`/`Right` combined with averaged `eyeSquintLeft`/`Right` and `cheekSquintLeft`/`Right`)
  - `urgent` (furrowed/distress tension: averaged `browDownLeft`/`Right` + `noseSneer`/`eyeSquint`, or `browInnerUp` paired with `mouthFrown`)
- Always average anatomical `*Left`/`*Right` blendshape pairs `(Left + Right) / 2` so camera mirroring cannot invert signals, handle missing categories gracefully as `0`, and return `null` when the frame is `null` or `face` / `blendshapes` are empty.
- Add comprehensive Vitest unit tests in `frontend/src/tracking/facialExpressions.test.ts` covering raised eyebrows, Duchenne smile vs. mouth-only movement, furrowed and distress/urgent tension, neutral baseline, mirror invariance, missing categories, and null/empty frames.

## Capabilities

### New Capabilities
- `facial-expression`: Per-frame static scoring of MediaPipe facial blendshapes into normalized mirror-invariant `question`, `positive`, and `urgent` scores, along with shared facial expression state types.

### Modified Capabilities
<!-- No existing specs in openspec/specs/ require requirement changes. -->

## Impact

- **New files**: `frontend/src/tracking/facialExpressions.ts`, `frontend/src/tracking/facialExpressions.test.ts`.
- **Dependencies**: None added; reads only existing `TrackingFrame` and `Blendshape` types from `frontend/src/tracking/types.ts`.
- **Downstream consumers**: Unblocks `#37` (hysteresis-smoothed classifier combining static scores and `#36` head shake), `#38` (`useFacialExpression` hook), and `#33`/`#39` (live facial expression panel).
- **Performance**: Runs synchronously per frame with negligible allocation overhead, staying well below the `< 0.5 ms` JS budget inside the 33 ms frame budget.
