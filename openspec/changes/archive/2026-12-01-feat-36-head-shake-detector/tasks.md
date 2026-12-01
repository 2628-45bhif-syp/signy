# Tasks

## 1. Detector core

- [x] 1.1 Create `frontend/src/tracking/headShake.ts` with `HeadShakeOptions`, `DEFAULT_HEAD_SHAKE_OPTIONS`, `HeadShakeResult` and `createHeadShakeDetector(options?)`. It returns `{ update, reset }` with preallocated `Float64Array` ring buffers and one reused result object (design D1, D4). Verify with `npx tsc -b` from `frontend/`.
- [x] 1.2 Implement the yaw/pitch proxies from face landmarks 1/33/263/10/152, the incomplete-face and degenerate-geometry guard, and dt-based EMA smoothing (design D2, D3). Verify with a unit test that translated and scaled copies of the same face pose yield the same yaw.
- [x] 1.3 Implement window eviction by `timestampMs`, amplitude, zig-zag reversal counting with `minSwing`, the pitch-dominance check, the trigger, the 500 ms active hold and the buffer clear on trigger (design D4, D5). Verify with the detection tests in 2.2.
- [x] 1.4 Implement `reset()` and the automatic resets on face loss, `dt > gapMs` and `dt <= 0` (design D6). Verify with the reset tests in 2.4.

## 2. Unit tests (`frontend/src/tracking/headShake.test.ts`)

- [x] 2.1 Add a synthetic face fixture `faceAt({ yaw, pitch, offsetX, offsetY, scale })` that builds a 478-landmark array with indices 1/33/263/10/152 placed geometrically, and a 30 fps sequence helper. Verify the fixture round-trips: the measured yaw matches the requested yaw.
- [x] 2.2 Test lateral oscillation detection: a 3 Hz yaw sine for 1 s reports `active === true`, with `reversals >= 2` and `amplitude >= minAmplitude`. Also test detection at 20 fps and 60 fps. Verify with `npm test` in `frontend/`.
- [x] 2.3 Test false-positive rejection. Each of the following sequences must never report `active`: a steady head with small jitter, a slow linear yaw drift, a sideways translation sine without yaw (body sway), a scale ramp (distance change), and a pitch sine (nod). Verify with `npm test`.
- [x] 2.4 Test cooldown and reset:
  - After a trigger with a steady head following, `active` stays true for < 500 ms and false after 500 ms.
  - An empty face mid-shake resets, and old frames do not complete a later detection.
  - A timestamp gap > `gapMs` and a non-monotonic timestamp reset.
  - An explicit `reset()` clears state.
  - The returned object is the same reference across calls.
  Verify with `npm test`.

## 3. Integration checks

- [x] 3.1 Run `npm test` and `npm run build` in `frontend/`. Both must pass, with all existing tracking tests unchanged and green.
- [x] 3.2 Run `openspec validate feat-36-head-shake-detector --strict` and verify it passes.

## Workflow follow-up

- Merge `feat/36-detect-head-shake` into `dev` after review (branch retained).
- Archive the change after merge so `facial-expression` becomes a main spec.
