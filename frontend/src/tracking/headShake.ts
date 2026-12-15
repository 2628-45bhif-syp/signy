import { NOSE_TIP } from './hands';
import type { Landmark, TrackingFrame } from './types';

/** MediaPipe face mesh indices used by the head-shake detector. */
const LEFT_EYE_OUTER = 33;
const RIGHT_EYE_OUTER = 263;
const FOREHEAD = 10;
const CHIN = 152;

const EPSILON = 1e-6;

export interface HeadShakeOptions {
  /** Sliding window length in milliseconds. */
  windowMs: number;
  /** Ring buffer size; samples beyond it overwrite the oldest (shortens the window at very high fps). */
  capacity: number;
  /** EMA time constant in milliseconds (frame-rate independent smoothing). */
  tauMs: number;
  /** Minimum yaw peak-to-peak amplitude (in eye-span units) to trigger. */
  minAmplitude: number;
  /** Minimum swing back from an extremum to count a direction reversal. */
  minSwing: number;
  /** Minimum direction reversals within the window to trigger. */
  minReversals: number;
  /** Reject when pitch peak-to-peak >= maxPitchRatio * yaw peak-to-peak (nod dominates). */
  maxPitchRatio: number;
  /** Time a detection stays active after the last trigger. */
  holdMs: number;
  /** Frame gap above which all history is discarded. */
  gapMs: number;
}

export const DEFAULT_HEAD_SHAKE_OPTIONS: HeadShakeOptions = {
  windowMs: 900,
  capacity: 64,
  tauMs: 35,
  minAmplitude: 0.12,
  minSwing: 0.04,
  minReversals: 2,
  maxPitchRatio: 1,
  holdMs: 500,
  gapMs: 250,
};

/**
 * Detector output. The same object is returned and mutated on every update;
 * copy fields to keep values across frames.
 */
export interface HeadShakeResult {
  /** True from a detected shake until `holdMs` after the last trigger. */
  active: boolean;
  /** Smoothed yaw peak-to-peak amplitude in the current window. */
  amplitude: number;
  /** Yaw direction reversals in the current window. */
  reversals: number;
}

export interface HeadShakeDetector {
  update(frame: TrackingFrame | null): HeadShakeResult;
  reset(): void;
}

/**
 * Translation- and distance-invariant 2D yaw proxy: nose offset from the eye
 * midpoint in units of outer-eye span. NaN if the landmarks are unusable.
 */
export function yawProxy(face: Landmark[]): number {
  const nose = face[NOSE_TIP];
  const left = face[LEFT_EYE_OUTER];
  const right = face[RIGHT_EYE_OUTER];
  if (!nose || !left || !right) return NaN;
  const span = Math.abs(right.x - left.x);
  if (span < EPSILON) return NaN;
  return (nose.x - (left.x + right.x) / 2) / span;
}

/**
 * 2D pitch proxy: nose height between forehead and chin (0 = forehead, 1 = chin).
 * NaN if the landmarks are unusable.
 */
export function pitchProxy(face: Landmark[]): number {
  const nose = face[NOSE_TIP];
  const forehead = face[FOREHEAD];
  const chin = face[CHIN];
  if (!nose || !forehead || !chin) return NaN;
  const height = chin.y - forehead.y;
  if (Math.abs(height) < EPSILON) return NaN;
  return (nose.y - forehead.y) / height;
}

/**
 * Stateful sliding-window lateral head-shake detector. Reads only the face
 * landmarks and timestamp of each frame; allocates nothing per update.
 */
export function createHeadShakeDetector(
  options: Partial<HeadShakeOptions> = {},
): HeadShakeDetector {
  const o: HeadShakeOptions = { ...DEFAULT_HEAD_SHAKE_OPTIONS, ...options };
  const cap = o.capacity;
  const times = new Float64Array(cap);
  const yaws = new Float64Array(cap);
  const pitches = new Float64Array(cap);
  const result: HeadShakeResult = { active: false, amplitude: 0, reversals: 0 };

  let head = 0; // next write index
  let count = 0;
  let hasLast = false;
  let lastT = 0;
  let emaYaw = 0;
  let emaPitch = 0;
  let activeUntil = -Infinity;

  function reset(): void {
    head = 0;
    count = 0;
    hasLast = false;
    activeUntil = -Infinity;
    result.active = false;
    result.amplitude = 0;
    result.reversals = 0;
  }

  function update(frame: TrackingFrame | null): HeadShakeResult {
    const face = frame?.face;
    if (!frame || !face || face.length <= RIGHT_EYE_OUTER) {
      reset();
      return result;
    }
    const yaw = yawProxy(face);
    const pitch = pitchProxy(face);
    if (!Number.isFinite(yaw) || !Number.isFinite(pitch)) {
      reset();
      return result;
    }

    const now = frame.timestampMs;
    const dt = now - lastT;
    if (hasLast && (dt <= 0 || dt > o.gapMs)) reset();

    if (hasLast) {
      const alpha = 1 - Math.exp(-dt / o.tauMs);
      emaYaw += alpha * (yaw - emaYaw);
      emaPitch += alpha * (pitch - emaPitch);
    } else {
      emaYaw = yaw;
      emaPitch = pitch;
    }
    hasLast = true;
    lastT = now;

    times[head] = now;
    yaws[head] = emaYaw;
    pitches[head] = emaPitch;
    head = (head + 1) % cap;
    if (count < cap) count++;

    // Evict samples older than the window.
    const cutoff = now - o.windowMs;
    while (count > 1 && times[(head - count + cap) % cap] < cutoff) count--;

    const start = (head - count + cap) % cap;
    let yawMin = Infinity;
    let yawMax = -Infinity;
    let pitchMin = Infinity;
    let pitchMax = -Infinity;
    // Zig-zag reversal count: direction flips only after a swing >= minSwing.
    let dir = 0;
    let ext = 0;
    let reversals = 0;
    for (let i = 0; i < count; i++) {
      const idx = (start + i) % cap;
      const y = yaws[idx];
      const p = pitches[idx];
      if (p < pitchMin) pitchMin = p;
      if (p > pitchMax) pitchMax = p;
      if (dir === 0) {
        if (i > 0 && y - yawMin >= o.minSwing) {
          dir = 1;
          ext = y;
        } else if (i > 0 && yawMax - y >= o.minSwing) {
          dir = -1;
          ext = y;
        }
      } else if (dir === 1) {
        if (y > ext) ext = y;
        else if (ext - y >= o.minSwing) {
          reversals++;
          dir = -1;
          ext = y;
        }
      } else if (y < ext) ext = y;
      else if (y - ext >= o.minSwing) {
        reversals++;
        dir = 1;
        ext = y;
      }
      if (y < yawMin) yawMin = y;
      if (y > yawMax) yawMax = y;
    }

    const amplitude = yawMax - yawMin;
    const pitchAmplitude = pitchMax - pitchMin;
    result.amplitude = amplitude;
    result.reversals = reversals;

    if (
      amplitude >= o.minAmplitude &&
      reversals >= o.minReversals &&
      pitchAmplitude < o.maxPitchRatio * amplitude
    ) {
      activeUntil = now + o.holdMs;
      // Fresh samples must re-qualify; the same oscillation cannot retrigger.
      count = 0;
    }

    result.active = now < activeUntil;
    return result;
  }

  return { update, reset };
}
