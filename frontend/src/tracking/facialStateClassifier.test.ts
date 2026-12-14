import { describe, expect, it } from 'vitest';
import type { FacialExpressionState } from './facialExpressions';
import {
  createFacialStateClassifier,
  DEFAULT_FACIAL_STATE_OPTIONS,
  type FacialStateClassifier,
} from './facialStateClassifier';
import { createHeadShakeDetector } from './headShake';
import type { Blendshape, Landmark, TrackingFrame } from './types';

type Shapes = Record<string, number>;

const NEUTRAL: Shapes = { browInnerUp: 0.02, mouthSmileLeft: 0.02, mouthSmileRight: 0.02 };
const QUESTION: Shapes = { browInnerUp: 0.9, browOuterUpLeft: 0.9, browOuterUpRight: 0.9 };
const WEAK_QUESTION: Shapes = { browInnerUp: 0.7, browOuterUpLeft: 0.7, browOuterUpRight: 0.7 };
const SMILE: Shapes = {
  mouthSmileLeft: 0.9,
  mouthSmileRight: 0.9,
  eyeSquintLeft: 0.8,
  eyeSquintRight: 0.8,
  cheekSquintLeft: 0.8,
  cheekSquintRight: 0.8,
};
const FURROW: Shapes = {
  browDownLeft: 0.9,
  browDownRight: 0.9,
  noseSneerLeft: 0.6,
  noseSneerRight: 0.6,
  eyeSquintLeft: 0.6,
  eyeSquintRight: 0.6,
};
/** Distress (browInnerUp + frown) is urgent and keeps question high: both cues at once. */
const QUESTION_AND_URGENT: Shapes = { ...QUESTION, mouthFrownLeft: 0.9, mouthFrownRight: 0.9 };

const EYE_SPAN = 0.1;
const FACE_HEIGHT = 0.16;

/** 478-landmark face whose 2D yaw proxy equals `yaw` (see headShake.ts). */
function faceAt(yaw = 0): Landmark[] {
  const face: Landmark[] = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 }));
  const top = 0.5 - FACE_HEIGHT / 2;
  face[33] = { x: 0.5 - EYE_SPAN / 2, y: top + FACE_HEIGHT * 0.35, z: 0, visibility: 1 };
  face[263] = { x: 0.5 + EYE_SPAN / 2, y: top + FACE_HEIGHT * 0.35, z: 0, visibility: 1 };
  face[1] = { x: 0.5 + yaw * EYE_SPAN, y: top + FACE_HEIGHT * 0.5, z: 0, visibility: 1 };
  face[10] = { x: 0.5, y: top, z: 0, visibility: 1 };
  face[152] = { x: 0.5, y: top + FACE_HEIGHT, z: 0, visibility: 1 };
  return face;
}

function frame(timestampMs: number, shapes: Shapes, yaw = 0): TrackingFrame {
  const blendshapes: Blendshape[] = Object.entries(shapes).map(([name, score]) => ({ name, score }));
  return { timestampMs, face: faceAt(yaw), blendshapes, pose: [], leftHand: [], rightHand: [] };
}

interface Sample {
  t: number;
  state: FacialExpressionState | null;
}

/** Feed frames at `fps` for t in [fromMs, toMs). */
function run(
  c: FacialStateClassifier,
  shapesAt: (t: number) => Shapes,
  { fps = 30, fromMs = 0, toMs = 1000, yawAt = (_t: number): number => 0 } = {},
): Sample[] {
  const out: Sample[] = [];
  const step = 1000 / fps;
  for (let t = fromMs; t < toMs; t += step) {
    out.push({ t, state: c.update(frame(t, shapesAt(t), yawAt(t))) });
  }
  return out;
}

const shakeYaw = (t: number) => 0.2 * Math.sin((2 * Math.PI * 3 * t) / 1000);
const last = (s: Sample[]) => s[s.length - 1].state!;

