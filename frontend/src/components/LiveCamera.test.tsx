import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Blendshape, Landmark, TrackingFrame } from '../tracking/types';
import { LiveCamera } from './LiveCamera';

function makeFaceLandmarks(noseX = 0.5): Landmark[] {
  const face: Landmark[] = Array.from({ length: 264 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 1,
  }));
  face[1] = { x: noseX, y: 0.5, z: 0, visibility: 1 };
  face[10] = { x: 0.5, y: 0.3, z: 0, visibility: 1 };
  face[33] = { x: 0.4, y: 0.45, z: 0, visibility: 1 };
  face[152] = { x: 0.5, y: 0.7, z: 0, visibility: 1 };
  face[263] = { x: 0.6, y: 0.45, z: 0, visibility: 1 };
  return face;
}

function makeTrackingFrame(
  timestampMs: number,
  blendshapes: Blendshape[],
  noseX = 0.5,
): TrackingFrame {
  return {
    timestampMs,
    face: makeFaceLandmarks(noseX),
    blendshapes,
    pose: [],
    leftHand: [],
    rightHand: [],
  };
}

const NEUTRAL_BLENDSHAPES: Blendshape[] = [{ name: 'browInnerUp', score: 0 }];

const QUESTION_AND_SMILE_BLENDSHAPES: Blendshape[] = [
  { name: 'browInnerUp', score: 0.9 },
  { name: 'browOuterUpLeft', score: 0.9 },
  { name: 'browOuterUpRight', score: 0.9 },
  { name: 'eyeWideLeft', score: 0.5 },
  { name: 'eyeWideRight', score: 0.5 },
  { name: 'mouthSmileLeft', score: 0.9 },
  { name: 'mouthSmileRight', score: 0.9 },
  { name: 'eyeSquintLeft', score: 0.8 },
  { name: 'eyeSquintRight', score: 0.8 },
  { name: 'cheekSquintLeft', score: 0.8 },
  { name: 'cheekSquintRight', score: 0.8 },
];

const URGENT_BLENDSHAPES: Blendshape[] = [
  { name: 'browDownLeft', score: 0.9 },
  { name: 'browDownRight', score: 0.9 },
  { name: 'noseSneerLeft', score: 0.6 },
  { name: 'noseSneerRight', score: 0.6 },
];

const mockUseTracker = vi.fn().mockReturnValue({
  tracker: {
    delegate: 'GPU',
    detect: vi.fn(),
    close: vi.fn(),
  },
  delegate: 'GPU',
  isLoading: false,
  error: null,
  lastFrame: null,
});

vi.mock('../hooks/useTracker', () => ({
  useTracker: (...args: unknown[]) => mockUseTracker(...args),
}));

