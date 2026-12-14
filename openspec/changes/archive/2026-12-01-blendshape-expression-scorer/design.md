## Context

Story `#26` splits live facial expression and emotion analysis into 6 incremental tasks under `frontend/src/tracking/`, `frontend/src/hooks/`, and `frontend/src/components/`. Task `#32` (`feat/32-blendshape-expression-scorer`) delivers the foundational pure TypeScript module `frontend/src/tracking/facialExpressions.ts`: shared expression domain types and a stateless per-frame scorer over MediaPipe's 52 facial blendshape coefficients.

Existing tracking primitives (`frontend/src/tracking/types.ts`, `frontend/src/tracking/hands.ts`, and sibling `#36` `headShake.ts`) establish clear local conventions:
- Accept `TrackingFrame | null` and return a plain value or `null` when required modalities are absent.
- Zero React dependencies and zero extra ML models.
- Keep hot-path per-frame JS work well under the `< 0.5 ms` budget inside the 33 ms frame target by avoiding unnecessary heap allocations.

Both tracking pipelines (`HolisticLandmarker` via `mapResult.ts` and the parallel `FaceLandmarker` Web Worker via `modalityWorker.ts`) emit `Blendshape[]` objects with standard MediaPipe ARKit category names (`browInnerUp`, `browOuterUpLeft`, `browOuterUpRight`, `browDownLeft`, `browDownRight`, `eyeWideLeft`, `eyeWideRight`, `mouthSmileLeft`, `mouthSmileRight`, `eyeSquintLeft`, `eyeSquintRight`, `cheekSquintLeft`, `cheekSquintRight`, `noseSneerLeft`, `noseSneerRight`, `mouthFrownLeft`, `mouthFrownRight`).

## Goals / Non-Goals

**Goals:**
- Export the shared facial expression types (`SentenceType`, `EmotionalTone`, `StaticBlendshapeScores`, `FacialExpressionState`) cleanly for downstream `#37`, `#38`, `#33`, and `#39`.
- Provide a pure, stateless, deterministic scorer `scoreStaticExpressions(frame)` returning normalized `[0, 1]` scores (`question`, `positive`, `urgent`) or `null`.
- Guarantee horizontal mirror invariance via symmetric `(Left + Right) / 2` averaging across all bilateral blendshapes.
- Minimize signal cross-talk between overlapping blendshapes (`browInnerUp` shared by `question` and distress `urgent`; `eyeSquint` shared by `positive` and furrowed `urgent`; `mouthSmile` appearing during ÖGS mouthing).
- Achieve single-pass, minimal-allocation execution well below `0.1 ms` per frame.

**Non-Goals:**
- Temporal smoothing, EMA filtering, or hysteresis state machines (owned by `#37`).
- Lateral head-shake detection (owned by `#36`).
- React hooks, UI components, or `LiveCamera` integration (owned by `#38`, `#33`, `#39`).
- GrammarContext emission or LLM sentence synthesis integration (owned by `#34`, `#35`).

## Decisions

### 1. Shared Type Contract in `facialExpressions.ts`
Export the core types directly from `frontend/src/tracking/facialExpressions.ts`:
```ts
export type SentenceType = 'statement' | 'question' | 'negation';
export type EmotionalTone = 'neutral' | 'positive' | 'urgent';

export interface StaticBlendshapeScores {
  question: number;
  positive: number;
  urgent: number;
}

export interface FacialExpressionState {
  sentenceType: SentenceType;
  tone: EmotionalTone;
  scores: StaticBlendshapeScores;
  headShakeActive: boolean;
}
```
- **Why**: Matches Story `#26`'s two orthogonal channels (`sentenceType` and `tone`) and exposes both `scores` and `headShakeActive` so `#37` (classifier) and `#33` (panel) do not need parallel wrapper types.
- **Alternative considered**: Adding a single `confidence` field now. Deferred because `sentenceType` and `tone` are orthogonal channels; `#34` (`GrammarContext`) can derive confidence from the active channel's smoothed score in `#37` without overloading `FacialExpressionState`.

