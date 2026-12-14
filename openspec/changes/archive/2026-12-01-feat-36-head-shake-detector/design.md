# Design

## Context

- `TrackingFrame` (`frontend/src/tracking/types.ts`) carries `timestampMs` and `face: Landmark[]`. Face holds 478 normalized landmarks, or is empty when no face is detected. Both the parallel-worker and the holistic path produce it.
- `HolisticLandmarkerResult` has no `facialTransformationMatrixes`, so head yaw/pitch must be derived from 2D landmark geometry.
- Frames arrive at a variable rate (rVFC / rAF, async workers), roughly 15–60 fps. Timestamps come from `performance.now()` and strictly increase within one tracking session.
- #26 budgets `< 0.5 ms` JS overhead per frame for all facial cues together.
- Later consumers: #37 (state classifier with hysteresis), #38 (hook subscribing via `useTracker().subscribeFrame`).

## Goals / Non-Goals

**Goals:**
- Pure, framework-free module. Output depends only on the sequence of frames passed to `update`.
- Constant memory and no per-frame heap allocation after construction.
- Thresholds overridable through options so tests and later tuning need no code change.

**Non-Goals:**
- Hook, UI, or `LiveCamera` wiring (#38/#39).
- Combining with blendshape cues or classifying sentence type (#32/#37).
- Head-nod detection as a positive signal; pitch is used only for rejection.
- Pruning or changing `TrackingFrame` or the tracker pipeline.

## Decisions

### D1: Factory API with reused result object
`createHeadShakeDetector(options?: Partial<HeadShakeOptions>)` returns `{ update(frame: TrackingFrame): HeadShakeResult; reset(): void }`.
`HeadShakeResult = { active: boolean; amplitude: number; reversals: number }` is allocated once. `update` mutates it and returns it every call.
- Why: matches the existing factory style (`createTracker`). #37 needs amplitude/reversals for scoring. A reused object keeps the hot path allocation-free.
- Alternative: a class. Rejected because it differs from the codebase style for no gain.
- Alternative: return a boolean. Rejected because #37 would lose its evidence signal.
- Contract: callers must copy fields if they keep values across frames.

### D2: Geometry proxies
Landmark indices: nose tip `NOSE_TIP` (1, reused from `hands.ts`), outer eye corners 33 / 263, forehead 10, chin 152.
- `yaw = (nose.x - (e33.x + e263.x) / 2) / |e263.x - e33.x|`
- `pitch = (nose.y - forehead.y) / (chin.y - forehead.y)`

Both are ratios of image-space differences. Pure translation cancels in the numerators, and scale (camera distance) cancels in the ratio. Mirroring flips only the yaw sign, which detection ignores.
- Guard: if `face.length <= 263`, or the eye span or face height is degenerate (`< 1e-6`), treat the frame as face loss (D6).
- Alternative: nose x alone. Rejected because it is not translation-invariant (body sway would trigger).
- Alternative: solvePnP or a 3D pose. Rejected as too heavy, and the z coordinate is not reliable for this.

### D3: Time-based EMA smoothing
`alpha = 1 - exp(-dt / tauMs)` with `tauMs ≈ 35`. Both yaw and pitch are smoothed before buffering. The first sample after a reset seeds the EMA directly.
- Why: frame rate varies. A fixed alpha would change the filter cutoff with fps. With tau about 35 ms (cutoff ≈ 4.5 Hz), a 2–4 Hz shake keeps most of its amplitude while landmark jitter is damped.

### D4: Fixed ring buffer keyed by timestamp
Three preallocated `Float64Array(capacity)` arrays: `t`, `yaw`, `pitch`. Capacity defaults to 64. On each frame, write one sample, then advance the tail while `t[tail] < now - windowMs`. `windowMs` defaults to 900.
- If the fps × window exceeds capacity, the oldest samples are overwritten, so the window becomes effectively shorter. 64 covers 60 fps × ~1 s.
- Statistics are recomputed over the window on every frame, which is O(capacity). Incremental min/max is not worth the complexity at N ≤ 64.

### D5: Trigger rule with zig-zag reversal counting
Over the window:
- `amplitude = max(yaw) - min(yaw)`
- `pitchAmplitude = max(pitch) - min(pitch)`
- `reversals`: walk the samples, track the current direction and the running extremum. Count a reversal only when yaw moves back from the extremum by at least `minSwing`. Jitter below `minSwing` never flips the direction, which makes the count more robust than raw slope sign.

Trigger when all three hold:
- `amplitude >= minAmplitude`
- `reversals >= minReversals` (default 2)
- `pitchAmplitude < maxPitchRatio * amplitude`

On trigger, set `activeUntil = now + holdMs` (default 500) and clear the window buffer (the EMA state is kept). The same oscillation therefore cannot retrigger from stale samples, and a continued shake re-triggers on fresh samples and extends the hold.

`active = now < activeUntil`. `amplitude` and `reversals` always report the current window, even during the hold.

Initial defaults are tuned by tests on synthetic sequences: `minAmplitude ≈ 0.12`, `minSwing ≈ 0.04`, `maxPitchRatio ≈ 1.0`. They are exported as `DEFAULT_HEAD_SHAKE_OPTIONS`.

### D6: Reset semantics
`reset()` clears the buffer, the EMA seed, the last timestamp and `activeUntil`, and zeroes the result. `update` calls it internally when:
- the face is missing or incomplete, or the geometry is degenerate
- `dt > gapMs` (default 250)
- `dt <= 0`

After an internal reset caused by a valid frame (gap or non-monotonic timestamp), that frame becomes the first sample of the new history.

### D7: Isolation from other modalities
The detector reads only `frame.face` (5 indices) and `frame.timestampMs`. It never reads or mutates `pose`, the hands or `blendshapes`, and it imports only types plus the `NOSE_TIP` constant. No existing module changes. A hands-only frame (empty face) resets the detector instead of throwing.

## Risks / Trade-offs

- [Thresholds tuned only on synthetic data] → Defaults are overridable via options. Real-camera tuning can happen in #39 without changing the spec.
- [Strong head yaw (> ~45°) makes the far eye corner unstable, so the yaw proxy saturates] → Shakes for negation are moderate in amplitude, and saturation still oscillates, so the trigger survives.
- [Reused result object mutated by a later `update` surprises a consumer] → Documented contract in JSDoc. #37 copies the values it keeps.
- [Combined shake-and-nod head motion (circular) may be rejected] → Acceptable. It is not a negation marker.
- [Ring overflow above ~70 fps shortens the window] → The capacity option. Current pipeline fps stays below that.