describe('LiveCamera', () => {
  const stopMock = vi.fn();
  const mockStream = {
    getTracks: () => [{ stop: stopMock }],
  } as unknown as MediaStream;

  beforeEach(() => {
    stopMock.mockReset();
    mockUseTracker.mockReturnValue({
      tracker: {
        delegate: 'GPU',
        detect: vi.fn(),
        close: vi.fn(),
      },
      delegate: 'GPU',
      isLoading: false,
      error: null,
      lastFrame: null,
    });
    Object.defineProperty(navigator, 'mediaDevices', {
      writable: true,
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue(mockStream),
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders a 640x480 video element and binds the camera stream', async () => {
    render(<LiveCamera />);

    const video = screen.getByLabelText('Live camera feed') as HTMLVideoElement;
    expect(video).toBeInTheDocument();
    expect(video).toHaveAttribute('width', '640');
    expect(video).toHaveAttribute('height', '480');
    expect(video).toHaveAttribute('autoplay');
    expect(video).toHaveAttribute('playsinline');

    await waitFor(() => {
      expect(video.srcObject).toBe(mockStream);
    });
  });

  it('renders tracking overlay canvas and compute delegate badge', async () => {
    render(<LiveCamera />);

    const canvas = screen.getByLabelText('Tracking landmark overlay');
    expect(canvas).toBeInTheDocument();
    expect(canvas).toHaveAttribute('width', '640');
    expect(canvas).toHaveAttribute('height', '480');

    expect(screen.getByText('GPU')).toBeInTheDocument();
    expect(screen.getAllByText('Not detected')).toHaveLength(5);

    await waitFor(() => {
      expect(screen.queryByText('Starting camera...')).not.toBeInTheDocument();
    });
  });

  it('toggles skeleton overlay visibility on button click', async () => {
    render(<LiveCamera />);

    await waitFor(() => {
      expect(screen.queryByText('Starting camera...')).not.toBeInTheDocument();
    });

    const button = screen.getByRole('button', { name: /skeleton/i });
    expect(button).toHaveTextContent('Hide Skeleton');
    expect(button).toHaveAttribute('aria-pressed', 'true');

    act(() => {
      fireEvent.click(button);
    });

    expect(button).toHaveTextContent('Show Skeleton');
    expect(button).toHaveAttribute('aria-pressed', 'false');

    const canvas = screen.getByLabelText('Tracking landmark overlay');
    expect(canvas).toHaveStyle({ display: 'none' });
  });

  it('renders an alert when camera permission fails', async () => {
    vi.mocked(navigator.mediaDevices.getUserMedia).mockRejectedValueOnce(
      new Error('Permission denied'),
    );

    render(<LiveCamera />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Camera error: Permission denied');
  });

  it('displays "Not detected" for Head when lastFrame is null or face landmarks are empty', async () => {
    const { rerender } = render(<LiveCamera />);

    await waitFor(() => {
      expect(screen.queryByText('Starting camera...')).not.toBeInTheDocument();
    });

    expect(screen.getByText('Head')).toBeInTheDocument();
    expect(screen.getAllByText('Not detected')).toHaveLength(5);

    mockUseTracker.mockReturnValue({
      tracker: { delegate: 'GPU', detect: vi.fn(), close: vi.fn() },
      delegate: 'GPU',
      isLoading: false,
      error: null,
      lastFrame: {
        timestampMs: 100,
        face: [],
        blendshapes: [],
        pose: [],
        leftHand: [],
        rightHand: [],
      },
    });

    rerender(<LiveCamera />);
    expect(screen.getAllByText('Not detected')).toHaveLength(5);
  });

  it('displays live Head coordinates with inverted Y axis (moving up increases Y)', async () => {
    mockUseTracker.mockReturnValue({
      tracker: { delegate: 'GPU', detect: vi.fn(), close: vi.fn() },
      delegate: 'GPU',
      isLoading: false,
      error: null,
      lastFrame: {
        timestampMs: 100,
        face: [
          { x: 0.5, y: 0.5, z: 0, visibility: 1 },
          { x: 0.45, y: 0.6, z: 0, visibility: 1 }, // raw y = 0.60 -> inverted Y = 0.40
        ],
        blendshapes: [],
        pose: [],
        leftHand: [],
        rightHand: [],
      },
    });

    const { rerender } = render(<LiveCamera />);

    await waitFor(() => {
      expect(screen.queryByText('Starting camera...')).not.toBeInTheDocument();
    });

    expect(screen.getByText('Head')).toBeInTheDocument();
    expect(screen.getByTestId('head')).toHaveTextContent(/x 0\.450\s+y 0\.400/);

    // Move head upward in camera frame (raw y decreases from 0.60 to 0.25 -> displayed Y increases to 0.75)
    mockUseTracker.mockReturnValue({
      tracker: { delegate: 'GPU', detect: vi.fn(), close: vi.fn() },
      delegate: 'GPU',
      isLoading: false,
      error: null,
      lastFrame: {
        timestampMs: 133,
        face: [
          { x: 0.5, y: 0.5, z: 0, visibility: 1 },
          { x: 0.48, y: 0.25, z: 0, visibility: 1 },
        ],
        blendshapes: [],
        pose: [],
        leftHand: [],
        rightHand: [],
      },
    });

    rerender(<LiveCamera />);
    expect(screen.getByTestId('head')).toHaveTextContent(/x 0\.480\s+y 0\.750/);
  });

  it('keeps Head coordinates visible and updating when skeleton overlay is hidden', async () => {
    mockUseTracker.mockReturnValue({
      tracker: { delegate: 'GPU', detect: vi.fn(), close: vi.fn() },
      delegate: 'GPU',
      isLoading: false,
      error: null,
      lastFrame: {
        timestampMs: 200,
        face: [
          { x: 0.5, y: 0.5, z: 0, visibility: 1 },
          { x: 0.52, y: 0.38, z: 0, visibility: 1 },
        ],
        blendshapes: [],
        pose: [],
        leftHand: [],
        rightHand: [],
      },
    });

    render(<LiveCamera />);

    await waitFor(() => {
      expect(screen.queryByText('Starting camera...')).not.toBeInTheDocument();
    });

    const button = screen.getByRole('button', { name: /skeleton/i });
    act(() => {
      fireEvent.click(button);
    });

    expect(mockUseTracker).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      { drawSkeleton: false },
    );
    expect(screen.getByTestId('head')).toHaveTextContent(/x 0\.520\s+y 0\.620/);
  });

  it('displays "Not detected" in the facial expression panel when lastFrame is null or face/blendshapes are empty', async () => {
    const setFrame = (lastFrame: TrackingFrame | null) => {
      mockUseTracker.mockReturnValue({
        tracker: { delegate: 'GPU', detect: vi.fn(), close: vi.fn() },
        delegate: 'GPU',
        isLoading: false,
        error: null,
        lastFrame,
      });
    };

    const { rerender } = render(<LiveCamera />);

    await waitFor(() => {
      expect(screen.queryByText('Starting camera...')).not.toBeInTheDocument();
    });

    expect(screen.getByTestId('facial-grammar')).toHaveTextContent('Not detected');
    expect(screen.getByTestId('facial-tone')).toHaveTextContent('Not detected');

    // Face landmarks present, but blendshapes empty
    setFrame(makeTrackingFrame(100, []));
    rerender(<LiveCamera />);
    expect(screen.getByTestId('facial-grammar')).toHaveTextContent('Not detected');
    expect(screen.getByTestId('facial-tone')).toHaveTextContent('Not detected');

    // Blendshapes present, but face landmarks empty
    setFrame({
      timestampMs: 150,
      face: [],
      blendshapes: QUESTION_AND_SMILE_BLENDSHAPES,
      pose: [],
      leftHand: [],
      rightHand: [],
    });
    rerender(<LiveCamera />);
    expect(screen.getByTestId('facial-grammar')).toHaveTextContent('Not detected');
    expect(screen.getByTestId('facial-tone')).toHaveTextContent('Not detected');
  });

  it('updates live facial Grammar and Tone from multi-frame cues and resets immediately on face loss', async () => {
    const pushFrame = (
      rerender: (ui: React.ReactElement) => void,
      lastFrame: TrackingFrame | null,
    ) => {
      mockUseTracker.mockReturnValue({
        tracker: { delegate: 'GPU', detect: vi.fn(), close: vi.fn() },
        delegate: 'GPU',
        isLoading: false,
        error: null,
        lastFrame,
      });
      rerender(<LiveCamera />);
    };

    const { rerender } = render(<LiveCamera />);

    await waitFor(() => {
      expect(screen.queryByText('Starting camera...')).not.toBeInTheDocument();
    });

    // Baseline neutral face -> Statement / Neutral
    pushFrame(rerender, makeTrackingFrame(1000, NEUTRAL_BLENDSHAPES));
    expect(screen.getByTestId('facial-grammar')).toHaveTextContent('Statement');
    expect(screen.getByTestId('facial-tone')).toHaveTextContent('Neutral');

    // Sustained eyebrow raise + Duchenne smile -> Question / Positive
    for (let i = 1; i <= 8; i++) {
      pushFrame(rerender, makeTrackingFrame(1000 + i * 50, QUESTION_AND_SMILE_BLENDSHAPES));
    }
    expect(screen.getByTestId('facial-grammar')).toHaveTextContent('Question');
    expect(screen.getByTestId('facial-tone')).toHaveTextContent('Positive');

    // Lateral head shake overrides Question -> Negation
    const shakeNoseX = [0.5, 0.56, 0.58, 0.55, 0.44, 0.42, 0.45, 0.56, 0.58];
    shakeNoseX.forEach((noseX, idx) => {
      pushFrame(rerender, makeTrackingFrame(1450 + idx * 50, NEUTRAL_BLENDSHAPES, noseX));
    });
    expect(screen.getByTestId('facial-grammar')).toHaveTextContent('Negation');

    // Immediate reset to "Not detected" on face loss
    pushFrame(rerender, {
      timestampMs: 1950,
      face: [],
      blendshapes: [],
      pose: [],
      leftHand: [],
      rightHand: [],
    });
    expect(screen.getByTestId('facial-grammar')).toHaveTextContent('Not detected');
    expect(screen.getByTestId('facial-tone')).toHaveTextContent('Not detected');

    // Fresh face with sustained furrowed brow -> Statement / Urgent (no stale history)
    for (let i = 0; i < 8; i++) {
      pushFrame(rerender, makeTrackingFrame(2000 + i * 50, URGENT_BLENDSHAPES));
    }
    expect(screen.getByTestId('facial-grammar')).toHaveTextContent('Statement');
    expect(screen.getByTestId('facial-tone')).toHaveTextContent('Urgent');
  });

  it('continues updating the facial expression panel when the skeleton overlay is hidden', async () => {
    const pushFrame = (
      rerender: (ui: React.ReactElement) => void,
      lastFrame: TrackingFrame | null,
    ) => {
      mockUseTracker.mockReturnValue({
        tracker: { delegate: 'GPU', detect: vi.fn(), close: vi.fn() },
        delegate: 'GPU',
        isLoading: false,
        error: null,
        lastFrame,
      });
      rerender(<LiveCamera />);
    };

    const { rerender } = render(<LiveCamera />);

    await waitFor(() => {
      expect(screen.queryByText('Starting camera...')).not.toBeInTheDocument();
    });

    const button = screen.getByRole('button', { name: /skeleton/i });
    act(() => {
      fireEvent.click(button);
    });

    expect(screen.getByLabelText('Tracking landmark overlay')).toHaveStyle({ display: 'none' });
    expect(mockUseTracker).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      { drawSkeleton: false },
    );

    // Feed neutral frame, then sustained eyebrow raise + Duchenne smile while skeleton is hidden
    pushFrame(rerender, makeTrackingFrame(1000, NEUTRAL_BLENDSHAPES));
    expect(screen.getByTestId('facial-grammar')).toHaveTextContent('Statement');
    expect(screen.getByTestId('facial-tone')).toHaveTextContent('Neutral');

    for (let i = 1; i <= 8; i++) {
      pushFrame(rerender, makeTrackingFrame(1000 + i * 50, QUESTION_AND_SMILE_BLENDSHAPES));
    }
    expect(screen.getByTestId('facial-grammar')).toHaveTextContent('Question');
    expect(screen.getByTestId('facial-tone')).toHaveTextContent('Positive');
  });
});
