import { describe, expect, it } from 'vitest';
import { createHolisticTracker, createTracker } from './createTracker';
import { drawFrame } from './drawFrame';
import { createFacialStateClassifier } from './facialStateClassifier';
import { selectHandPoint, selectHeadPoint } from './hands';
import {
  formatPipelineSummaryTable,
  summarizePipelineTimings,
  type PipelineStageTimings,
} from './perfStats';

const VIDEO_FIXTURE_URL = '/signs/videos/12887.mp4';
const FRAME_WIDTH = 640;
const FRAME_HEIGHT = 480;
const WARMUP_FRAMES = 5;
const MEASURED_FRAMES = 60;
const FRAME_BUDGET_MS = 33;

async function loadVideoFixture(url: string): Promise<HTMLVideoElement> {
  const video = document.createElement('video');
  video.src = url;
  video.width = FRAME_WIDTH;
  video.height = FRAME_HEIGHT;
  video.muted = true;
  video.playsInline = true;
  video.crossOrigin = 'anonymous';

  await new Promise<void>((resolve, reject) => {
    const onLoaded = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error(`Failed to load video fixture: ${url}`));
    };
    const cleanup = () => {
      video.removeEventListener('loadeddata', onLoaded);
      video.removeEventListener('error', onError);
    };
    if (video.readyState >= 2) {
      resolve();
      return;
    }
    video.addEventListener('loadeddata', onLoaded);
    video.addEventListener('error', onError);
    video.load();
  });

  return video;
}

async function seekVideo(video: HTMLVideoElement, timeSec: number): Promise<void> {
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 2;
  const target = Math.min(duration - 0.01, Math.max(0, timeSec % duration));
  if (Math.abs(video.currentTime - target) < 1e-4 && video.readyState >= 2) {
    return;
  }

  await new Promise<void>((resolve, reject) => {
    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('Video seek failed'));
    };
    const cleanup = () => {
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
    };
    video.addEventListener('seeked', onSeeked);
    video.addEventListener('error', onError);
    video.currentTime = target;
  });
}

