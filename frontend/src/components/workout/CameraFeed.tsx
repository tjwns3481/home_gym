import { useRef, useEffect } from 'react';
import type { RecognitionResult } from '../../types';
import { getConfidenceLevel } from '../../types';

interface CameraFeedProps {
  /** Latest recognition result for overlay rendering */
  latestResult: RecognitionResult | null;
  /** Whether the camera is currently active */
  isRunning: boolean;
  /**
   * Called on a throttled basis (not every rAF frame) with a base64 JPEG
   * capture so the ML pipeline isn't overwhelmed.
   */
  onFrame?: (frameBase64: string) => void;
}

/** Confidence-based overlay colors */
const overlayColorMap = {
  high: '#4ade80',   // green-400
  medium: '#facc15', // yellow-400
  low: '#f87171',    // red-400
} as const;

/** Minimum ms between frame captures sent to the sidecar */
const FRAME_THROTTLE_MS = 200;

function drawOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  result: RecognitionResult,
) {
  const level = getConfidenceLevel(result.confidence);
  const color = overlayColorMap[level];

  // Confidence badge (top-left)
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.roundRect(12, 12, 100, 28, 6);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#000';
  ctx.font = 'bold 13px "Space Grotesk", sans-serif';
  ctx.fillText(`${Math.round(result.confidence * 100)}%`, 20, 31);
  ctx.restore();

  // Rep count badge (top-right)
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.beginPath();
  ctx.roundRect(width - 80, 12, 68, 28, 6);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.font = 'bold 14px "Space Grotesk", sans-serif';
  ctx.fillText(`${result.rep_count} reps`, width - 74, 31);
  ctx.restore();

  // Landmark dots (normalised 0–1 coordinates from MediaPipe)
  if (Array.isArray(result.landmarks) && result.landmarks.length > 0) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.8;
    for (const lm of result.landmarks as Array<{ x: number; y: number }>) {
      if (typeof lm.x === 'number' && typeof lm.y === 'number') {
        ctx.beginPath();
        ctx.arc(lm.x * width, lm.y * height, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

export default function CameraFeed({ latestResult, isRunning, onFrame }: CameraFeedProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafIdRef = useRef<number>(0);

  // Stable refs so the rAF loop never needs to restart when props change
  const isRunningRef = useRef(isRunning);
  const latestResultRef = useRef(latestResult);
  const onFrameRef = useRef(onFrame);
  const lastCaptureMsRef = useRef(0);

  // Keep refs in sync with props each render (no effect re-runs needed)
  isRunningRef.current = isRunning;
  latestResultRef.current = latestResult;
  onFrameRef.current = onFrame;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    function loop(timestamp: number) {
      if (!isRunningRef.current) return;

      // Background fill (real video pixels would be blitted here)
      ctx!.fillStyle = '#18181b';
      ctx!.fillRect(0, 0, canvas!.width, canvas!.height);

      // Pose overlay
      if (latestResultRef.current) {
        drawOverlay(ctx!, canvas!.width, canvas!.height, latestResultRef.current);
      }

      // Throttled frame capture for the ML sidecar
      const cb = onFrameRef.current;
      if (cb && timestamp - lastCaptureMsRef.current >= FRAME_THROTTLE_MS) {
        lastCaptureMsRef.current = timestamp;
        try {
          const dataUrl = canvas!.toDataURL('image/jpeg', 0.6);
          const base64 = dataUrl.split(',')[1];
          if (base64) cb(base64);
        } catch {
          // Canvas may be security-tainted or unavailable in test env
        }
      }

      rafIdRef.current = requestAnimationFrame(loop);
    }

    if (isRunning) {
      rafIdRef.current = requestAnimationFrame(loop);
    }

    return () => {
      cancelAnimationFrame(rafIdRef.current);
    };
    // Loop is started/stopped only when isRunning changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRunning]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="camera-canvas"
      width={1280}
      height={720}
      className="w-full h-full object-contain bg-zinc-900 rounded-xl"
    />
  );
}
