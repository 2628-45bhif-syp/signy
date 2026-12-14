import {
  scoreStaticExpressions,
  type EmotionalTone,
  type FacialExpressionState,
  type SentenceType,
} from './facialExpressions';
import {
  createHeadShakeDetector,
  DEFAULT_HEAD_SHAKE_OPTIONS,
  type HeadShakeOptions,
} from './headShake';
import type { TrackingFrame } from './types';

/** Entry/exit hysteresis for one facial cue. Times are in milliseconds. */
export interface CueHysteresis {
  /** Smoothed score at or above which the cue starts its enter dwell. */
  enter: number;
  /** Smoothed score below which an active cue starts its exit dwell (< enter). */
  exit: number;
  /** Time the score must stay >= enter before the cue activates. */
  enterMs: number;
  /** Time the score must stay < exit before the cue deactivates. */
  exitMs: number;
}

export interface FacialStateOptions {
  question: CueHysteresis;
  /** Longer enter dwell than `question`: mouth-driven, prone to mouthing flashes. */
  positive: CueHysteresis;
  /** Longer enter dwell than `question`: partly mouth-driven (frown). */
  urgent: CueHysteresis;
  /** EMA time constant for the static scores (frame-rate independent). */
  tauMs: number;
  /** Options for the internal head-shake detector. */
  headShake: Partial<HeadShakeOptions>;
}

export const DEFAULT_FACIAL_STATE_OPTIONS: FacialStateOptions = {
  question: { enter: 0.45, exit: 0.3, enterMs: 150, exitMs: 200 },
  positive: { enter: 0.4, exit: 0.25, enterMs: 250, exitMs: 200 },
  urgent: { enter: 0.45, exit: 0.3, enterMs: 250, exitMs: 200 },
  tauMs: 80,
  headShake: {},
};

export interface FacialStateClassifier {
  /** Classify one frame. Returns `null` (and resets) when no face or blendshapes are present. */
  update(frame: TrackingFrame | null): FacialExpressionState | null;
  /** Discard all smoothing, hysteresis and head-shake history. */
  reset(): void;
}

interface Gate {
  on: boolean;
  /** Timestamp the score first crossed the pending threshold, NaN if none. */
  since: number;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return value >= 1 ? 1 : value;
}

function stepGate(g: Gate, score: number, now: number, h: CueHysteresis): void {
  const crossing = g.on ? score < h.exit : score >= h.enter;
  if (!crossing) {
    g.since = NaN;
    return;
  }
  if (Number.isNaN(g.since)) g.since = now;
  if (now - g.since >= (g.on ? h.exitMs : h.enterMs)) {
    g.on = !g.on;
    g.since = NaN;
  }
}

/**
 * Stateful facial state classifier combining static blendshape scores and
 * lateral head-shake detection into a flicker-free `FacialExpressionState`.
 *
 * Scores are EMA-smoothed and each cue is gated by time-based entry/exit
 * hysteresis. Precedence: negation > question > statement; `urgent` tone is
 * suppressed while a question or negation is active.
 */
export function createFacialStateClassifier(
  options: Partial<FacialStateOptions> = {},
): FacialStateClassifier {
  const o: FacialStateOptions = { ...DEFAULT_FACIAL_STATE_OPTIONS, ...options };
  const shakeOptions: HeadShakeOptions = { ...DEFAULT_HEAD_SHAKE_OPTIONS, ...o.headShake };
  const headShake = createHeadShakeDetector(shakeOptions);

  const question: Gate = { on: false, since: NaN };
  const positive: Gate = { on: false, since: NaN };
  const urgent: Gate = { on: false, since: NaN };
  let hasLast = false;
  let lastT = 0;
  let emaQuestion = 0;
  let emaPositive = 0;
  let emaUrgent = 0;
  let peakShakeAmplitude = 0;

  function resetSmoothing(): void {
    hasLast = false;
    for (const g of [question, positive, urgent]) {
      g.on = false;
      g.since = NaN;
    }
  }

  function reset(): void {
    resetSmoothing();
    headShake.reset();
    peakShakeAmplitude = 0;
  }

  function update(frame: TrackingFrame | null): FacialExpressionState | null {
    const raw = scoreStaticExpressions(frame);
    if (!frame || !raw) {
      reset();
      return null;
    }

    const now = frame.timestampMs;
    const dt = now - lastT;
    // Same staleness rule as the head-shake detector, which resets itself here too.
    if (hasLast && (dt <= 0 || dt > shakeOptions.gapMs)) resetSmoothing();

    if (hasLast) {
      const alpha = 1 - Math.exp(-dt / o.tauMs);
      emaQuestion += alpha * (raw.question - emaQuestion);
      emaPositive += alpha * (raw.positive - emaPositive);
      emaUrgent += alpha * (raw.urgent - emaUrgent);
    } else {
      emaQuestion = raw.question;
      emaPositive = raw.positive;
      emaUrgent = raw.urgent;
    }
    hasLast = true;
    lastT = now;

    stepGate(question, emaQuestion, now, o.question);
    stepGate(positive, emaPositive, now, o.positive);
    stepGate(urgent, emaUrgent, now, o.urgent);

    const shake = headShake.update(frame);
    // Detector clears its window after a trigger, so latch the peak while active.
    peakShakeAmplitude = shake.active ? Math.max(peakShakeAmplitude, shake.amplitude) : 0;

    const sentenceType: SentenceType = shake.active
      ? 'negation'
      : question.on
        ? 'question'
        : 'statement';

    let tone: EmotionalTone = 'neutral';
    if (positive.on && (sentenceType !== 'statement' || !urgent.on || emaPositive >= emaUrgent)) {
      tone = 'positive';
    } else if (urgent.on && sentenceType === 'statement') {
      tone = 'urgent';
    }

    let confidence: number;
    if (sentenceType === 'negation') {
      confidence = peakShakeAmplitude / (2 * shakeOptions.minAmplitude);
    } else if (sentenceType === 'question') {
      confidence = emaQuestion;
    } else if (tone === 'positive') {
      confidence = emaPositive;
    } else if (tone === 'urgent') {
      confidence = emaUrgent;
    } else {
      confidence = 1 - Math.max(emaQuestion, emaPositive, emaUrgent);
    }

    return {
      sentenceType,
      tone,
      scores: { question: emaQuestion, positive: emaPositive, urgent: emaUrgent },
      headShakeActive: shake.active,
      confidence: clamp01(confidence),
    };
  }

  return { update, reset };
}
