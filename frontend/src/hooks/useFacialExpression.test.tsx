import { renderHook } from '@testing-library/react';
import { StrictMode, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import type { FacialExpressionState } from '../tracking/facialExpressions';
import {
  DEFAULT_FACIAL_STATE_OPTIONS,
  type FacialStateOptions,
} from '../tracking/facialStateClassifier';
import type { Blendshape, Landmark, TrackingFrame } from '../tracking/types';
import { useFacialExpression } from './useFacialExpression';

type Shapes = Record<string, number>;

const NEUTRAL: Shapes = { browInnerUp: 0.02, mouthSmileLeft: 0.02, mouthSmileRight: 0.02 };
const QUESTION: Shapes = { browInnerUp: 0.9, browOuterUpLeft: 0.9, browOuterUpRight: 0.9 };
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

const EYE_SPAN = 0.1;
const FACE_HEIGHT = 0.16;
const FRAME_STEP_MS = 1000 / 30;

/** Builds a 478-landmark face whose 2D yaw proxy equals `yaw` (see headShake.ts). */
function faceAt(yaw = 0): Landmark[] {
  const face: Landmark[] = Array.from({ length: 478 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 1,
  }));
  const top = 0.5 - FACE_HEIGHT / 2;
  face[33] = { x: 0.5 - EYE_SPAN / 2, y: top + FACE_HEIGHT * 0.35, z: 0, visibility: 1 };
  face[263] = { x: 0.5 + EYE_SPAN / 2, y: top + FACE_HEIGHT * 0.35, z: 0, visibility: 1 };
  face[1] = { x: 0.5 + yaw * EYE_SPAN, y: top + FACE_HEIGHT * 0.5, z: 0, visibility: 1 };
  face[10] = { x: 0.5, y: top, z: 0, visibility: 1 };
  face[152] = { x: 0.5, y: top + FACE_HEIGHT, z: 0, visibility: 1 };
  return face;
}

function makeFrame(timestampMs: number, shapes: Shapes, yaw = 0): TrackingFrame {
  const blendshapes: Blendshape[] = Object.entries(shapes).map(([name, score]) => ({
    name,
    score,
  }));
  return {
    timestampMs,
    face: faceAt(yaw),
    blendshapes,
    pose: [],
    leftHand: [],
    rightHand: [],
  };
}

function shakeYaw(t: number): number {
  return 0.2 * Math.sin((2 * Math.PI * 3 * t) / 1000);
}

interface HookProps {
  frame: TrackingFrame | null;
  options?: Partial<FacialStateOptions>;
  tick?: number;
}

function feedSequence(
  rerender: (props: HookProps) => void,
  shapesAt: (t: number) => Shapes,
  {
    fromMs = 0,
    toMs = 600,
    stepMs = FRAME_STEP_MS,
    yawAt = (_t: number): number => 0,
    options,
  }: {
    fromMs?: number;
    toMs?: number;
    stepMs?: number;
    yawAt?: (t: number) => number;
    options?: Partial<FacialStateOptions>;
  } = {},
): void {
  for (let t = fromMs; t < toMs; t += stepMs) {
    rerender({ frame: makeFrame(t, shapesAt(t), yawAt(t)), options });
  }
}

