import { beforeEach, describe, expect, it, vi } from 'vitest';
import { drawFrame } from './drawFrame';
import type { TrackingFrame } from './types';

vi.mock('@mediapipe/tasks-vision', () => {
  return {
    HolisticLandmarker: {
      FACE_LANDMARKS_CONTOURS: [{ start: 0, end: 1 }],
      POSE_CONNECTIONS: [{ start: 0, end: 1 }],
      HAND_CONNECTIONS: [{ start: 0, end: 1 }],
    },
  };
});

describe('drawFrame', () => {
  let canvas: HTMLCanvasElement;
  let mockCtx: {
    clearRect: ReturnType<typeof vi.fn>;
    beginPath: ReturnType<typeof vi.fn>;
    moveTo: ReturnType<typeof vi.fn>;
    lineTo: ReturnType<typeof vi.fn>;
    stroke: ReturnType<typeof vi.fn>;
    arc: ReturnType<typeof vi.fn>;
    fill: ReturnType<typeof vi.fn>;
    strokeStyle: string;
    fillStyle: string;
    lineWidth: number;
  };
  let mockGetContext: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCtx = {
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      strokeStyle: '',
      fillStyle: '',
      lineWidth: 1,
    };
    mockGetContext = vi.fn().mockReturnValue(mockCtx);
    canvas = {
      width: 640,
      height: 480,
      getContext: mockGetContext,
    } as unknown as HTMLCanvasElement;
  });

  it('clears canvas and skips drawing when frame is null', () => {
    drawFrame(canvas, null);
    expect(mockGetContext).toHaveBeenCalledWith('2d', { desynchronized: true });
    expect(mockCtx.clearRect).toHaveBeenCalledWith(0, 0, 640, 480);
    expect(mockCtx.stroke).not.toHaveBeenCalled();
    expect(mockCtx.fill).not.toHaveBeenCalled();
  });

  it('batches face, pose, and hand landmarks into single stroke/fill calls per style and caches context', () => {
    const pt = (x: number, y: number) => ({ x, y, z: 0, visibility: 1 });
    const frame: TrackingFrame = {
      timestampMs: 1234,
      face: [pt(0.5, 0.5), pt(0.55, 0.52)],
      blendshapes: [],
      pose: [pt(0.4, 0.4), pt(0.45, 0.5)],
      leftHand: [pt(0.2, 0.2), pt(0.25, 0.25)],
      rightHand: [pt(0.8, 0.8), pt(0.85, 0.85)],
    };

    drawFrame(canvas, frame);
    drawFrame(canvas, frame);

    // Context is acquired once and reused via WeakMap cache
    expect(mockGetContext).toHaveBeenCalledTimes(1);
    expect(mockCtx.clearRect).toHaveBeenCalledTimes(2);

    // Per frame: 4 batched connector strokes (face, pose, leftHand, rightHand)
    expect(mockCtx.stroke).toHaveBeenCalledTimes(8);
    // Per frame: 3 batched landmark fills (pose, leftHand, rightHand)
    expect(mockCtx.fill).toHaveBeenCalledTimes(6);
  });

  it('skips drawing empty modalities', () => {
    const frame: TrackingFrame = {
      timestampMs: 100,
      face: [],
      blendshapes: [],
      pose: [],
      leftHand: [],
      rightHand: [],
    };

    drawFrame(canvas, frame);
    expect(mockCtx.clearRect).toHaveBeenCalledWith(0, 0, 640, 480);
    expect(mockCtx.stroke).not.toHaveBeenCalled();
    expect(mockCtx.fill).not.toHaveBeenCalled();
  });
});
