import { HolisticLandmarker } from '@mediapipe/tasks-vision';
import type { Landmark, TrackingFrame } from './types';

interface Connection {
  start: number;
  end: number;
}

const TWO_PI = Math.PI * 2;
const contextCache = new WeakMap<HTMLCanvasElement, CanvasRenderingContext2D>();

function getCachedContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  const cached = contextCache.get(canvas);
  if (cached) return cached;

  const ctx = canvas.getContext('2d', { desynchronized: true }) ?? canvas.getContext('2d');
  if (ctx) {
    contextCache.set(canvas, ctx);
  }
  return ctx;
}

function drawBatchedConnectors(
  ctx: CanvasRenderingContext2D,
  landmarks: Landmark[],
  connections: Connection[] | undefined,
  width: number,
  height: number,
  color: string,
  lineWidth: number,
): void {
  if (landmarks.length === 0 || !connections || connections.length === 0) return;

  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();

  for (let i = 0; i < connections.length; i++) {
    const { start, end } = connections[i];
    const from = landmarks[start];
    const to = landmarks[end];
    if (!from || !to) continue;
    ctx.moveTo(from.x * width, from.y * height);
    ctx.lineTo(to.x * width, to.y * height);
  }

  ctx.stroke();
}

function drawBatchedLandmarks(
  ctx: CanvasRenderingContext2D,
  landmarks: Landmark[],
  width: number,
  height: number,
  color: string,
  radius: number,
): void {
  if (landmarks.length === 0) return;

  ctx.fillStyle = color;
  ctx.beginPath();

  for (let i = 0; i < landmarks.length; i++) {
    const pt = landmarks[i];
    const x = pt.x * width;
    const y = pt.y * height;
    ctx.moveTo(x + radius, y);
    ctx.arc(x, y, radius, 0, TWO_PI);
  }

  ctx.fill();
}

/**
 * Draw all landmarks of a frame onto the canvas, replacing its previous content.
 *
 * Uses a cached desynchronized 2D context and batches connectors/landmarks per
 * style into single Canvas2D paths to avoid per-frame DrawingUtils/Path2D overhead.
 */
export function drawFrame(canvas: HTMLCanvasElement, frame: TrackingFrame | null): void {
  const ctx = getCachedContext(canvas);
  if (!ctx) return;

  const { width, height } = canvas;
  ctx.clearRect(0, 0, width, height);
  if (!frame) return;

  drawBatchedConnectors(
    ctx,
    frame.face,
    HolisticLandmarker.FACE_LANDMARKS_CONTOURS,
    width,
    height,
    '#38bdf8',
    1,
  );

  drawBatchedConnectors(
    ctx,
    frame.pose,
    HolisticLandmarker.POSE_CONNECTIONS,
    width,
    height,
    '#a3e635',
    3,
  );
  drawBatchedLandmarks(ctx, frame.pose, width, height, '#a3e635', 3);

  drawBatchedConnectors(
    ctx,
    frame.leftHand,
    HolisticLandmarker.HAND_CONNECTIONS,
    width,
    height,
    '#f472b6',
    3,
  );
  drawBatchedLandmarks(ctx, frame.leftHand, width, height, '#f472b6', 3);

  drawBatchedConnectors(
    ctx,
    frame.rightHand,
    HolisticLandmarker.HAND_CONNECTIONS,
    width,
    height,
    '#fb923c',
    3,
  );
  drawBatchedLandmarks(ctx, frame.rightHand, width, height, '#fb923c', 3);
}
