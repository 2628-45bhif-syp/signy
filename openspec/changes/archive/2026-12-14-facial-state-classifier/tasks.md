# Tasks

## 1. Types

- [x] 1.1 Add `confidence: number` (documented as `[0, 1]`) to `FacialExpressionState` in `frontend/src/tracking/facialExpressions.ts`; verify `npm run build` and existing `facialExpressions.test.ts` pass

## 2. Classifier

- [x] 2.1 Create `frontend/src/tracking/facialStateClassifier.ts` with `FacialStateOptions`, `DEFAULT_FACIAL_STATE_OPTIONS` (per-cue enter/exit thresholds, `enterMs`/`exitMs`, `tauMs`, `headShake` passthrough) and `createFacialStateClassifier(options?)` returning `{ update, reset }`; verify it type-checks with `npm run build`
- [x] 2.2 Implement face-loss and timestamp handling: `null` scores trigger full reset (including the internal head-shake detector) and return `null`; non-increasing timestamps or gaps above `gapMs` reset smoothing; verify with tests in 2.6
- [x] 2.3 Implement time-based EMA per score and per-cue enter/exit hysteresis with `since` timestamps; verify with tests in 2.6
- [x] 2.4 Implement precedence (`negation > question > statement`), urgent suppression during question/negation, positive-vs-urgent tie-break by EMA, and confidence (latched peak head-shake amplitude for negation); verify with tests in 2.6
- [x] 2.5 Add JSDoc on exported symbols, following `headShake.ts` style; verify `npm run lint` passes
- [x] 2.6 Write `frontend/src/tracking/facialStateClassifier.test.ts` covering every scenario in the delta spec: neutral statement, single-frame spike ignored, short mouthing flash ignored, sustained cue activates, brief dip keeps cue active, 30 vs 15 FPS activation time, head shake yields negation same frame and ends with hold, negation > question, question > statement, urgent suppressed during question and negation, urgent statement, confidence in range and monotonic in raise strength, face loss returns `null`, no carry-over after face returns, explicit reset; verify `npm test` passes
- [x] 2.7 Add a cost test classifying ~3000 synthetic frames and asserting average < 0.5 ms per frame; verify `npm test` passes

## 3. Integration check

- [x] 3.1 Run `npm run lint`, `npm test`, `npm run build` in `frontend/` and confirm all pass on branch `feat/37-combine-facial-cues`
