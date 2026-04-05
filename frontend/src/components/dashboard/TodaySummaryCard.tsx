import type { TodaySummary } from '../../types';

interface TodaySummaryCardProps {
  summary: TodaySummary;
}

function formatVolume(kg: number): string {
  return `${Math.abs(kg).toLocaleString()} kg`;
}

export default function TodaySummaryCard({ summary }: TodaySummaryCardProps) {
  const hasWorkout = summary.session !== null;

  return (
    <div
      data-testid="today-summary-card"
      className="bg-zinc-800 rounded-xl p-6 flex flex-col gap-3"
    >
      <h2 className="text-sm font-semibold text-zinc-400 uppercase tracking-wider">
        오늘
      </h2>

      {hasWorkout ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-bold text-zinc-100">
              {formatVolume(summary.total_volume_kg)}
            </span>
            <span className="text-sm text-zinc-400">총 볼륨</span>
          </div>

          <div className="flex items-center gap-3 text-sm text-zinc-300">
            <span>
              {summary.sets.length} 세트
            </span>
            {(summary.session!.duration_minutes ?? 0) > 0 && (
              <>
                <span className="text-zinc-600">·</span>
                <span>{summary.session!.duration_minutes} 분</span>
              </>
            )}
          </div>
        </div>
      ) : (
        <div
          data-testid="empty-state-message"
          className="flex flex-col gap-2 py-2"
        >
          <p className="text-lg font-semibold text-zinc-300">오늘 운동 없음</p>
          <p className="text-sm text-zinc-500">
            운동을 시작하고 성과를 기록해보세요.
          </p>
        </div>
      )}
    </div>
  );
}