### 2. Single-Pass Blendshape Extraction Without Per-Frame `Map` Allocation
Rather than constructing a `new Map(frame.blendshapes.map(...))` on every 30 FPS frame, scan `frame.blendshapes` once with a `switch (b.name)` into local numeric variables initialized to `0`, clamping each finite score to `[0, 1]`.
- **Why**: Avoids allocating a hash table and 52 entry arrays per frame, keeping per-frame execution under ~0.05 ms while remaining easy to read and gracefully defaulting any missing or non-finite category to `0`.
- **Alternative considered**: `Map<string, number>` lookup helper. Simpler syntax, but allocates on every frame in the 30 FPS hot path.

### 3. Orthogonal Scoring Formulas with Cross-Talk Suppression
Compute symmetric bilateral averages:
- `browOuterUp = (browOuterUpLeft + browOuterUpRight) / 2`
- `browDown = (browDownLeft + browDownRight) / 2`
- `eyeWide = (eyeWideLeft + eyeWideRight) / 2`
- `mouthSmile = (mouthSmileLeft + mouthSmileRight) / 2`
- `eyeSquint = (eyeSquintLeft + eyeSquintRight) / 2`
- `cheekSquint = (cheekSquintLeft + cheekSquintRight) / 2`
- `noseSneer = (noseSneerLeft + noseSneerRight) / 2`
- `mouthFrown = (mouthFrownLeft + mouthFrownRight) / 2`

Then score each expression in `[0, 1]`:
- **`question`**:
  `rawQuestion = 0.50 * browInnerUp + 0.35 * browOuterUp + 0.15 * eyeWide`
  `browDownGate = clamp01(1 - 1.5 * browDown)`
  `question = clamp01(rawQuestion * browDownGate)`
  - *Rationale*: Multiplicative gating smoothly suppresses `question` to `0` as eyebrows furrow (`browDown >= 0.67`), while preserving full sensitivity for raised eyebrows.
- **`positive`** (Duchenne smile):
  `duchenneEye = 0.5 * eyeSquint + 0.5 * cheekSquint`
  `positive = clamp01(mouthSmile * (0.4 + 0.6 * duchenneEye))`
  - *Rationale*: Multiplying by `mouthSmile` guarantees `positive === 0` when squinting without smiling (zero leakage from furrowed/urgent `eyeSquint`), while weighting `duchenneEye` keeps mouth-only signing/mouthing (`squint = 0`) capped at `0.4 * mouthSmile`, well below a genuine Duchenne smile.
- **`urgent`** (furrowed or distress tension):
  `furrowed = clamp01(browDown * (0.70 + 0.30 * (0.5 * noseSneer + 0.5 * eyeSquint)) + 0.15 * noseSneer)`
  `distress = clamp01(Math.sqrt(browInnerUp * mouthFrown))`
  `urgent = clamp01(Math.max(furrowed, distress))`
  - *Rationale*: Using the geometric mean `sqrt(browInnerUp * mouthFrown)` for the distress branch guarantees that pure raised eyebrows (`mouthFrown = 0`) never leak into `urgent`, and coupling `eyeSquint` to `browDown` ensures a warm smile (`browDown = 0`) never leaks into `urgent`.

### 4. Strict Null Guard on Missing Modalities
Return `null` if `!frame || frame.face.length === 0 || frame.blendshapes.length === 0`.
- **Why**: Matches the task Definition of Done and ensures downstream consumers unambiguously distinguish "no face tracked" (showing `"Not detected"` in `#33`) from a neutral resting face (`{ question: ~0, positive: ~0, urgent: ~0 }`).

## Risks / Trade-offs

- **Empirical camera calibration may require weight tuning** → Keep formula weights as clear named constants in `facialExpressions.ts` (and accept optional tuning/overrides if helpful in `#37`), so calibration against live webcam recordings in `#37`/`#39` is a localized constant adjustment rather than a structural rewrite.
- **ÖGS wh-questions vs. yes/no questions** → In ÖGS, wh-questions often use furrowed brows whereas yes/no questions use raised brows. Story `#26` explicitly scopes raised eyebrows to `question` and furrowed brows to `urgent`; this module follows Story `#26` strictly and documents the distinction for future Epic `#27` grammar work.
- **Sibling PR `#36` introduces `openspec/specs/facial-expression/spec.md` on another branch** → Using `## ADDED Requirements` under the same `facial-expression` capability ensures both `#32` and `#36` merge cleanly without conflicting requirement headers.
