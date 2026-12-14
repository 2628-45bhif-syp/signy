# Design

## Context

- `facialExpressions.ts` (#32) exports the stateless `scoreStaticExpressions(frame)`, which returns `{ question, positive, urgent }` in `[0, 1]` or `null` when the face or blendshapes are missing. It also exports `FacialExpressionState`, which no code constructs yet.
- `headShake.ts` (#36) exports `createHeadShakeDetector(options)`. It is stateful, time-based (`tauMs`, `windowMs`, `holdMs`, `gapMs` from `frame.timestampMs`), resets itself on face loss, gaps and non-increasing timestamps, and holds `active` for 500 ms. It returns one result object that it mutates on every call.
- Frame rate varies: about 30 FPS on GPU, and lower when `delegateSelector` falls back to CPU.

## Goals / Non-Goals

**Goals:**
- One factory, `createFacialStateClassifier(options?)`, returning `{ update(frame): FacialExpressionState | null; reset(): void }`, in the same style as `createHeadShakeDetector`.
- Allocation-light per-frame path. Per-frame cost far under 0.5 ms.

**Non-Goals:**
- Wiring into `useTracker`, the UI or the translation pipeline.
- Calibrating thresholds against live webcam data. Defaults are named constants, ready for later tuning.
- ÖGS wh-questions (furrowed brows), which #32 already defers.

## Decisions

### 1. Extend the existing `FacialExpressionState` with `confidence`
Keep `{ sentenceType, tone, scores, headShakeActive }` and add `confidence: number`.
- *Alternative:* replace the shape with the issue's `{ sentenceType, tone, confidence }`. Rejected because it drops the scores and evidence the UI needs for feedback and debugging, and it needs a breaking spec change.

### 2. Classifier owns the head-shake detector
The factory creates `createHeadShakeDetector(options.headShake)` internally. `update(frame)` calls `scoreStaticExpressions(frame)` and `headShake.update(frame)`. `reset()` resets both.
- *Alternative:* the caller injects both per-frame results. That would be purer, but every caller would have to keep two stateful pieces in sync, and face-loss reset could diverge between them.
- Tests drive the head shake with synthetic landmark sequences, reusing the face-builder approach from `headShake.test.ts`. They can also pass `headShake` options, such as a short `holdMs`, to keep the sequences short.

### 3. Time-based EMA and dwell, not frame counts
- EMA per score: `alpha = 1 - exp(-dt / tauMs)`, the same formula as `headShake`. The first frame after a reset seeds the EMA with the raw value.
- Hysteresis per cue: a small state record `{ on, since }`. `since` is the timestamp at which the score first crossed the relevant threshold (enter while off, exit while on). It is cleared whenever the score crosses back.
  - Off to on: `ema >= enter` continuously for `enterMs`.
  - On to off: `ema < exit` continuously for `exitMs`.
- Proposed defaults, as named constants in `DEFAULT_FACIAL_STATE_OPTIONS`:

  | cue      | enter | exit | enterMs | exitMs |
  |----------|-------|------|---------|--------|
  | question | 0.45  | 0.30 | 150     | 200    |
  | positive | 0.40  | 0.25 | 250     | 200    |
  | urgent   | 0.45  | 0.30 | 250     | 200    |

  `tauMs` = 80.
- `positive` and `urgent` get the longer `enterMs` because they include mouth-driven terms (`mouthSmile`, `mouthFrown`), which is where silent German mouthing produces flashes. Brow-driven `question` is cleaner, so it enters faster.
- *Alternative:* consecutive-frame counts, as the issue text says ("4–6 frames"). Rejected: at 15 FPS on CPU fallback, the delay would double. 150 to 250 ms equals about 4.5 to 7.5 frames at 30 FPS, so it matches the issue's intent.
- Non-increasing timestamps or a gap above `headShake.gapMs` reset the classifier's smoothing as well, so stale history never mixes with fresh frames.

### 4. Negation is a pass-through of `headShake.active`
There is no extra gate. The detector already requires an oscillation of at least 2 reversals inside a window of about 0.9 s and holds the result for 500 ms, so a single-frame spike cannot produce it. Another dwell would only add lag.

### 5. Precedence and tone
```
sentenceType = shake.active ? 'negation' : questionOn ? 'question' : 'statement'
tone:
  sentenceType != 'statement' -> positiveOn ? 'positive' : 'neutral'   (urgent suppressed)
  else both on                -> higher EMA of positive / urgent
  else                        -> whichever is on, or 'neutral'
```
Suppression applies only to the output. The urgent cue's hysteresis state keeps running, so `urgent` reappears without a new enter delay once the question or negation ends, as long as the cue is still on.

### 6. Confidence
- negation: `clamp01(peakAmp / (2 * minAmplitude))`. `peakAmp` is the largest `headShake.amplitude` seen since the shake became active, latched because the detector clears its window after a trigger.
- question: the question EMA.
- statement with a tone: that tone's EMA.
- neutral statement: `1 - max(ema)`.

### 7. Face loss
`scoreStaticExpressions` returning `null` covers a null frame, an empty `face` and empty `blendshapes`. On that result, call `reset()` (which also resets the head-shake detector) and return `null`. The face-with-empty-blendshapes case is treated as face loss.

### 8. Output object
`update` returns a fresh `FacialExpressionState` each frame. This is one small object per frame, consistent with `scoreStaticExpressions`, and it avoids the "copy fields to keep values" caveat that `HeadShakeResult` has, which React state would trip over.

## Risks / Trade-offs

- [Default thresholds are uncalibrated] -> They are named constants with a `Partial<Options>` override. Tune them on live data in a follow-up.
- [Mouthing can last longer than 250 ms] -> Hysteresis reduces the problem but does not eliminate it. A stricter fix, such as gating mouth terms by jaw motion, is out of scope.
- [`headShake.ts` (#36) is not yet on `dev`] -> Merge #36 first, or bring it in this PR. The commit `58b1719` message is not in Conventional Commits form.
- [The EMA adds about 80 ms of lag] -> This is acceptable against the 150 to 250 ms dwell, and `tauMs` is configurable.
