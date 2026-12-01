import { FilesetResolver, HolisticLandmarker } from '@mediapipe/tasks-vision';
import { selectPreferredDelegate } from './delegateSelector';
import { mapResult } from './mapResult';
import { createParallelWorkerTracker } from './parallelTracker';
import type { Tracker, TrackingDelegate, TrackingMode } from './types';

const base = import.meta.env.BASE_URL;
const WASM_PATH = `${base}mediapipe/wasm`;
const MODEL_PATH = `${base}models/holistic_landmarker.task`;

async function createLandmarker(delegate: TrackingDelegate) {
  const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
  return HolisticLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL_PATH, delegate },
    runningMode: 'VIDEO',
    outputFaceBlendshapes: true,
    outputPoseSegmentationMasks: false,
  });
}

export interface CreateTrackerOptions {
  /** Force a specific execution mode; defaults to parallel Web Workers when supported. */
  mode?: TrackingMode;
  /** Force a specific compute delegate; defaults to device-aware auto-selection. */
  delegate?: TrackingDelegate;
}

/**
 * Load the monolithic Holistic model on the main thread with smart GPU/CPU
 * delegate selection and automatic fallback.
 */
export async function createHolisticTracker(
  options: Pick<CreateTrackerOptions, 'delegate'> = {},
): Promise<Tracker> {
  let delegate: TrackingDelegate = options.delegate ?? selectPreferredDelegate();
  let landmarker: HolisticLandmarker;

  try {
    landmarker = await createLandmarker(delegate);
  } catch (error) {
    if (delegate === 'CPU') throw error;
    console.warn('GPU delegate unavailable, falling back to CPU', error);
    delegate = 'CPU';
    landmarker = await createLandmarker('CPU');
  }

  return {
    delegate,
    mode: 'holistic',
    detectRaw: (video, timestampMs) => landmarker.detectForVideo(video, timestampMs),
    detect: (video, timestampMs) =>
      mapResult(landmarker.detectForVideo(video, timestampMs), timestampMs),
    close: () => landmarker.close(),
  };
}

function supportsParallelWorkers(): boolean {
  return typeof Worker !== 'undefined' && typeof createImageBitmap === 'function';
}

/**
 * Load the local MediaPipe tracking pipeline and return a tracker.
 *
 * Uses 3 parallel Web Workers (HandLandmarker + FaceLandmarker + PoseLandmarkerLite)
 * with device-aware CPU/GPU delegate selection when Workers & ImageBitmap are supported,
 * and falls back seamlessly to the monolithic HolisticLandmarker otherwise.
 */
export async function createTracker(options: CreateTrackerOptions = {}): Promise<Tracker> {
  const preferParallel = options.mode !== 'holistic' && supportsParallelWorkers();

  if (preferParallel) {
    try {
      return await createParallelWorkerTracker({ delegate: options.delegate });
    } catch (error) {
      if (options.mode === 'parallel-workers') throw error;
      console.warn('Parallel worker tracker unavailable, falling back to Holistic', error);
    }
  }

  return createHolisticTracker({ delegate: options.delegate });
}
