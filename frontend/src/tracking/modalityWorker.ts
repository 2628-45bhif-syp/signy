import {
  FaceLandmarker,
  FilesetResolver,
  HandLandmarker,
  PoseLandmarker,
} from '@mediapipe/tasks-vision';
import type { Blendshape, Landmark, TrackingDelegate } from './types';

export type WorkerModality = 'hand' | 'face' | 'pose';

export type WorkerInitMessage = {
  type: 'init';
  id: number;
  modality: WorkerModality;
  wasmPath: string;
  modelPath: string;
  delegate: TrackingDelegate;
};

export type WorkerDetectMessage = {
  type: 'detect';
  id: number;
  bitmap: ImageBitmap;
  timestampMs: number;
};

export type WorkerCloseMessage = {
  type: 'close';
  id: number;
};

export type WorkerRequest = WorkerInitMessage | WorkerDetectMessage | WorkerCloseMessage;

export type HandWorkerPayload = {
  leftHand: Landmark[];
  rightHand: Landmark[];
};

export type FaceWorkerPayload = {
  face: Landmark[];
  blendshapes: Blendshape[];
};

export type PoseWorkerPayload = {
  pose: Landmark[];
};

export type WorkerResponse =
  | { type: 'init-ok'; id: number; delegate: TrackingDelegate }
  | { type: 'detect-ok'; id: number; payload: HandWorkerPayload | FaceWorkerPayload | PoseWorkerPayload }
  | { type: 'close-ok'; id: number }
  | { type: 'error'; id: number; message: string };

interface WorkerScopeLike {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse): void;
}

const workerScope = self as unknown as WorkerScopeLike;

let activeModality: WorkerModality | null = null;
let handLandmarker: HandLandmarker | null = null;
let faceLandmarker: FaceLandmarker | null = null;
let poseLandmarker: PoseLandmarker | null = null;

function disposeLandmarkers() {
  handLandmarker?.close();
  faceLandmarker?.close();
  poseLandmarker?.close();
  handLandmarker = null;
  faceLandmarker = null;
  poseLandmarker = null;
  activeModality = null;
}

async function createModalityLandmarker(
  modality: WorkerModality,
  wasmPath: string,
  modelPath: string,
  delegate: TrackingDelegate,
): Promise<TrackingDelegate> {
  const fileset = await FilesetResolver.forVisionTasks(wasmPath, true);

  const initWithDelegate = async (targetDelegate: TrackingDelegate) => {
    const baseOptions = { modelAssetPath: modelPath, delegate: targetDelegate };
    if (modality === 'hand') {
      handLandmarker = await HandLandmarker.createFromOptions(fileset, {
        baseOptions,
        runningMode: 'VIDEO',
        numHands: 2,
      });
    } else if (modality === 'face') {
      faceLandmarker = await FaceLandmarker.createFromOptions(fileset, {
        baseOptions,
        runningMode: 'VIDEO',
        numFaces: 1,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: false,
      });
    } else {
      poseLandmarker = await PoseLandmarker.createFromOptions(fileset, {
        baseOptions,
        runningMode: 'VIDEO',
        numPoses: 1,
        outputSegmentationMasks: false,
      });
    }
  };

  try {
    await initWithDelegate(delegate);
    return delegate;
  } catch (err) {
    if (delegate === 'CPU') throw err;
    console.warn(`[${modality}-worker] GPU delegate unavailable, falling back to CPU`, err);
    await initWithDelegate('CPU');
    return 'CPU';
  }
}

/**
 * Map `HandLandmarkerResult` to `{ leftHand, rightHand }`.
 *
 * Matches `HolisticLandmarker`'s `leftHandLandmarks` / `rightHandLandmarks`
 * convention directly (`'Left'` -> `leftHand`, `'Right'` -> `rightHand`),
 * verified empirically against `HolisticLandmarker` in `pipeline.perf.test.ts`.
 */
function extractHands(bitmap: ImageBitmap, timestampMs: number): HandWorkerPayload {
  const result = handLandmarker!.detectForVideo(bitmap, timestampMs);
  let leftHand: Landmark[] = [];
  let rightHand: Landmark[] = [];

  for (let i = 0; i < result.landmarks.length; i++) {
    const landmarks = result.landmarks[i];
    const label = result.handedness?.[i]?.[0]?.categoryName;
    if (label === 'Left' && leftHand.length === 0) {
      leftHand = landmarks;
    } else if (label === 'Right' && rightHand.length === 0) {
      rightHand = landmarks;
    } else if (leftHand.length === 0) {
      leftHand = landmarks;
    } else if (rightHand.length === 0) {
      rightHand = landmarks;
    }
  }

  return { leftHand, rightHand };
}

function extractFace(bitmap: ImageBitmap, timestampMs: number): FaceWorkerPayload {
  const result = faceLandmarker!.detectForVideo(bitmap, timestampMs);
  return {
    face: result.faceLandmarks[0] ?? [],
    blendshapes: (result.faceBlendshapes[0]?.categories ?? []).map((c) => ({
      name: c.categoryName,
      score: c.score,
    })),
  };
}

function extractPose(bitmap: ImageBitmap, timestampMs: number): PoseWorkerPayload {
  const result = poseLandmarker!.detectForVideo(bitmap, timestampMs);
  return {
    pose: result.landmarks[0] ?? [],
  };
}

workerScope.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;

  if (msg.type === 'init') {
    try {
      disposeLandmarkers();
      const activeDelegate = await createModalityLandmarker(
        msg.modality,
        msg.wasmPath,
        msg.modelPath,
        msg.delegate,
      );
      activeModality = msg.modality;
      workerScope.postMessage({ type: 'init-ok', id: msg.id, delegate: activeDelegate });
    } catch (err) {
      workerScope.postMessage({
        type: 'error',
        id: msg.id,
        message: err instanceof Error ? err.message : String(err),
      });
    }
    return;
  }

  if (msg.type === 'detect') {
    try {
      let payload: HandWorkerPayload | FaceWorkerPayload | PoseWorkerPayload;
      if (activeModality === 'hand') {
        payload = extractHands(msg.bitmap, msg.timestampMs);
      } else if (activeModality === 'face') {
        payload = extractFace(msg.bitmap, msg.timestampMs);
      } else if (activeModality === 'pose') {
        payload = extractPose(msg.bitmap, msg.timestampMs);
      } else {
        throw new Error('Worker not initialized');
      }
      workerScope.postMessage({ type: 'detect-ok', id: msg.id, payload });
    } catch (err) {
      workerScope.postMessage({
        type: 'error',
        id: msg.id,
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      msg.bitmap.close();
    }
    return;
  }

  if (msg.type === 'close') {
    disposeLandmarkers();
    workerScope.postMessage({ type: 'close-ok', id: msg.id });
  }
};
