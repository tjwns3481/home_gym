import type { WeeklyStats } from '../../types';

interface WeeklyStatsCardProps {
  stats: WeeklyStats;
}

interface StatItemProps {
  label: string;
  value: string | number;
}

function StatItem({ label, value }: StatItemProps) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-2xl font-bold text-zinc-100">{value}</span>
      <span className="text-xs text-zinc-400 uppercase tracking-wider">{label}</span>
    </div>
  );
}

export default function WeeklyStatsCard({ stats }: WeeklyStatsCardProps) {
  return (
    <div
      data-testid="weekly-stats-card"
      className="bg-zinc-800 rounded-xl p-6 flex flex-col gap-4"
    >
      <h2 className="text-sm font-semibold text-zinc-400 uppercase tracking-wider">
        This Week
      </h2>

      <div className="grid grid-cols-3 gap-4">
        <StatItem label="Sessions" value={stats.session_count} />
        <StatItem
          label="Volume"
          value={`${stats.total_volume_kg.toLocaleString()} kg`}
        />
        <StatItem label="Exercises" value={stats.exercise_count} />
      </div>
    </div>
  );
}