describe('facial state classifier', () => {
  it('reports a neutral statement for a resting face', () => {
    const samples = run(createFacialStateClassifier(), () => NEUTRAL);
    for (const { state } of samples) {
      expect(state).toMatchObject({ sentenceType: 'statement', tone: 'neutral', headShakeActive: false });
    }
  });

  it('ignores a single-frame spike', () => {
    const c = createFacialStateClassifier();
    const samples = run(c, (t) => (Math.abs(t - 500) < 1 ? { ...QUESTION, ...SMILE, ...FURROW } : NEUTRAL));
    for (const { state } of samples) {
      expect(state).toMatchObject({ sentenceType: 'statement', tone: 'neutral' });
    }
  });

  it('ignores brief mouthing flashes of smile and frown', () => {
    const c = createFacialStateClassifier();
    const flash = (t: number): Shapes => {
      if (t >= 300 && t < 460) return SMILE;
      if (t >= 700 && t < 860) return { browInnerUp: 0.4, mouthFrownLeft: 0.9, mouthFrownRight: 0.9 };
      return NEUTRAL;
    };
    for (const { state } of run(c, flash, { toMs: 1500 })) {
      expect(state!.tone).toBe('neutral');
    }
  });

  it('activates a sustained cue after its enter time', () => {
    const samples = run(createFacialStateClassifier(), (t) => (t >= 200 ? QUESTION : NEUTRAL));
    const first = samples.find((s) => s.state!.sentenceType === 'question')!;
    expect(first).toBeDefined();
    expect(first.t - 200).toBeGreaterThanOrEqual(DEFAULT_FACIAL_STATE_OPTIONS.question.enterMs);
    expect(last(samples).sentenceType).toBe('question');
  });

  it('keeps an active cue through a brief dip', () => {
    const c = createFacialStateClassifier();
    run(c, () => QUESTION, { toMs: 500 });
    const dip = run(c, (t) => (t < 600 ? NEUTRAL : QUESTION), { fromMs: 500, toMs: 1000 });
    for (const { state } of dip) expect(state!.sentenceType).toBe('question');
  });

  it('deactivates a cue after its exit time', () => {
    const c = createFacialStateClassifier();
    run(c, () => QUESTION, { toMs: 500 });
    const after = run(c, () => NEUTRAL, { fromMs: 500, toMs: 1200 });
    expect(last(after).sentenceType).toBe('statement');
  });

  it('activates after about the same elapsed time at 30 and 15 FPS', () => {
    const activation = (fps: number) =>
      run(createFacialStateClassifier(), (t) => (t >= 200 ? SMILE : NEUTRAL), { fps }).find(
        (s) => s.state!.tone === 'positive',
      )!.t;
    expect(Math.abs(activation(30) - activation(15))).toBeLessThanOrEqual(1000 / 15);
  });

  it('reports negation on exactly the frames the head-shake detector is active', () => {
    const c = createFacialStateClassifier();
    const detector = createHeadShakeDetector();
    let sawNegation = false;
    for (let t = 0; t < 2500; t += 1000 / 30) {
      const f = frame(t, NEUTRAL, t < 1200 ? shakeYaw(t) : 0);
      const state = c.update(f)!;
      const active = detector.update(f).active;
      expect(state.sentenceType === 'negation').toBe(active);
      expect(state.headShakeActive).toBe(active);
      if (active) {
        sawNegation = true;
        expect(state.confidence).toBeGreaterThan(0);
      }
    }
    expect(sawNegation).toBe(true);
  });

  it('gives negation precedence over question and suppresses urgent', () => {
    const c = createFacialStateClassifier();
    run(c, () => QUESTION_AND_URGENT, { toMs: 500 });
    const samples = run(c, () => QUESTION_AND_URGENT, { fromMs: 500, toMs: 1500, yawAt: shakeYaw });
    const negations = samples.filter((s) => s.state!.sentenceType === 'negation');
    expect(negations.length).toBeGreaterThan(0);
    for (const { state } of samples) {
      expect(state!.sentenceType).not.toBe('statement');
      expect(state!.tone).not.toBe('urgent');
    }
  });

  it('gives question precedence over statement and suppresses urgent', () => {
    const samples = run(createFacialStateClassifier(), () => QUESTION_AND_URGENT);
    const state = last(samples);
    expect(state.scores.urgent).toBeGreaterThan(DEFAULT_FACIAL_STATE_OPTIONS.urgent.enter);
    expect(state.sentenceType).toBe('question');
    expect(state.tone).toBe('neutral');
  });

  it('restores urgent without a new enter delay once the question ends', () => {
    const c = createFacialStateClassifier();
    run(c, () => QUESTION_AND_URGENT, { toMs: 500 });
    // Furrow keeps urgent on and gates question off.
    const after = run(c, () => FURROW, { fromMs: 500, toMs: 1000 });
    expect(last(after)).toMatchObject({ sentenceType: 'statement', tone: 'urgent' });
  });

  it('reports an urgent statement', () => {
    const state = last(run(createFacialStateClassifier(), () => FURROW));
    expect(state).toMatchObject({ sentenceType: 'statement', tone: 'urgent' });
  });

  it('picks the stronger of positive and urgent in a statement', () => {
    const state = last(run(createFacialStateClassifier(), () => ({ ...SMILE, ...FURROW })));
    expect(state.sentenceType).toBe('statement');
    expect(state.tone).toBe(state.scores.positive >= state.scores.urgent ? 'positive' : 'urgent');
  });

  it('keeps confidence finite and in [0, 1]', () => {
    const c = createFacialStateClassifier();
    const mix = [NEUTRAL, QUESTION, SMILE, FURROW, QUESTION_AND_URGENT];
    const samples = run(c, (t) => mix[Math.floor(t / 300) % mix.length], { toMs: 3000, yawAt: shakeYaw });
    for (const { state } of samples) {
      expect(Number.isFinite(state!.confidence)).toBe(true);
      expect(state!.confidence).toBeGreaterThanOrEqual(0);
      expect(state!.confidence).toBeLessThanOrEqual(1);
    }
  });

  it('gives a stronger eyebrow raise higher confidence', () => {
    const strong = last(run(createFacialStateClassifier(), () => QUESTION));
    const weak = last(run(createFacialStateClassifier(), () => WEAK_QUESTION));
    expect(weak.sentenceType).toBe('question');
    expect(strong.confidence).toBeGreaterThan(weak.confidence);
  });
});

