import { selectPreferredDelegate } from './delegateSelector';
import type {
  FaceWorkerPayload,
  HandWorkerPayload,
  PoseWorkerPayload,
  WorkerModality,
  WorkerRequest,
  WorkerResponse,
} from './modalityWorker';
import type { TrackableSource, Tracker, TrackingDelegate, TrackingFrame } from './types';

function resolveAssetUrl(relativePath: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const joined = `${base.replace(/\/$/, '')}/${relativePath.replace(/^\//, '')}`;
  if (typeof window !== 'undefined' && window.location?.href) {
    return new URL(joined, window.location.href).href;
  }
  return joined;
}

class ModalityWorkerClient<TPayload> {
  private readonly worker: Worker;
  private nextId = 1;
  private readonly pending = new Map<
    number,
    { resolve: (value: WorkerResponse) => void; reject: (reason: Error) => void }
  >();
  private closed = false;

  constructor(private readonly modality: WorkerModality) {
    this.worker = new Worker(new URL('./modalityWorker.ts', import.meta.url), {
      type: 'module',
    });
    this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const response = event.data;
      const entry = this.pending.get(response.id);
      if (!entry) return;
      this.pending.delete(response.id);
      if (response.type === 'error') {
        entry.reject(new Error(`[${this.modality}-worker] ${response.message}`));
      } else {
        entry.resolve(response);
      }
    };
    this.worker.onerror = (event: ErrorEvent) => {
      const err = new Error(
        `[${this.modality}-worker] ${event.message || 'Worker execution failed'}`,
      );
      for (const entry of this.pending.values()) {
        entry.reject(err);
      }
      this.pending.clear();
    };
  }

  private send(message: WorkerRequest, transfer?: Transferable[]): Promise<WorkerResponse> {
    if (this.closed) {
      return Promise.reject(new Error(`[${this.modality}-worker] Worker is closed`));
    }
    return new Promise((resolve, reject) => {
      this.pending.set(message.id, { resolve, reject });
      if (transfer && transfer.length > 0) {
        this.worker.postMessage(message, transfer);
      } else {
        this.worker.postMessage(message);
      }
    });
  }

  async init(
    wasmPath: string,
    modelPath: string,
    delegate: TrackingDelegate,
  ): Promise<TrackingDelegate> {
    const id = this.nextId++;
    const res = await this.send({
      type: 'init',
      id,
      modality: this.modality,
      wasmPath,
      modelPath,
      delegate,
    });
    if (res.type !== 'init-ok') {
      throw new Error(`[${this.modality}-worker] Unexpected init response`);
    }
    return res.delegate;
  }

  async detect(bitmap: ImageBitmap, timestampMs: number): Promise<TPayload> {
    const id = this.nextId++;
    const res = await this.send({ type: 'detect', id, bitmap, timestampMs }, [bitmap]);
    if (res.type !== 'detect-ok') {
      throw new Error(`[${this.modality}-worker] Unexpected detect response`);
    }
    return res.payload as TPayload;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    const err = new Error(`[${this.modality}-worker] Closed`);
    for (const entry of this.pending.values()) {
      entry.reject(err);
    }
    this.pending.clear();
    this.worker.terminate();
  }
}

export interface ParallelTrackerOptions {
  delegate?: TrackingDelegate;
}

/**
 * Create a 3-worker parallel MediaPipe tracker that runs HandLandmarker,
 * FaceLandmarker (with 52 blendshapes), and PoseLandmarkerLite concurrently
 * off the main thread with zero landmark pruning.
 */
export async function createParallelWorkerTracker(
  options: ParallelTrackerOptions = {},
): Promise<Tracker> {
  const targetDelegate = options.delegate ?? selectPreferredDelegate();
  const wasmPath = resolveAssetUrl('mediapipe/wasm');
  const handModelPath = resolveAssetUrl('models/hand_landmarker.task');
  const faceModelPath = resolveAssetUrl('models/face_landmarker.task');
  const poseModelPath = resolveAssetUrl('models/pose_landmarker_lite.task');

  const handWorker = new ModalityWorkerClient<HandWorkerPayload>('hand');
  const faceWorker = new ModalityWorkerClient<FaceWorkerPayload>('face');
  const poseWorker = new ModalityWorkerClient<PoseWorkerPayload>('pose');

  let delegates: [TrackingDelegate, TrackingDelegate, TrackingDelegate];
  try {
    delegates = await Promise.all([
      handWorker.init(wasmPath, handModelPath, targetDelegate),
      faceWorker.init(wasmPath, faceModelPath, targetDelegate),
      poseWorker.init(wasmPath, poseModelPath, targetDelegate),
    ]);
  } catch (err) {
    handWorker.close();
    faceWorker.close();
    poseWorker.close();
    throw err;
  }

  const effectiveDelegate: TrackingDelegate = delegates.every((d) => d === 'GPU') ? 'GPU' : 'CPU';

  const detectAsync = async (
    source: TrackableSource,
    timestampMs: number,
  ): Promise<TrackingFrame> => {
    const [handBitmap, faceBitmap, poseBitmap] = await Promise.all([
      createImageBitmap(source),
      createImageBitmap(source),
      createImageBitmap(source),
    ]);

    const [hands, face, pose] = await Promise.all([
      handWorker.detect(handBitmap, timestampMs),
      faceWorker.detect(faceBitmap, timestampMs),
      poseWorker.detect(poseBitmap, timestampMs),
    ]);

    return {
      timestampMs,
      face: face.face,
      blendshapes: face.blendshapes,
      pose: pose.pose,
      leftHand: hands.leftHand,
      rightHand: hands.rightHand,
    };
  };

  return {
    delegate: effectiveDelegate,
    mode: 'parallel-workers',
    detect: () => {
      throw new Error(
        'Parallel worker tracker is asynchronous; call detectAsync(source, timestampMs).',
      );
    },
    detectAsync,
    close: () => {
      handWorker.close();
      faceWorker.close();
      poseWorker.close();
    },
  };
}
