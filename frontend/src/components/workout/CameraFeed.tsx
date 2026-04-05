import { useRef, useEffect, useCallback, useState } from 'react';
import type { RecognitionResult } from '../../types';
import { getConfidenceLevel } from '../../types';
import { getFrameResult } from '../../lib/invoke';

interface CameraFeedProps {
  latestResult: RecognitionResult | null;
  isRunning: boolean;
  onFrame?: (frameBase64: string) => void;
  onResult?: (result: RecognitionResult) => void;
}

const overlayColorMap = {
  high: '#4ade80',
  medium: '#facc15',
  low: '#f87171',
} as const;

/** 전신 위치 가이드 실루엣 그리기 */
function drawBodyGuide(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
) {
  const cx = width / 2;
  // 전체 높이의 85% 를 인체로 채움
  const bodyH = height * 0.82;
  const top = height * 0.06;

  ctx.save();
  ctx.globalAlpha = 0.22;
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([6, 5]);

  // 머리 (타원)
  const headR = bodyH * 0.09;
  const headCY = top + headR;
  ctx.beginPath();
  ctx.ellipse(cx, headCY, headR * 0.78, headR, 0, 0, Math.PI * 2);
  ctx.stroke();

  // 몸통
  const shoulderY = headCY + headR * 1.2;
  const shoulderW = bodyH * 0.18;
  const hipY = shoulderY + bodyH * 0.30;
  const hipW = bodyH * 0.14;

  ctx.beginPath();
  ctx.moveTo(cx - shoulderW, shoulderY);
  ctx.lineTo(cx + shoulderW, shoulderY);
  ctx.lineTo(cx + hipW, hipY);
  ctx.lineTo(cx - hipW, hipY);
  ctx.closePath();
  ctx.stroke();

  // 왼팔 / 오른팔
  const elbowY = shoulderY + bodyH * 0.17;
  const wristY = shoulderY + bodyH * 0.30;
  [[shoulderW, shoulderW * 1.6, shoulderW * 1.4],
   [-shoulderW, -shoulderW * 1.6, -shoulderW * 1.4]].forEach(([sx, ex, wx]) => {
    ctx.beginPath();
    ctx.moveTo(cx + sx, shoulderY);
    ctx.lineTo(cx + ex, elbowY);
    ctx.lineTo(cx + wx, wristY);
    ctx.stroke();
  });

  // 왼다리 / 오른다리
  const kneeY = hipY + bodyH * 0.22;
  const ankleY = hipY + bodyH * 0.42;
  [[-hipW * 0.6, -hipW * 0.9, -hipW * 0.7],
   [hipW * 0.6,  hipW * 0.9,  hipW * 0.7]].forEach(([hx, kx, ax]) => {
    ctx.beginPath();
    ctx.moveTo(cx + hx, hipY);
    ctx.lineTo(cx + kx, kneeY);
    ctx.lineTo(cx + ax, ankleY);
    ctx.stroke();
  });

  ctx.setLineDash([]);
  ctx.restore();

  // 안내 텍스트
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.beginPath();
  ctx.roundRect(cx - 160, height - 60, 320, 40, 8);
  ctx.fill();
  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('카메라를 뒤로 당겨 전신이 보이도록 하세요', cx, height - 34);
  ctx.restore();
}

function drawOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  result: RecognitionResult,
  partialBody: boolean,
) {
  const level = getConfidenceLevel(result.confidence);
  const color = overlayColorMap[level];

  // 전신이 보이지 않으면 스켈레톤/인식 결과 대신 가이드만 표시
  if (partialBody) {
    drawBodyGuide(ctx, width, height);
    return;
  }

  // 스켈레톤
  if (Array.isArray(result.landmarks) && result.landmarks.length >= 33) {
    const lms = result.landmarks as Array<{ x: number; y: number; visibility: number }>;
    const pt = (i: number): [number, number] => [lms[i].x * width, lms[i].y * height];
    const vis = (i: number) => (lms[i].visibility ?? 1) > 0.4;

    const connections: [number, number][] = [
      [0,1],[1,2],[2,3],[3,7],[0,4],[4,5],[5,6],[6,8],
      [11,12],[11,23],[12,24],[23,24],
      [11,13],[13,15],[15,17],[15,19],[15,21],[17,19],
      [12,14],[14,16],[16,18],[16,20],[16,22],[18,20],
      [23,25],[25,27],[27,29],[27,31],[29,31],
      [24,26],[26,28],[28,30],[28,32],[30,32],
    ];

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.8;
    for (const [a, b] of connections) {
      if (vis(a) && vis(b)) {
        ctx.beginPath();
        ctx.moveTo(...pt(a));
        ctx.lineTo(...pt(b));
        ctx.stroke();
      }
    }
    ctx.fillStyle = '#fff';
    ctx.globalAlpha = 0.9;
    for (let i = 0; i < lms.length; i++) {
      if (vis(i)) {
        ctx.beginPath();
        ctx.arc(lms[i].x * width, lms[i].y * height, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // 운동명 + 렙 수
  if (result.exercise && result.exercise !== 'Unknown') {
    const label = `${result.exercise}  ${result.rep_count}회`;
    ctx.save();
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'left';
    const textW = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.beginPath();
    ctx.roundRect(width / 2 - textW / 2 - 18, height - 72, textW + 36, 52, 10);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.fillText(label, width / 2 - textW / 2, height - 34);
    ctx.restore();
  }

  // 신뢰도 배지
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.roundRect(12, 12, 128, 28, 6);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#000';
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`신뢰도 ${Math.round(result.confidence * 100)}%`, 18, 31);
  ctx.restore();
}

export default function CameraFeed({ isRunning, onResult }: CameraFeedProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isRunningRef = useRef(isRunning);
  const onResultRef = useRef(onResult);
  const loopActiveRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [frameCount, setFrameCount] = useState(0);
  const [partialBody, setPartialBody] = useState(false);

  isRunningRef.current = isRunning;
  onResultRef.current = onResult;

  const drawFrame = useCallback(
    (frameB64: string, result: RecognitionResult, partial: boolean) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        drawOverlay(ctx, canvas.width, canvas.height, result, partial);
      };
      img.src = `data:image/jpeg;base64,${frameB64}`;
    },
    [],
  );

  useEffect(() => {
    if (!isRunning) {
      loopActiveRef.current = false;
      return;
    }

    loopActiveRef.current = true;
    setError(null);

    async function loop() {
      let consecutiveErrors = 0;
      while (loopActiveRef.current && isRunningRef.current) {
        try {
          const data = await getFrameResult();
          consecutiveErrors = 0;
          setError(null);

          const partial = data.partial_body ?? false;
          setPartialBody(partial);

          const result: RecognitionResult = {
            exercise: data.exercise,
            confidence: data.confidence,
            rep_count: data.rep_count ?? 0,
            weight_kg: 0,
            landmarks: data.landmarks,
          };

          if (data.frame) {
            drawFrame(data.frame, result, partial);
            setFrameCount((c) => c + 1);
          }
          onResultRef.current?.(result);
        } catch (err) {
          consecutiveErrors++;
          const msg = err instanceof Error ? err.message : String(err);
          console.error('[CameraFeed] getFrameResult error:', msg);
          if (consecutiveErrors >= 3) setError(msg);
          await new Promise((r) => setTimeout(r, 200));
        }
      }
    }

    loop();
    return () => { loopActiveRef.current = false; };
  }, [isRunning, drawFrame]);

  return (
    <div className="relative w-full h-full">
      <canvas
        ref={canvasRef}
        data-testid="camera-canvas"
        width={640}
        height={480}
        className="w-full h-full object-contain bg-zinc-900 rounded-xl"
      />

      {/* 전신 안 보일 때 하단 상태바 */}
      {partialBody && !error && frameCount > 0 && (
        <div className="absolute top-3 right-3 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-yellow-500/90 text-black text-xs font-bold">
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
          </svg>
          전신 필요
        </div>
      )}

      {error && (
        <div className="absolute bottom-4 left-4 right-4 bg-red-900/80 text-red-200 text-xs p-2 rounded-lg font-mono break-all">
          {error}
        </div>
      )}

      {frameCount > 0 && !error && !partialBody && (
        <div className="absolute bottom-4 right-4 text-zinc-500 text-xs">
          frame #{frameCount}
        </div>
      )}
    </div>
  );
}