describe('facial state reset', () => {
  it.each([
    ['null frame', () => null],
    ['empty face', (t: number) => ({ ...frame(t, QUESTION), face: [] })],
    ['empty blendshapes', (t: number) => ({ ...frame(t, QUESTION), blendshapes: [] })],
  ])('returns null on %s', (_name, lost) => {
    const c = createFacialStateClassifier();
    expect(last(run(c, () => QUESTION, { toMs: 500 })).sentenceType).toBe('question');
    expect(c.update(lost(500))).toBeNull();
  });

  it('does not carry cues over after the face returns', () => {
    const c = createFacialStateClassifier();
    run(c, () => QUESTION, { toMs: 500 });
    expect(c.update(null)).toBeNull();
    const back = run(c, () => QUESTION, { fromMs: 533, toMs: 1000 });
    expect(back[0].state!.sentenceType).toBe('statement');
    const first = back.find((s) => s.state!.sentenceType === 'question')!;
    expect(first.t - 533).toBeGreaterThanOrEqual(DEFAULT_FACIAL_STATE_OPTIONS.question.enterMs);
  });

  it('starts from a neutral statement after an explicit reset', () => {
    const c = createFacialStateClassifier();
    run(c, () => FURROW, { toMs: 500 });
    c.reset();
    expect(c.update(frame(533, FURROW))).toMatchObject({ sentenceType: 'statement', tone: 'neutral' });
  });

  it('discards history across a timestamp gap', () => {
    const c = createFacialStateClassifier();
    run(c, () => QUESTION, { toMs: 500 });
    expect(c.update(frame(2000, QUESTION))!.sentenceType).toBe('statement');
  });
});

describe('facial state classification cost', () => {
  it('classifies a frame in under 0.5 ms on average', () => {
    const c = createFacialStateClassifier();
    const frames = Array.from({ length: 3000 }, (_, i) => {
      const t = i * (1000 / 30);
      return frame(t, [NEUTRAL, QUESTION, SMILE, FURROW][Math.floor(i / 20) % 4], shakeYaw(t));
    });
    const start = performance.now();
    for (const f of frames) c.update(f);
    const avg = (performance.now() - start) / frames.length;
    expect(avg).toBeLessThan(0.5);
  });
});