describe('useFacialExpression', () => {
  it('returns null when initialized with a null frame', () => {
    const { result } = renderHook(({ frame }: HookProps) => useFacialExpression(frame), {
      initialProps: { frame: null },
    });

    expect(result.current).toBeNull();
  });

  it('detects a sustained raised-eyebrow question across multiple frames', () => {
    const { result, rerender } = renderHook(
      ({ frame }: HookProps) => useFacialExpression(frame),
      { initialProps: { frame: makeFrame(0, NEUTRAL) as TrackingFrame | null } },
    );

    expect(result.current).toMatchObject({
      sentenceType: 'statement',
      tone: 'neutral',
      headShakeActive: false,
    });

    feedSequence(rerender, () => QUESTION, { fromMs: FRAME_STEP_MS, toMs: 400 });

    expect(result.current).toMatchObject({
      sentenceType: 'question',
      tone: 'neutral',
      headShakeActive: false,
    });
  });

  it('detects a sustained Duchenne smile as positive tone', () => {
    const { result, rerender } = renderHook(
      ({ frame }: HookProps) => useFacialExpression(frame),
      { initialProps: { frame: makeFrame(0, NEUTRAL) as TrackingFrame | null } },
    );

    feedSequence(rerender, () => SMILE, { fromMs: FRAME_STEP_MS, toMs: 600 });

    expect(result.current).toMatchObject({
      sentenceType: 'statement',
      tone: 'positive',
      headShakeActive: false,
    });
  });

  it('detects a sustained furrowed brow as urgent tone', () => {
    const { result, rerender } = renderHook(
      ({ frame }: HookProps) => useFacialExpression(frame),
      { initialProps: { frame: makeFrame(0, NEUTRAL) as TrackingFrame | null } },
    );

    feedSequence(rerender, () => FURROW, { fromMs: FRAME_STEP_MS, toMs: 600 });

    expect(result.current).toMatchObject({
      sentenceType: 'statement',
      tone: 'urgent',
      headShakeActive: false,
    });
  });

  it('detects a lateral head shake as negation with headShakeActive true', () => {
    const { result, rerender } = renderHook(
      ({ frame }: HookProps) => useFacialExpression(frame),
      { initialProps: { frame: makeFrame(0, NEUTRAL, shakeYaw(0)) as TrackingFrame | null } },
    );

    let sawNegation = false;
    for (let t = FRAME_STEP_MS; t < 1500; t += FRAME_STEP_MS) {
      rerender({ frame: makeFrame(t, NEUTRAL, shakeYaw(t)) });
      if (result.current?.sentenceType === 'negation' && result.current.headShakeActive) {
        sawNegation = true;
        break;
      }
    }

    expect(sawNegation).toBe(true);
    expect(result.current).toMatchObject({
      sentenceType: 'negation',
      tone: 'neutral',
      headShakeActive: true,
    });
  });

  it('captures classifier options at mount and ignores later inline option changes', () => {
    const customOptions: Partial<FacialStateOptions> = {
      question: { ...DEFAULT_FACIAL_STATE_OPTIONS.question, enterMs: 60 },
    };

    const { result, rerender } = renderHook(
      ({ frame, options }: HookProps) => useFacialExpression(frame, options),
      {
        initialProps: {
          frame: makeFrame(0, QUESTION) as TrackingFrame | null,
          options: customOptions,
        },
      },
    );

    // Passing a fresh inline options object on every render must not reset history.
    for (let t = FRAME_STEP_MS; t <= 100; t += FRAME_STEP_MS) {
      rerender({
        frame: makeFrame(t, QUESTION),
        options: { question: { ...DEFAULT_FACIAL_STATE_OPTIONS.question, enterMs: 5000 } },
      });
    }

    expect(result.current?.sentenceType).toBe('question');
  });

  describe('immediate face-loss and tracking-stop reset', () => {
    it.each([
      ['null frame', () => null],
      ['empty face array', (t: number) => ({ ...makeFrame(t, QUESTION), face: [] })],
      [
        'empty blendshapes array',
        (t: number) => ({ ...makeFrame(t, QUESTION), blendshapes: [] }),
      ],
    ])('returns null immediately without carry-over on %s', (_label, makeLostFrame) => {
      const observedDuringRender: Array<FacialExpressionState | null> = [];

      const { result, rerender } = renderHook(
        ({ frame }: HookProps) => {
          const state = useFacialExpression(frame);
          observedDuringRender.push(state);
          return state;
        },
        { initialProps: { frame: makeFrame(0, QUESTION) as TrackingFrame | null } },
      );

      feedSequence(rerender, () => QUESTION, { fromMs: FRAME_STEP_MS, toMs: 400 });
      expect(result.current?.sentenceType).toBe('question');

      // Record every render value produced during the transition to the lost frame.
      const beforeLostCount = observedDuringRender.length;
      rerender({ frame: makeLostFrame(400) });

      expect(result.current).toBeNull();
      // The very first render with the lost frame must already emit null (no stale paint).
      expect(observedDuringRender[beforeLostCount]).toBeNull();

      // When a face returns, the first frame must start fresh as neutral statement
      // and require a full enter dwell before re-activating question.
      const returnStart = 433;
      rerender({ frame: makeFrame(returnStart, QUESTION) });
      expect(result.current).toMatchObject({
        sentenceType: 'statement',
        tone: 'neutral',
        headShakeActive: false,
      });

      let firstQuestionTime: number | null = null;
      for (let t = returnStart + FRAME_STEP_MS; t < returnStart + 400; t += FRAME_STEP_MS) {
        rerender({ frame: makeFrame(t, QUESTION) });
        if (firstQuestionTime === null && result.current?.sentenceType === 'question') {
          firstQuestionTime = t;
        }
      }

      expect(firstQuestionTime).not.toBeNull();
      expect(firstQuestionTime! - returnStart).toBeGreaterThanOrEqual(
        DEFAULT_FACIAL_STATE_OPTIONS.question.enterMs,
      );
    });

    it('clears active head-shake history when the face disappears', () => {
      const { result, rerender } = renderHook(
        ({ frame }: HookProps) => useFacialExpression(frame),
        { initialProps: { frame: makeFrame(0, NEUTRAL, shakeYaw(0)) as TrackingFrame | null } },
      );

      let t = FRAME_STEP_MS;
      while (t < 1500 && result.current?.sentenceType !== 'negation') {
        rerender({ frame: makeFrame(t, NEUTRAL, shakeYaw(t)) });
        t += FRAME_STEP_MS;
      }
      expect(result.current?.headShakeActive).toBe(true);

      rerender({ frame: { ...makeFrame(t, NEUTRAL), face: [] } });
      expect(result.current).toBeNull();

      rerender({ frame: makeFrame(t + FRAME_STEP_MS, NEUTRAL, 0) });
      expect(result.current).toMatchObject({
        sentenceType: 'statement',
        tone: 'neutral',
        headShakeActive: false,
      });
    });
  });

  describe('duplicate frame reference deduplication', () => {
    it('does not re-feed the same TrackingFrame reference or trigger a dt <= 0 reset', () => {
      const { result, rerender } = renderHook(
        ({ frame }: HookProps) => useFacialExpression(frame),
        { initialProps: { frame: makeFrame(0, QUESTION) } as HookProps },
      );

      // Advance partway through the 150 ms question enter dwell.
      rerender({ frame: makeFrame(33, QUESTION) });
      rerender({ frame: makeFrame(66, QUESTION) });
      const heldFrame = makeFrame(99, QUESTION);
      rerender({ frame: heldFrame });
      expect(result.current?.sentenceType).toBe('statement');

      // Force unrelated re-renders with the exact same frame object reference.
      rerender({ frame: heldFrame, tick: 1 });
      rerender({ frame: heldFrame, tick: 2 });
      rerender({ frame: heldFrame, tick: 3 });

      // If heldFrame had been fed twice, dt === 0 would reset smoothing at t=99 and
      // delay activation until t >= 249. Deduplication preserves activation at t=165.
      rerender({ frame: makeFrame(132, QUESTION) });
      rerender({ frame: makeFrame(165, QUESTION) });

      expect(result.current?.sentenceType).toBe('question');
    });

    it('handles React StrictMode double-invoked effects without resetting classifier state', () => {
      const wrapper = ({ children }: { children: ReactNode }) => (
        <StrictMode>{children}</StrictMode>
      );

      const { result, rerender } = renderHook(
        ({ frame }: HookProps) => useFacialExpression(frame),
        {
          initialProps: { frame: makeFrame(0, QUESTION) as TrackingFrame | null },
          wrapper,
        },
      );

      for (let t = 33; t <= 165; t += 33) {
        rerender({ frame: makeFrame(t, QUESTION) });
      }

      expect(result.current).toMatchObject({
        sentenceType: 'question',
        tone: 'neutral',
        headShakeActive: false,
      });
    });
  });

  describe('reference and render stability', () => {
    it('preserves object reference and schedules zero extra renders while discrete state is unchanged', () => {
      let renderCount = 0;

      const { result, rerender } = renderHook(
        ({ frame }: HookProps) => {
          renderCount += 1;
          return useFacialExpression(frame);
        },
        { initialProps: { frame: makeFrame(0, NEUTRAL) as TrackingFrame | null } },
      );

      const initialState = result.current;
      expect(initialState).not.toBeNull();
      expect(initialState).toMatchObject({
        sentenceType: 'statement',
        tone: 'neutral',
        headShakeActive: false,
      });

      const rendersBeforeNeutralDrift = renderCount;
      const neutralFrameCount = 10;

      // Drift blendshape scores below threshold on every frame; discrete state stays unchanged.
      for (let i = 1; i <= neutralFrameCount; i++) {
        const score = 0.02 + i * 0.02;
        rerender({
          frame: makeFrame(i * FRAME_STEP_MS, {
            browInnerUp: score,
            mouthSmileLeft: score,
            mouthSmileRight: score,
          }),
        });
        expect(result.current).toBe(initialState);
      }

      // Exactly 1 render per rerender() call, zero follow-up renders from the hook.
      expect(renderCount).toBe(rendersBeforeNeutralDrift + neutralFrameCount);

      // Transition to an active question emits a new FacialExpressionState reference.
      feedSequence(rerender, () => QUESTION, { fromMs: 400, toMs: 700 });
      const questionState = result.current;
      expect(questionState).not.toBeNull();
      expect(questionState).not.toBe(initialState);
      expect(questionState?.sentenceType).toBe('question');

      // Continue feeding active question frames with drifting high scores.
      const rendersBeforeQuestionDrift = renderCount;
      const questionFrameCount = 10;
      for (let i = 1; i <= questionFrameCount; i++) {
        const brow = 0.75 + (i % 4) * 0.05;
        rerender({
          frame: makeFrame(700 + i * FRAME_STEP_MS, {
            browInnerUp: brow,
            browOuterUpLeft: brow,
            browOuterUpRight: brow,
          }),
        });
        expect(result.current).toBe(questionState);
      }

      expect(renderCount).toBe(rendersBeforeQuestionDrift + questionFrameCount);
    });
  });

  describe('lifecycle isolation', () => {
    it('starts with a clean classifier after unmount and remount', () => {
      const firstMount = renderHook(({ frame }: HookProps) => useFacialExpression(frame), {
        initialProps: { frame: makeFrame(0, QUESTION) as TrackingFrame | null },
      });

      feedSequence(firstMount.rerender, () => QUESTION, { fromMs: FRAME_STEP_MS, toMs: 400 });
      expect(firstMount.result.current?.sentenceType).toBe('question');

      firstMount.unmount();

      const secondMount = renderHook(({ frame }: HookProps) => useFacialExpression(frame), {
        initialProps: { frame: makeFrame(433, QUESTION) as TrackingFrame | null },
      });

      expect(secondMount.result.current).toMatchObject({
        sentenceType: 'statement',
        tone: 'neutral',
        headShakeActive: false,
      });
    });

    it('isolates classifier state between concurrently mounted consumers', () => {
      const consumerA = renderHook(({ frame }: HookProps) => useFacialExpression(frame), {
        initialProps: { frame: makeFrame(0, QUESTION) as TrackingFrame | null },
      });
      const consumerB = renderHook(({ frame }: HookProps) => useFacialExpression(frame), {
        initialProps: { frame: makeFrame(0, NEUTRAL) as TrackingFrame | null },
      });

      feedSequence(consumerA.rerender, () => QUESTION, { fromMs: FRAME_STEP_MS, toMs: 400 });
      feedSequence(consumerB.rerender, () => NEUTRAL, { fromMs: FRAME_STEP_MS, toMs: 400 });

      expect(consumerA.result.current?.sentenceType).toBe('question');
      expect(consumerB.result.current?.sentenceType).toBe('statement');
    });
  });
});
