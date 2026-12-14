import { describe, expect, it } from 'vitest';
import {
  scoreStaticExpressions,
  type EmotionalTone,
  type FacialExpressionState,
  type SentenceType,
  type StaticBlendshapeScores,
} from './facialExpressions';
import type { Blendshape, Landmark, TrackingFrame } from './types';

const dummyFace = (): Landmark[] => [{ x: 0.5, y: 0.5, z: 0, visibility: 1 }];

const makeFrame = (
  scores: Record<string, number>,
  face: Landmark[] = dummyFace(),
): TrackingFrame => ({
  timestampMs: 0,
  face,
  blendshapes: Object.entries(scores).map(
    ([name, score]): Blendshape => ({ name, score }),
  ),
  pose: [],
  leftHand: [],
  rightHand: [],
});

const expectNormalized = (scores: StaticBlendshapeScores) => {
  for (const value of [scores.question, scores.positive, scores.urgent]) {
    expect(Number.isFinite(value)).toBe(true);
    expect(value).toBeGreaterThanOrEqual(0);
    expect(value).toBeLessThanOrEqual(1);
  }
};

describe('scoreStaticExpressions', () => {
  describe('null and empty frames', () => {
    it('returns null when frame is null', () => {
      expect(scoreStaticExpressions(null)).toBeNull();
    });

    it('returns null when face landmarks are empty', () => {
      const frame = makeFrame({ browInnerUp: 0.9 }, []);
      expect(scoreStaticExpressions(frame)).toBeNull();
    });

    it('returns null when blendshapes are empty', () => {
      const frame = makeFrame({}, dummyFace());
      expect(scoreStaticExpressions(frame)).toBeNull();
    });
  });

  describe('neutral baseline', () => {
    it('keeps question, positive, and urgent near zero for neutral resting blendshapes', () => {
      const neutral = makeFrame({
        browInnerUp: 0.03,
        browOuterUpLeft: 0.02,
        browOuterUpRight: 0.02,
        browDownLeft: 0.03,
        browDownRight: 0.03,
        eyeWideLeft: 0.04,
        eyeWideRight: 0.04,
        mouthSmileLeft: 0.02,
        mouthSmileRight: 0.02,
        eyeSquintLeft: 0.03,
        eyeSquintRight: 0.03,
        cheekSquintLeft: 0.01,
        cheekSquintRight: 0.01,
        noseSneerLeft: 0.01,
        noseSneerRight: 0.01,
        mouthFrownLeft: 0.02,
        mouthFrownRight: 0.02,
      });

      const scores = scoreStaticExpressions(neutral)!;
      expect(scores).not.toBeNull();
      expectNormalized(scores);
      expect(scores.question).toBeLessThan(0.1);
      expect(scores.positive).toBeLessThan(0.1);
      expect(scores.urgent).toBeLessThan(0.1);
    });
  });

  describe('question scoring', () => {
    it('produces a strong question score for raised eyebrows while positive and urgent stay low', () => {
      const raised = makeFrame({
        browInnerUp: 0.9,
        browOuterUpLeft: 0.85,
        browOuterUpRight: 0.85,
        eyeWideLeft: 0.6,
        eyeWideRight: 0.6,
        browDownLeft: 0.02,
        browDownRight: 0.02,
        mouthFrownLeft: 0,
        mouthFrownRight: 0,
      });

      const scores = scoreStaticExpressions(raised)!;
      expectNormalized(scores);
      expect(scores.question).toBeGreaterThan(0.7);
      expect(scores.positive).toBe(0);
      expect(scores.urgent).toBeLessThan(0.05);
    });

    it('boosts question score when eyes widen alongside raised eyebrows', () => {
      const baseRaise = makeFrame({
        browInnerUp: 0.7,
        browOuterUpLeft: 0.6,
        browOuterUpRight: 0.6,
        eyeWideLeft: 0,
        eyeWideRight: 0,
      });
      const wideRaise = makeFrame({
        browInnerUp: 0.7,
        browOuterUpLeft: 0.6,
        browOuterUpRight: 0.6,
        eyeWideLeft: 0.8,
        eyeWideRight: 0.8,
      });

      const baseScores = scoreStaticExpressions(baseRaise)!;
      const wideScores = scoreStaticExpressions(wideRaise)!;
      expect(wideScores.question).toBeGreaterThan(baseScores.question);
    });

    it('suppresses question score when browDown is elevated', () => {
      const cleanRaise = makeFrame({
        browInnerUp: 0.85,
        browOuterUpLeft: 0.8,
        browOuterUpRight: 0.8,
        browDownLeft: 0,
        browDownRight: 0,
      });
      const partiallyFurrowed = makeFrame({
        browInnerUp: 0.85,
        browOuterUpLeft: 0.8,
        browOuterUpRight: 0.8,
        browDownLeft: 0.45,
        browDownRight: 0.45,
      });
      const stronglyFurrowed = makeFrame({
        browInnerUp: 0.85,
        browOuterUpLeft: 0.8,
        browOuterUpRight: 0.8,
        browDownLeft: 0.75,
        browDownRight: 0.75,
      });

      const clean = scoreStaticExpressions(cleanRaise)!;
      const partial = scoreStaticExpressions(partiallyFurrowed)!;
      const strong = scoreStaticExpressions(stronglyFurrowed)!;

      expect(partial.question).toBeLessThan(clean.question * 0.4);
      expect(strong.question).toBe(0);
    });
  });

  describe('positive scoring (Duchenne smile)', () => {
    it('scores a warm Duchenne smile substantially higher than mouth-only movement', () => {
      const duchenne = makeFrame({
        mouthSmileLeft: 0.85,
        mouthSmileRight: 0.85,
        eyeSquintLeft: 0.75,
        eyeSquintRight: 0.75,
        cheekSquintLeft: 0.75,
        cheekSquintRight: 0.75,
      });
      const mouthOnly = makeFrame({
        mouthSmileLeft: 0.85,
        mouthSmileRight: 0.85,
        eyeSquintLeft: 0,
        eyeSquintRight: 0,
        cheekSquintLeft: 0,
        cheekSquintRight: 0,
      });

      const duchenneScores = scoreStaticExpressions(duchenne)!;
      const mouthOnlyScores = scoreStaticExpressions(mouthOnly)!;

      expectNormalized(duchenneScores);
      expectNormalized(mouthOnlyScores);
      expect(duchenneScores.positive).toBeGreaterThan(0.65);
      expect(duchenneScores.positive).toBeGreaterThan(mouthOnlyScores.positive * 1.8);
      expect(duchenneScores.question).toBe(0);
      expect(duchenneScores.urgent).toBe(0);
    });

    it('returns 0 for positive when eye and cheek squint occur without mouthSmile', () => {
      const squintOnly = makeFrame({
        mouthSmileLeft: 0,
        mouthSmileRight: 0,
        eyeSquintLeft: 0.9,
        eyeSquintRight: 0.9,
        cheekSquintLeft: 0.85,
        cheekSquintRight: 0.85,
      });

      const scores = scoreStaticExpressions(squintOnly)!;
      expectNormalized(scores);
      expect(scores.positive).toBe(0);
    });
  });

  describe('urgent scoring', () => {
    it('produces a strong urgent score for furrowed brow tension with low question and positive', () => {
      const furrowed = makeFrame({
        browDownLeft: 0.85,
        browDownRight: 0.85,
        noseSneerLeft: 0.65,
        noseSneerRight: 0.65,
        eyeSquintLeft: 0.6,
        eyeSquintRight: 0.6,
      });

      const scores = scoreStaticExpressions(furrowed)!;
      expectNormalized(scores);
      expect(scores.urgent).toBeGreaterThan(0.7);
      expect(scores.question).toBe(0);
      expect(scores.positive).toBe(0);
    });

    it('produces a strong urgent score for distress (browInnerUp paired with mouthFrown)', () => {
      const distress = makeFrame({
        browInnerUp: 0.85,
        mouthFrownLeft: 0.8,
        mouthFrownRight: 0.8,
      });

      const scores = scoreStaticExpressions(distress)!;
      expectNormalized(scores);
      expect(scores.urgent).toBeGreaterThan(0.75);
      expect(scores.positive).toBe(0);
    });

    it('does not leak pure raised eyebrows into urgent when mouthFrown and browDown are zero', () => {
      const pureRaise = makeFrame({
        browInnerUp: 0.95,
        browOuterUpLeft: 0.9,
        browOuterUpRight: 0.9,
      });

      const scores = scoreStaticExpressions(pureRaise)!;
      expect(scores.urgent).toBe(0);
    });
  });

  describe('mirror invariance', () => {
    it('produces identical scores when Left and Right blendshape values are swapped', () => {
      const original = makeFrame({
        browInnerUp: 0.4,
        browOuterUpLeft: 0.8,
        browOuterUpRight: 0.2,
        browDownLeft: 0.1,
        browDownRight: 0.35,
        eyeWideLeft: 0.7,
        eyeWideRight: 0.15,
        mouthSmileLeft: 0.9,
        mouthSmileRight: 0.3,
        eyeSquintLeft: 0.65,
        eyeSquintRight: 0.2,
        cheekSquintLeft: 0.1,
        cheekSquintRight: 0.75,
        noseSneerLeft: 0.55,
        noseSneerRight: 0.05,
        mouthFrownLeft: 0.6,
        mouthFrownRight: 0.1,
      });
      const mirrored = makeFrame({
        browInnerUp: 0.4,
        browOuterUpLeft: 0.2,
        browOuterUpRight: 0.8,
        browDownLeft: 0.35,
        browDownRight: 0.1,
        eyeWideLeft: 0.15,
        eyeWideRight: 0.7,
        mouthSmileLeft: 0.3,
        mouthSmileRight: 0.9,
        eyeSquintLeft: 0.2,
        eyeSquintRight: 0.65,
        cheekSquintLeft: 0.75,
        cheekSquintRight: 0.1,
        noseSneerLeft: 0.05,
        noseSneerRight: 0.55,
        mouthFrownLeft: 0.1,
        mouthFrownRight: 0.6,
      });

      const originalScores = scoreStaticExpressions(original)!;
      const mirroredScores = scoreStaticExpressions(mirrored)!;

      expect(originalScores).toEqual(mirroredScores);
    });
  });

  describe('missing, non-finite, and out-of-range blendshapes', () => {
    it('defaults missing categories and absent bilateral halves to 0 without throwing', () => {
      const partial = makeFrame({
        mouthSmileLeft: 0.8,
        eyeSquintRight: 0.6,
        unrelatedCategory: 0.95,
      });

      const scores = scoreStaticExpressions(partial)!;
      expectNormalized(scores);
      // mouthSmile = 0.4, eyeSquint = 0.3, cheekSquint = 0 => duchenneEye = 0.15
      expect(scores.positive).toBeCloseTo(0.4 * (0.4 + 0.6 * 0.15), 6);
      expect(scores.question).toBe(0);
      expect(scores.urgent).toBe(0);
    });

    it('treats NaN and +/-Infinity as 0 and clamps finite values to [0, 1]', () => {
      const malformed = makeFrame({
        browInnerUp: Number.NaN,
        browOuterUpLeft: Number.POSITIVE_INFINITY,
        browOuterUpRight: 1.8,
        browDownLeft: Number.NEGATIVE_INFINITY,
        browDownRight: -0.5,
        mouthSmileLeft: 2.5,
        mouthSmileRight: 1.2,
        eyeSquintLeft: Number.NaN,
        eyeSquintRight: -1,
        cheekSquintLeft: 1.4,
        cheekSquintRight: 1.4,
      });

      const scores = scoreStaticExpressions(malformed)!;
      expectNormalized(scores);
      // browOuterUp = (0 + 1) / 2 = 0.5, browDown = 0 => question = 0.35 * 0.5 = 0.175
      expect(scores.question).toBeCloseTo(0.175, 6);
      // mouthSmile = 1, eyeSquint = 0, cheekSquint = 1 => duchenneEye = 0.5 => positive = 0.7
      expect(scores.positive).toBeCloseTo(0.7, 6);
      expect(scores.urgent).toBe(0);
    });
  });

  describe('exported domain types', () => {
    it('supports framework-independent FacialExpressionState construction', () => {
      const sentenceType: SentenceType = 'question';
      const tone: EmotionalTone = 'positive';
      const scores: StaticBlendshapeScores = { question: 0.8, positive: 0.7, urgent: 0.05 };
      const state: FacialExpressionState = {
        sentenceType,
        tone,
        scores,
        headShakeActive: false,
        confidence: 0.8,
      };

      expect(state.sentenceType).toBe('question');
      expect(state.tone).toBe('positive');
      expect(state.headShakeActive).toBe(false);
    });
  });
});
