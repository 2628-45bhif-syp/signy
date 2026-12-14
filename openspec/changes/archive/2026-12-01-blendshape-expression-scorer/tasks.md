## 1. Branch & Module Setup

- [x] 1.1 Ensure work runs on feature branch `feat/32-blendshape-expression-scorer` branched from `dev`
- [x] 1.2 Create `frontend/src/tracking/facialExpressions.ts` with core exported types (`SentenceType`, `EmotionalTone`, `StaticBlendshapeScores`, `FacialExpressionState`) and zero React/ML dependencies

## 2. Static Blendshape Scorer Implementation

- [x] 2.1 Implement single-pass blendshape extraction with finite `[0, 1]` clamping, missing-category fallback to `0`, and symmetric `(Left + Right) / 2` averaging for all bilateral pairs
- [x] 2.2 Implement `scoreStaticExpressions(frame: TrackingFrame | null): StaticBlendshapeScores | null` returning `null` when `frame` is `null` or `frame.face` / `frame.blendshapes` are empty
- [x] 2.3 Implement normalized `[0, 1]` scoring formulas for `question` (eyebrow raise + `eyeWide` boost gated by low `browDown`), `positive` (Duchenne smile coupling `mouthSmile` with `eyeSquint`/`cheekSquint`), and `urgent` (furrowed tension and `browInnerUp`+`mouthFrown` distress)

## 3. Unit Tests & Verification

- [x] 3.1 Create `frontend/src/tracking/facialExpressions.test.ts` covering raised eyebrows (`question`), `browDown` gating, Duchenne smile vs. mouth-only movement (`positive`), eye-squint-only rejection, furrowed and distress tension (`urgent`), neutral baseline, mirror invariance (swapped Left/Right), missing/non-finite categories, and null/empty frames
- [x] 3.2 Run `npm run lint`, `npm test`, and `npm run build` in `frontend/` and verify all checks pass without errors
