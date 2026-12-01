import { useCallback, useEffect, useRef, useState } from 'react';
import { createTracker } from '../tracking/createTracker';
import { drawFrame } from '../tracking/drawFrame';
import type { Tracker, TrackingDelegate, TrackingFrame } from '../tracking/types';

export interface UseTrackerOptions {
  enabled?: boolean;
  drawSkeleton?: boolean;
}

export type FrameListener = (frame: TrackingFrame | null) => void;

export interface UseTrackerResult {
  tracker: Tracker | null;
  delegate: TrackingDelegate | null;
  isLoading: boolean;
  error: string | null;
  lastFrame: TrackingFrame | null;
  /** Subscribe to live TrackingFrames without coupling to parent React re-renders. */
  subscribeFrame?: (listener: FrameListener) => () => void;
}

export function useTracker(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  options: UseTrackerOptions = {},
): UseTrackerResult {
  const { enabled = true, drawSkeleton = true } = options;
  const [tracker, setTracker] = useState<Tracker | null>(null);
  const [delegate, setDelegate] = useState<TrackingDelegate | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [lastFrame, setLastFrame] = useState<TrackingFrame | null>(null);
  const drawSkeletonRef = useRef<boolean>(drawSkeleton);
  drawSkeletonRef.current = drawSkeleton;

  const listenersRef = useRef<Set<FrameListener>>(new Set());

  const emitFrame = useCallback((frame: TrackingFrame | null) => {
    setLastFrame(frame);
    for (const listener of listenersRef.current) {
      listener(frame);
    }
  }, []);

  const subscribeFrame = useCallback((listener: FrameListener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  useEffect(() => {
    if (!drawSkeleton && canvasRef.current) {
      drawFrame(canvasRef.current, null);
    }
  }, [drawSkeleton, canvasRef]);

  useEffect(() => {
    let cancelled = false;
    let created: Tracker | null = null;

    setIsLoading(true);
    setError(null);

    createTracker().then(
      (t) => {
        if (cancelled) {
          t.close();
        } else {
          created = t;
          setTracker(t);
          setDelegate(t.delegate);
          setIsLoading(false);
        }
      },
      (err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
          setIsLoading(false);
        }
      },
    );

    return () => {
      cancelled = true;
      created?.close();
      setTracker(null);
      setDelegate(null);
    };
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;

    if (!enabled || !tracker || !video || !canvas) {
      emitFrame(null);
      if (canvas) {
        drawFrame(canvas, null);
      }
      return;
    }

    let stopped = false;
    let handle = 0;
    let lastTimestamp = -1;
    let inFlight = false;
    const useVideoFrames =
      'requestVideoFrameCallback' in video &&
      typeof (video as HTMLVideoElement & { requestVideoFrameCallback?: unknown })
        .requestVideoFrameCallback === 'function';

    const syncCanvasDimensions = () => {
      if (canvas.width !== video.videoWidth) {
        canvas.width = video.videoWidth;
      }
      if (canvas.height !== video.videoHeight) {
        canvas.height = video.videoHeight;
      }
    };

    const handleFrameResult = (frame: TrackingFrame) => {
      if (stopped) return;
      emitFrame(frame);
      if (drawSkeletonRef.current) {
        drawFrame(canvas, frame);
      }
    };

    const tick = () => {
      if (stopped) return;

      const timestamp = performance.now();
      if (
        !inFlight &&
        video.readyState >= 2 &&
        video.videoWidth > 0 &&
        timestamp > lastTimestamp
      ) {
        lastTimestamp = timestamp;
        syncCanvasDimensions();

        if (tracker.detectAsync) {
          inFlight = true;
          tracker.detectAsync(video, timestamp).then(
            (frame) => {
              inFlight = false;
              handleFrameResult(frame);
            },
            (err: unknown) => {
              inFlight = false;
              if (!stopped) {
                console.warn('Async tracking frame failed', err);
              }
            },
          );
        } else {
          const frame = tracker.detect(video, timestamp);
          handleFrameResult(frame);
        }
      }

      schedule();
    };

    const schedule = () => {
      if (stopped) return;
      if (useVideoFrames) {
        handle = (
          video as HTMLVideoElement & {
            requestVideoFrameCallback: (callback: () => void) => number;
          }
        ).requestVideoFrameCallback(tick);
      } else {
        handle = requestAnimationFrame(tick);
      }
    };

    schedule();

    return () => {
      stopped = true;
      if (useVideoFrames) {
        (
          video as HTMLVideoElement & {
            cancelVideoFrameCallback: (id: number) => void;
          }
        ).cancelVideoFrameCallback(handle);
      } else {
        cancelAnimationFrame(handle);
      }
      emitFrame(null);
      drawFrame(canvas, null);
    };
  }, [enabled, tracker, videoRef, canvasRef, emitFrame]);

  return { tracker, delegate, isLoading, error, lastFrame, subscribeFrame };
}
