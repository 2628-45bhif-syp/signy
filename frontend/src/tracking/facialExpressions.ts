import type { TrackingFrame } from './types';

/** Grammatical sentence mood inferred from non-manual facial and head cues. */
export type SentenceType = 'statement' | 'question' | 'negation';

/** Emotional tone inferred from facial expression cues. */
export type EmotionalTone = 'neutral' | 'positive' | 'urgent';

/** Normalized `[0, 1]` static facial expression scores computed from a single frame. */
export interface StaticBlendshapeScores {
  /** Raised-eyebrow question marker (ÖGS yes/no question cue). */
  question: number;
  /** Warm Duchenne smile score coupling mouth smile with eye/cheek squint. */
  positive: number;
  /** Furrowed brow tension or distress (brow inner-up + mouth frown) score. */
  urgent: number;
}

/** Combined facial expression state shared across downstream classifiers and UI. */
export interface FacialExpressionState {
  sentenceType: SentenceType;
  tone: EmotionalTone;
  scores: StaticBlendshapeScores;
  headShakeActive: boolean;
  /** Strength in `[0, 1]` of the cue that decided `sentenceType` / `tone`. */
  confidence: number;
}

/**
 * Formula weights for static blendshape scoring.
 *
 * Kept as named constants so empirical calibration against live webcam data
 * requires only localized weight adjustments.
 *
 * Note on ÖGS linguistics: Story #26 scopes raised eyebrows to `question`
 * (yes/no questions) and furrowed brows to `urgent`; ÖGS wh-questions with
 * furrowed brows are deferred to future grammar work.
 */
export const EXPRESSION_SCORE_WEIGHTS = {
  question: {
    browInnerUp: 0.5,
    browOuterUp: 0.35,
    eyeWide: 0.15,
    browDownSuppression: 1.5,
  },
  positive: {
    mouthBase: 0.4,
    duchenneBoost: 0.6,
    eyeSquint: 0.5,
    cheekSquint: 0.5,
  },
  urgent: {
    browDownBase: 0.7,
    browDownReinforcement: 0.3,
    reinforcementNoseSneer: 0.5,
    reinforcementEyeSquint: 0.5,
    noseSneerDirect: 0.15,
  },
} as const;

/** Clamps finite values to `[0, 1]` and maps non-finite or non-positive values to `0`. */
function clamp01(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/**
 * Computes normalized `[0, 1]` static facial expression scores (`question`,
 * `positive`, `urgent`) from a single `TrackingFrame`'s MediaPipe blendshapes.
 *
 * Bilateral `*Left`/`*Right` pairs are symmetrically averaged `(left + right) / 2`
 * for horizontal mirror invariance, and missing or non-finite categories default
 * to `0`. Returns `null` when `frame` is `null` or when `face` or `blendshapes`
 * are empty.
 */
export function scoreStaticExpressions(
  frame: TrackingFrame | null,
): StaticBlendshapeScores | null {
  if (!frame || frame.face.length === 0 || frame.blendshapes.length === 0) {
    return null;
  }

  let browInnerUp = 0;
  let browOuterUpLeft = 0;
  let browOuterUpRight = 0;
  let browDownLeft = 0;
  let browDownRight = 0;
  let eyeWideLeft = 0;
  let eyeWideRight = 0;
  let mouthSmileLeft = 0;
  let mouthSmileRight = 0;
  let eyeSquintLeft = 0;
  let eyeSquintRight = 0;
  let cheekSquintLeft = 0;
  let cheekSquintRight = 0;
  let noseSneerLeft = 0;
  let noseSneerRight = 0;
  let mouthFrownLeft = 0;
  let mouthFrownRight = 0;

  for (let i = 0; i < frame.blendshapes.length; i++) {
    const entry = frame.blendshapes[i];
    switch (entry.name) {
      case 'browInnerUp':
        browInnerUp = clamp01(entry.score);
        break;
      case 'browOuterUpLeft':
        browOuterUpLeft = clamp01(entry.score);
        break;
      case 'browOuterUpRight':
        browOuterUpRight = clamp01(entry.score);
        break;
      case 'browDownLeft':
        browDownLeft = clamp01(entry.score);
        break;
      case 'browDownRight':
        browDownRight = clamp01(entry.score);
        break;
      case 'eyeWideLeft':
        eyeWideLeft = clamp01(entry.score);
        break;
      case 'eyeWideRight':
        eyeWideRight = clamp01(entry.score);
        break;
      case 'mouthSmileLeft':
        mouthSmileLeft = clamp01(entry.score);
        break;
      case 'mouthSmileRight':
        mouthSmileRight = clamp01(entry.score);
        break;
      case 'eyeSquintLeft':
        eyeSquintLeft = clamp01(entry.score);
        break;
      case 'eyeSquintRight':
        eyeSquintRight = clamp01(entry.score);
        break;
      case 'cheekSquintLeft':
        cheekSquintLeft = clamp01(entry.score);
        break;
      case 'cheekSquintRight':
        cheekSquintRight = clamp01(entry.score);
        break;
      case 'noseSneerLeft':
        noseSneerLeft = clamp01(entry.score);
        break;
      case 'noseSneerRight':
        noseSneerRight = clamp01(entry.score);
        break;
      case 'mouthFrownLeft':
        mouthFrownLeft = clamp01(entry.score);
        break;
      case 'mouthFrownRight':
        mouthFrownRight = clamp01(entry.score);
        break;
      default:
        break;
    }
  }

  const browOuterUp = (browOuterUpLeft + browOuterUpRight) / 2;
  const browDown = (browDownLeft + browDownRight) / 2;
  const eyeWide = (eyeWideLeft + eyeWideRight) / 2;
  const mouthSmile = (mouthSmileLeft + mouthSmileRight) / 2;
  const eyeSquint = (eyeSquintLeft + eyeSquintRight) / 2;
  const cheekSquint = (cheekSquintLeft + cheekSquintRight) / 2;
  const noseSneer = (noseSneerLeft + noseSneerRight) / 2;
  const mouthFrown = (mouthFrownLeft + mouthFrownRight) / 2;

  const qw = EXPRESSION_SCORE_WEIGHTS.question;
  const rawQuestion =
    qw.browInnerUp * browInnerUp +
    qw.browOuterUp * browOuterUp +
    qw.eyeWide * eyeWide;
  const browDownGate = clamp01(1 - qw.browDownSuppression * browDown);
  const question = clamp01(rawQuestion * browDownGate);

  const pw = EXPRESSION_SCORE_WEIGHTS.positive;
  const duchenneEye = pw.eyeSquint * eyeSquint + pw.cheekSquint * cheekSquint;
  const positive = clamp01(mouthSmile * (pw.mouthBase + pw.duchenneBoost * duchenneEye));

  const uw = EXPRESSION_SCORE_WEIGHTS.urgent;
  const tensionReinforcement =
    uw.reinforcementNoseSneer * noseSneer + uw.reinforcementEyeSquint * eyeSquint;
  const furrowed = clamp01(
    browDown * (uw.browDownBase + uw.browDownReinforcement * tensionReinforcement) +
      uw.noseSneerDirect * noseSneer,
  );
  const distress = clamp01(Math.sqrt(browInnerUp * mouthFrown));
  const urgent = clamp01(Math.max(furrowed, distress));

  return { question, positive, urgent };
}
