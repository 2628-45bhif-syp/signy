import { memo, useCallback, useRef, useState } from 'react';
import { Cpu, Layers, Loader2, AlertCircle } from 'lucide-react';
import { useCamera } from '../hooks/useCamera';
import { useFacialExpression } from '../hooks/useFacialExpression';
import { useTracker } from '../hooks/useTracker';
import type { TrackingDelegate } from '../tracking/types';
import { FacialExpressionPanel } from './FacialExpressionPanel';
import { HandCoordinates } from './HandCoordinates';

interface CameraControlsBarProps {
  delegate: TrackingDelegate | null;
  isTrackerLoading: boolean;
  trackerError: string | null;
  showSkeleton: boolean;
  onToggleSkeleton: () => void;
}

const CameraControlsBar = memo(function CameraControlsBar({
  delegate,
  isTrackerLoading,
  trackerError,
  showSkeleton,
  onToggleSkeleton,
}: CameraControlsBarProps) {
  return (
    <div className="camera-controls-bar">
      <div className="camera-badge-group">
        {delegate && (
          <span className="camera-delegate-badge" aria-label="Active compute delegate">
            <Cpu size={12} strokeWidth={2.2} aria-hidden="true" />
            <span>{delegate}</span>
          </span>
        )}
        {isTrackerLoading && (
          <span className="camera-delegate-badge" aria-label="Tracker status">
            <Loader2 size={12} className="spin-icon" aria-hidden="true" />
            <span>Loading tracker...</span>
          </span>
        )}
        {trackerError && (
          <span className="camera-alert camera-alert-compact" role="status">
            <AlertCircle size={12} aria-hidden="true" />
            <span>Tracker: {trackerError}</span>
          </span>
        )}
      </div>

      <button
        type="button"
        className={`camera-toggle-btn ${showSkeleton ? 'active' : ''}`}
        aria-pressed={showSkeleton}
        onClick={onToggleSkeleton}
      >
        <Layers size={13} strokeWidth={2.2} aria-hidden="true" />
        <span>{showSkeleton ? 'Hide Skeleton' : 'Show Skeleton'}</span>
      </button>
    </div>
  );
});

export function LiveCamera() {
  const { videoRef, error: cameraError, isLoading: isCameraLoading } = useCamera();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [showSkeleton, setShowSkeleton] = useState(true);

  const toggleSkeleton = useCallback(() => {
    setShowSkeleton((prev) => !prev);
  }, []);

  const {
    delegate,
    isLoading: isTrackerLoading,
    error: trackerError,
    lastFrame,
  } = useTracker(videoRef, canvasRef, { drawSkeleton: showSkeleton });

  const facialExpression = useFacialExpression(lastFrame);

  if (cameraError) {
    return (
      <div className="camera-card">
        <p role="alert" className="camera-alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>Camera error: {cameraError}</span>
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="camera-card">
        <div className="camera-video-wrapper">
          {isCameraLoading && (
            <div className="camera-status-overlay">
              <Loader2 size={24} className="spin-icon" aria-hidden="true" />
              <p>Starting camera...</p>
            </div>
          )}

          <CameraControlsBar
            delegate={delegate}
            isTrackerLoading={isTrackerLoading}
            trackerError={trackerError}
            showSkeleton={showSkeleton}
            onToggleSkeleton={toggleSkeleton}
          />

          <video
            ref={videoRef}
            className="camera-video"
            width={640}
            height={480}
            autoPlay
            playsInline
            muted
            aria-label="Live camera feed"
          />

          <canvas
            ref={canvasRef}
            className="camera-overlay-canvas"
            width={640}
            height={480}
            aria-label="Tracking landmark overlay"
            style={{ display: showSkeleton ? 'block' : 'none' }}
          />
        </div>
      </div>

      <HandCoordinates frame={lastFrame} />
      <FacialExpressionPanel state={facialExpression} />
    </>
  );
}
