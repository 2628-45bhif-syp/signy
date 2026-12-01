import { describe, expect, it } from 'vitest';
import {
  createHeadShakeDetector,
  DEFAULT_HEAD_SHAKE_OPTIONS,
  pitchProxy,
  yawProxy,
  type HeadShakeDetector,
} from './headShake';
import type { Landmark, TrackingFrame } from './types';

interface Pose {
  /** Yaw proxy value (nose offset in eye spans). */
  yaw?: number;
  /** Pitch proxy value (0 = forehead, 1 = chin). */
  pitch?: number;
  offsetX?: number;
  offsetY?: number;
  scale?: number;
}

const EYE_SPAN = 0.1;
const FACE_HEIGHT = 0.16;
const TAU = 2 * Math.PI;

/** Deterministic jitter source in [-amount, amount]. */
function jitterSource(amount: number, seed = 1): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 2 ** 32 - 0.5) * 2 * amount;
  };
}

/** Build a 478-landmark face whose yaw/pitch proxies equal the requested pose. */
function faceAt(
  { yaw = 0, pitch = 0.5, offsetX = 0, offsetY = 0, scale = 1 }: Pose,
  jitter: () => number = () => 0,
): Landmark[] {
  const cx = 0.5 + offsetX;
  const cy = 0.5 + offsetY;
  const span = EYE_SPAN * scale;
  const height = FACE_HEIGHT * scale;
  const top = cy - height / 2;
  const face: Landmark[] = Array.from({ length: 478 }, () => ({ x: cx, y: cy, z: 0, visibility: 1 }));
  const set = (i: number, x: number, y: number) => {
    face[i] = { x: x + jitter(), y: y + jitter(), z: 0, visibility: 1 };
  };
  set(33, cx - span / 2, top + height * 0.35);
  set(263, cx + span / 2, top + height * 0.35);
  set(1, cx + yaw * span, top + pitch * height);
  set(10, cx, top);
  set(152, cx, top + height);
  return face;
}

const frameAt = (timestampMs: number, face: Landmark[]): TrackingFrame => ({
  timestampMs,
  face,
  blendshapes: [],
  pose: [],
  leftHand: [],
  rightHand: [],
});

interface Sample {
  t: number;
  active: boolean;
  amplitude: number;
  reversals: number;
}

/** Feed frames at `fps` for t in [fromMs, toMs) and copy each (reused) result. */
function run(
  detector: HeadShakeDetector,
  poseAt: (t: number) => Pose,
  { fps = 30, fromMs = 0, toMs = 1000, shiftMs = 0, jitter = 0, seed = 1 } = {},
): Sample[] {
  const noise = jitterSource(jitter, seed);
  const out: Sample[] = [];
  const step = 1000 / fps;
  for (let t = fromMs; t < toMs; t += step) {
    const r = detector.update(frameAt(t + shiftMs, faceAt(poseAt(t), noise)));
    out.push({ t: t + shiftMs, active: r.active, amplitude: r.amplitude, reversals: r.reversals });
  }
  return out;
}

const shake = (hz = 3, amp = 0.2) => (t: number): Pose => ({ yaw: amp * Math.sin((TAU * hz * t) / 1000) });
const anyActive = (samples: Sample[]) => samples.some((s) => s.active);

describe('yaw / pitch proxies', () => {
  it('match the requested pose', () => {
    for (const yaw of [-0.3, 0, 0.25]) {
      expect(yawProxy(faceAt({ yaw }))).toBeCloseTo(yaw, 6);
    }
    expect(pitchProxy(faceAt({ pitch: 0.4 }))).toBeCloseTo(0.4, 6);
  });

  it('are invariant to translation and camera distance', () => {
    const base = faceAt({ yaw: 0.2, pitch: 0.45 });
    const moved = faceAt({ yaw: 0.2, pitch: 0.45, offsetX: 0.2, offsetY: -0.15, scale: 1.8 });
    expect(yawProxy(moved)).toBeCloseTo(yawProxy(base), 6);
    expect(pitchProxy(moved)).toBeCloseTo(pitchProxy(base), 6);
  });

  it('return NaN for degenerate geometry', () => {
    expect(yawProxy(faceAt({ scale: 0 }))).toBeNaN();
    expect(pitchProxy(faceAt({ scale: 0 }))).toBeNaN();
  });
});

describe('lateral head shake detection', () => {
  it.each([20, 30, 60])('detects a 3 Hz side-to-side shake at %i fps', (fps) => {
    const samples = run(createHeadShakeDetector(), shake(), { fps, jitter: 0.0005 });
    const first = samples.find((s) => s.active);
    expect(first).toBeDefined();
    expect(first!.reversals).toBeGreaterThanOrEqual(2);
    expect(first!.amplitude).toBeGreaterThanOrEqual(DEFAULT_HEAD_SHAKE_OPTIONS.minAmplitude);
  });

  it('stays active throughout a sustained shake', () => {
    const samples = run(createHeadShakeDetector(), shake(), { toMs: 2000 });
    const firstIdx = samples.findIndex((s) => s.active);
    expect(firstIdx).toBeGreaterThan(0);
    expect(samples.slice(firstIdx).every((s) => s.active)).toBe(true);
  });

  it('still detects a shake with slight vertical coupling', () => {
    const poseAt = (t: number): Pose => ({
      yaw: 0.2 * Math.sin((TAU * 3 * t) / 1000),
      pitch: 0.5 + 0.03 * Math.sin((TAU * 6 * t) / 1000),
    });
    expect(anyActive(run(createHeadShakeDetector(), poseAt))).toBe(true);
  });

  it('returns the same result object on every update', () => {
    const detector = createHeadShakeDetector();
    const a = detector.update(frameAt(0, faceAt({})));
    const b = detector.update(frameAt(33, faceAt({})));
    const c = detector.update(null);
    expect(b).toBe(a);
    expect(c).toBe(a);
  });
});

