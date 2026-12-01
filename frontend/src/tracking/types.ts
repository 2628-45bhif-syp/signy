import type {
  HolisticLandmarkerResult,
  NormalizedLandmark,
} from '@mediapipe/tasks-vision';

export type Landmark = NormalizedLandmark;

export interface Blendshape {
  name: string;
  score: number;
}

/**
 * Raw, unpruned tracking result for one video frame (Issue #15).
 *
 * Landmark coordinates are normalized to the frame (x, y in 0..1, z relative).
 * A modality that was not detected is an empty array.
 *
 * Pruning to 42 / 12 / 52 values and the `LandmarkFrame` type from the system
 * spec belong to Issue #14 and will be built from this type.
 *
 * Hand convention: `leftHand` / `rightHand` are the labels reported by the
 * MediaPipe model for the image as it is submitted (no mirroring).
 */
export interface TrackingFrame {
  timestampMs: number;
  /** 478 face landmarks, or empty. */
  face: Landmark[];
  /** 52 face blendshape scores, or empty. */
  blendshapes: Blendshape[];
  /** 33 pose landmarks, or empty. */
  pose: Landmark[];
  /** 21 hand landmarks, or empty. */
  leftHand: Landmark[];
  /** 21 hand landmarks, or empty. */
  rightHand: Landmark[];
}

export type TrackingDelegate = 'GPU' | 'CPU';

export type TrackingMode = 'parallel-workers' | 'holistic';

export type TrackableSource = HTMLVideoElement | HTMLCanvasElement | ImageBitmap;

export interface Tracker {
  /** Delegate that is actively running inference. */
  readonly delegate: TrackingDelegate;
  /** Active tracker execution mode (parallel Web Workers or main-thread Holistic). */
  readonly mode?: TrackingMode;
  /**
   * Detect landmarks in one video frame and return the raw MediaPipe result
   * prior to mapping. `timestampMs` must strictly increase between calls.
   */
  detectRaw?(video: HTMLVideoElement, timestampMs: number): HolisticLandmarkerResult;
  /**
   * Detect landmarks synchronously in one video frame (main-thread fallback).
   * `timestampMs` must strictly increase between calls (use `performance.now()`).
   */
  detect(video: HTMLVideoElement, timestampMs: number): TrackingFrame;
  /**
   * Detect landmarks asynchronously off the main thread (Web Worker pipeline).
   * `timestampMs` must strictly increase between calls.
   */
  detectAsync?(source: TrackableSource, timestampMs: number): Promise<TrackingFrame>;
  close(): void;
}
