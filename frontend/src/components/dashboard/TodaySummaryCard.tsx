import type { TodaySummary } from '../../types';

interface TodaySummaryCardProps {
  summary: TodaySummary;
}

function formatVolume(kg: number): string {
  return `${kg.toLocaleString()} kg`;
}

export default function TodaySummaryCard({ summary }: TodaySummaryCardProps) {
  const hasWorkout = summary.session !== null;

  return (
    <div
      data-testid="today-summary-card"
      className="bg-zinc-800 rounded-xl p-6 flex flex-col gap-3"
    >
      <h2 className="text-sm font-semibold text-zinc-400 uppercase tracking-wider">
        Today
      </h2>

      {hasWorkout ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-bold text-zinc-100">
              {formatVolume(summary.total_volume_kg)}
            </span>
            <span className="text-sm text-zinc-400">total volume</span>
          </div>

          <div className="flex items-center gap-3 text-sm text-zinc-300">
            <span>
              {summary.sets.length} {summary.sets.length === 1 ? 'set' : 'sets'}
            </span>
            {(summary.session!.duration_minutes ?? 0) > 0 && (
              <>
                <span className="text-zinc-600">·</span>
                <span>{summary.session!.duration_minutes} min</span>
              </>
            )}
          </div>
        </div>
      ) : (
        <div
          data-testid="empty-state-message"
          className="flex flex-col gap-2 py-2"
        >
          <p className="text-lg font-semibold text-zinc-300">No workout today</p>
          <p className="text-sm text-zinc-500">
            Ready to crush it? Start your workout and track your progress.
          </p>
        </div>
      )}
    </div>
  );
}