describe('false-positive rejection', () => {
  const opts = { toMs: 2000, jitter: 0.001 };

  it('ignores a steady head with landmark jitter', () => {
    expect(anyActive(run(createHeadShakeDetector(), () => ({ yaw: 0.05 }), opts))).toBe(false);
  });

  it('ignores a slow one-directional head turn', () => {
    const drift = (t: number): Pose => ({ yaw: -0.3 + (0.6 * t) / 2000 });
    expect(anyActive(run(createHeadShakeDetector(), drift, opts))).toBe(false);
  });

  it('ignores sideways body sway without head rotation', () => {
    const sway = (t: number): Pose => ({ offsetX: 0.1 * Math.sin((TAU * 3 * t) / 1000) });
    expect(anyActive(run(createHeadShakeDetector(), sway, opts))).toBe(false);
  });

  it('ignores moving toward and away from the camera', () => {
    const ramp = (t: number): Pose => ({ yaw: 0.1, scale: 0.7 + (0.6 * t) / 2000 });
    const pump = (t: number): Pose => ({ yaw: 0.1, scale: 1 + 0.3 * Math.sin((TAU * 3 * t) / 1000) });
    expect(anyActive(run(createHeadShakeDetector(), ramp, opts))).toBe(false);
    expect(anyActive(run(createHeadShakeDetector(), pump, opts))).toBe(false);
  });

  it('rejects a vertical nod even with yaw coupling', () => {
    const yawOnly = (t: number): Pose => ({ yaw: 0.1 * Math.sin((TAU * 3 * t) / 1000) });
    const nod = (t: number): Pose => ({
      ...yawOnly(t),
      pitch: 0.5 + 0.2 * Math.sin((TAU * 3 * t) / 1000),
    });
    // Control: the yaw component alone would trigger, so the pitch check is what rejects.
    expect(anyActive(run(createHeadShakeDetector(), yawOnly, opts))).toBe(true);
    expect(anyActive(run(createHeadShakeDetector(), nod, opts))).toBe(false);
  });
});

describe('active hold (cooldown)', () => {
  it('stays active for holdMs after the trigger, then decays', () => {
    const detector = createHeadShakeDetector();
    const shakeAt = shake();
    const step = 1000 / 30;
    let t = 0;
    while (!detector.update(frameAt(t, faceAt(shakeAt(t)))).active) {
      t += step;
      expect(t).toBeLessThan(1000);
    }
    const triggerT = t;
    const still = faceAt(shakeAt(triggerT));
    const { holdMs } = DEFAULT_HEAD_SHAKE_OPTIONS;
    for (t = triggerT + step; t < triggerT + 1000; t += step) {
      expect(detector.update(frameAt(t, still)).active).toBe(t < triggerT + holdMs);
    }
  });
});

describe('reset on tracking loss', () => {
  // Each half alone has fewer than 2 reversals; combined they trigger.
  const firstHalf = { fromMs: 0, toMs: 200 };
  const secondHalf = { fromMs: 200, toMs: 420 };

  it('control: the two halves combined trigger a shake', () => {
    const detector = createHeadShakeDetector();
    run(detector, shake(), firstHalf);
    expect(anyActive(run(detector, shake(), secondHalf))).toBe(true);
  });

  it('discards history when the face disappears', () => {
    const detector = createHeadShakeDetector();
    run(detector, shake(), firstHalf);
    const lost = detector.update(frameAt(200, []));
    expect(lost).toMatchObject({ active: false, amplitude: 0, reversals: 0 });
    expect(anyActive(run(detector, shake(), { fromMs: 233, toMs: 420 }))).toBe(false);
  });

  it('reports inactive immediately when the face disappears during the hold', () => {
    const detector = createHeadShakeDetector();
    expect(anyActive(run(detector, shake()))).toBe(true);
    expect(detector.update(frameAt(1000, [])).active).toBe(false);
    expect(detector.update(null).active).toBe(false);
  });

  it('discards history across a timestamp gap', () => {
    const detector = createHeadShakeDetector();
    run(detector, shake(), firstHalf);
    expect(anyActive(run(detector, shake(), { ...secondHalf, shiftMs: 300 }))).toBe(false);
  });

  it('discards history when timestamps go backwards', () => {
    const detector = createHeadShakeDetector();
    run(detector, shake(), firstHalf);
    expect(anyActive(run(detector, shake(), { ...secondHalf, shiftMs: -1000 }))).toBe(false);
  });

  it('reset() clears state', () => {
    const detector = createHeadShakeDetector();
    expect(anyActive(run(detector, shake()))).toBe(true);
    detector.reset();
    const r = detector.update(frameAt(1033, faceAt({})));
    expect(r).toMatchObject({ active: false, amplitude: 0, reversals: 0 });
  });
});