describe('Camera & Tracking Pipeline Performance Benchmark (#16)', () => {
  it(
    'benchmarks optimized parallel-worker 640x480 pipeline with full unpruned landmarks and asserts app processing < 33 ms (p95)',
    async () => {
      const tracker = await createTracker();
      const sourceVideo = await loadVideoFixture(VIDEO_FIXTURE_URL);

      const captureCanvas = document.createElement('canvas');
      captureCanvas.width = FRAME_WIDTH;
      captureCanvas.height = FRAME_HEIGHT;
      const captureCtx = captureCanvas.getContext('2d', { alpha: false })!;
      captureCtx.drawImage(sourceVideo, 0, 0, FRAME_WIDTH, FRAME_HEIGHT);

      const canvas = document.createElement('canvas');
      canvas.width = FRAME_WIDTH;
      canvas.height = FRAME_HEIGHT;

      try {
        expect(tracker.mode).toBe('parallel-workers');
        expect(tracker.detectAsync).toBeTypeOf('function');

        let syntheticTimestampMs = 1000;
        const totalFrames = WARMUP_FRAMES + MEASURED_FRAMES;

        const timings: PipelineStageTimings = {
          inferenceMs: [],
          mappingMs: [],
          drawMs: [],
          totalMs: [],
        };

        const facialClassifier = createFacialStateClassifier();

        let framesWithFace = 0;
        let framesWithBlendshapes = 0;
        let framesWithPose = 0;
        let framesWithHands = 0;
        let framesWithExpression = 0;

        for (let i = 0; i < totalFrames; i++) {
          await seekVideo(sourceVideo, (i * 1) / 30);
          captureCtx.drawImage(sourceVideo, 0, 0, FRAME_WIDTH, FRAME_HEIGHT);
          syntheticTimestampMs += 33.333;

          const t0 = performance.now();
          const frame = await tracker.detectAsync!(captureCanvas, syntheticTimestampMs);
          const t1 = performance.now();

          selectHeadPoint(frame);
          selectHandPoint(frame, 'left');
          selectHandPoint(frame, 'right');
          const facialState = facialClassifier.update(frame);
          const t2 = performance.now();

          drawFrame(canvas, frame);
          const t3 = performance.now();

          if (i >= WARMUP_FRAMES) {
            timings.inferenceMs.push(t1 - t0);
            timings.mappingMs.push(t2 - t1);
            timings.drawMs.push(t3 - t2);
            timings.totalMs.push(t3 - t0);

            if (frame.face.length === 478) framesWithFace++;
            if (frame.blendshapes.length === 52) framesWithBlendshapes++;
            if (frame.pose.length === 33) framesWithPose++;
            if (frame.leftHand.length === 21 || frame.rightHand.length === 21) framesWithHands++;
            if (facialState !== null) framesWithExpression++;
          }
        }

        const summary = summarizePipelineTimings(timings);
        const report = formatPipelineSummaryTable(summary, tracker.delegate);
        console.info(`\n[Parallel 3-Worker Pipeline]\n${report}\n`);
        console.info(
          `Detections (of ${MEASURED_FRAMES}): face(478)=${framesWithFace}, blendshapes(52)=${framesWithBlendshapes}, pose(33)=${framesWithPose}, hands(21)=${framesWithHands}, expression=${framesWithExpression}`,
        );

        expect(summary.total.count).toBe(MEASURED_FRAMES);
        expect(framesWithFace).toBeGreaterThan(0);
        expect(framesWithBlendshapes).toBeGreaterThan(0);
        expect(framesWithPose).toBeGreaterThan(0);
        expect(framesWithHands).toBeGreaterThan(0);
        expect(framesWithExpression).toBeGreaterThan(0);

        expect(summary.mapping.p95).toBeLessThan(FRAME_BUDGET_MS);
        expect(summary.draw.p95).toBeLessThan(FRAME_BUDGET_MS);
        expect(summary.appProcessing.p95).toBeLessThan(FRAME_BUDGET_MS);
      } finally {
        tracker.close();
      }
    },
  );

  it('verifies handedness alignment between parallel workers and HolisticLandmarker on sign fixture', async () => {
    const [parallel, holistic] = await Promise.all([
      createTracker(),
      createHolisticTracker(),
    ]);
    const sourceVideo = await loadVideoFixture(VIDEO_FIXTURE_URL);
    const captureCanvas = document.createElement('canvas');
    captureCanvas.width = FRAME_WIDTH;
    captureCanvas.height = FRAME_HEIGHT;
    const captureCtx = captureCanvas.getContext('2d', { alpha: false })!;

    try {
      let checked = 0;
      let matched = 0;
      let ts = 1000;

      for (let i = 0; i < 15; i++) {
        await seekVideo(sourceVideo, 0.3 + (i * 1) / 30);
        captureCtx.drawImage(sourceVideo, 0, 0, FRAME_WIDTH, FRAME_HEIGHT);
        ts += 33.333;

        const [pFrame, hFrame] = await Promise.all([
          parallel.detectAsync!(captureCanvas, ts),
          Promise.resolve(holistic.detect(captureCanvas as unknown as HTMLVideoElement, ts)),
        ]);

        const pLeft = selectHandPoint(pFrame, 'left');
        const hLeft = selectHandPoint(hFrame, 'left');
        const pRight = selectHandPoint(pFrame, 'right');
        const hRight = selectHandPoint(hFrame, 'right');

        if (pLeft && hLeft) {
          checked++;
          const dist = Math.hypot(pLeft.x - hLeft.x, pLeft.y - hLeft.y);
          if (dist < 0.15) matched++;
        }
        if (pRight && hRight) {
          checked++;
          const dist = Math.hypot(pRight.x - hRight.x, pRight.y - hRight.y);
          if (dist < 0.15) matched++;
        }
      }

      console.info(`Handedness alignment check: ${matched}/${checked} matched within 0.15 norm dist`);
      expect(checked).toBeGreaterThan(0);
      expect(matched / checked).toBeGreaterThanOrEqual(0.8);
    } finally {
      parallel.close();
      holistic.close();
    }
  });
});
