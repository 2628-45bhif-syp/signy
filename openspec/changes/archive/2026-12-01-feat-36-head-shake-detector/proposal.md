# Proposal

## Why

Sign language grammar marks negation with a lateral head shake (user story #26, issue #4). The tracking pipeline already delivers face landmarks per frame. `HolisticLandmarkerResult` does not expose `facialTransformationMatrixes`, so no head-pose angle is available. Issue #36 adds a landmark-based head-shake detector. The facial state classifier (#37) builds on it.

## What Changes

- Add a stateful, zero-allocation sliding-window head-shake detector in `frontend/src/tracking/headShake.ts`. It is exposed as the factory `createHeadShakeDetector(options?)`, which returns `{ update(frame), reset() }`.
- `update(frame)` reads only `frame.face` landmarks 1, 33, 263, 10 and 152 plus `frame.timestampMs`. It returns one reused result object `{ active, amplitude, reversals }` for consumption by #37.
- The detector uses a translation- and distance-invariant 2D yaw proxy `(nose.x - eyeMidX) / eyeSpan` and a pitch proxy that rejects vertical nods.
- A detection stays active for a short hold (~500 ms). The detector resets fully on face loss, timestamp gaps or non-monotonic timestamps.
- Unit tests in `frontend/src/tracking/headShake.test.ts`.
- Introduce the new `facial-expression` capability. This change adds only the head-shake requirements; #32/#37/#33 extend it later.
- No change to tracker creation, workers, result mapping, hooks or UI. Wiring into the live frame stream belongs to #38/#39.

## Capabilities

### New Capabilities
- `facial-expression`: Detection of grammatical non-manual markers and affective cues from face landmarks and blendshapes. This change adds lateral head-shake detection (negation cue).

### Modified Capabilities
<!-- none: landmark-tracking requirements are unchanged -->

## Impact

- New files: `frontend/src/tracking/headShake.ts`, `frontend/src/tracking/headShake.test.ts`.
- Reuses `TrackingFrame` / `Landmark` from `frontend/src/tracking/types.ts` and `NOSE_TIP` from `frontend/src/tracking/hands.ts`.
- No new dependencies. No changes to existing modules, APIs or the per-frame tracking path.
