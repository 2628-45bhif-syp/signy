import { useEffect, useState, useSyncExternalStore } from 'react';
import type { FacialExpressionState } from '../tracking/facialExpressions';
import {
  createFacialStateClassifier,
  type FacialStateOptions,
} from '../tracking/facialStateClassifier';
import type { TrackingFrame } from '../tracking/types';

const UNSET = Symbol('unset');

interface FacialExpressionStore {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => FacialExpressionState | null;
  update: (frame: TrackingFrame | null) => void;
}

function hasUsableFaceData(frame: TrackingFrame | null): boolean {
  return frame !== null && frame.face.length > 0 && frame.blendshapes.length > 0;
}

function isSameDiscreteState(
  prev: FacialExpressionState | null,
  next: FacialExpressionState | null,
): boolean {
  if (prev === next) return true;
  if (prev === null || next === null) return false;
  return (
    prev.sentenceType === next.sentenceType &&
    prev.tone === next.tone &&
    prev.headShakeActive === next.headShakeActive
  );
}

function createFacialExpressionStore(
  options?: Partial<FacialStateOptions>,
): FacialExpressionStore {
  const classifier = createFacialStateClassifier(options);
  const listeners = new Set<() => void>();
  let state: FacialExpressionState | null = null;
  let lastFrame: TrackingFrame | null | typeof UNSET = UNSET;

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function getSnapshot(): FacialExpressionState | null {
    return state;
  }

  function update(frame: TrackingFrame | null): void {
    if (frame === lastFrame) return;
    lastFrame = frame;

    const next = classifier.update(frame);
    if (isSameDiscreteState(state, next)) return;

    state = next;
    for (const listener of listeners) {
      listener();
    }
  }

  return { subscribe, getSnapshot, update };
}

function getServerSnapshot(): FacialExpressionState | null {
  return null;
}

/**
 * Classifies a live `TrackingFrame` stream into a hysteresis-smoothed
 * `FacialExpressionState` using a mount-scoped facial state classifier.
 *
 * Returns `null` immediately whenever `frame` is `null` or lacks face
 * landmarks or blendshapes, and clears internal classifier history so a
 * subsequent face never inherits stale cues.
 *
 * To avoid 30 FPS re-renders from continuous EMA score drift, the returned
 * object reference only updates when `null`-ness, `sentenceType`, `tone`, or
 * `headShakeActive` changes; `scores` and `confidence` therefore reflect the
 * snapshot from the frame that triggered the current discrete state.
 *
 * `options` are captured once when the hook mounts; subsequent changes to
 * `options` are ignored so inline option literals do not reset smoothing
 * history.
 */
export function useFacialExpression(
  frame: TrackingFrame | null,
  options?: Partial<FacialStateOptions>,
): FacialExpressionState | null {
  const [store] = useState(() => createFacialExpressionStore(options));
  const snapshot = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    getServerSnapshot,
  );

  useEffect(() => {
    store.update(frame);
  }, [store, frame]);

  return hasUsableFaceData(frame) ? snapshot : null;
}
