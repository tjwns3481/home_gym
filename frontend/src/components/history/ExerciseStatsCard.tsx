import type { ExerciseStats } from '../../types';

interface ExerciseStatsCardProps {
  stats: ExerciseStats;
}

interface StatRowProps {
  label: string;
  value: string;
}

function StatRow({ label, value }: StatRowProps) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs text-zinc-500 uppercase tracking-wider">{label}</span>
      <span className="text-sm font-semibold text-zinc-200">{value}</span>
    </div>
  );
}

export default function ExerciseStatsCard({ stats }: ExerciseStatsCardProps) {
  return (
    <div
      data-testid="exercise-stats-card"
      className="bg-zinc-800 rounded-xl p-4 flex flex-col gap-3"
    >
      <h3 className="text-sm font-bold text-zinc-100 truncate">{stats.exercise_name}</h3>

      <div className="flex flex-col gap-2">
        <StatRow
          label="Max Weight"
          value={`${stats.max_weight_kg.toLocaleString()} kg`}
        />
        <StatRow
          label="30d Volume"
          value={`${stats.total_volume_30d.toLocaleString()} kg`}
        />
        <StatRow
          label="Sessions"
          value={`${stats.session_count}`}
        />
      </div>
    </div>
  );
}
