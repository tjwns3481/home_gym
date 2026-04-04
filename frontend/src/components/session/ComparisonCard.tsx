import type { Set, Exercise } from '../../types';

interface ComparisonCardProps {
  sets: Set[];
  exercises: Exercise[];
}

interface ExerciseSummary {
  exercise: Exercise;
  totalVolume: number;
  maxWeight: number;
  setCount: number;
}

function summarizeByExercise(sets: Set[], exercises: Exercise[]): ExerciseSummary[] {
  const exerciseMap = new Map<string, Exercise>(exercises.map((e) => [e.id, e]));
  const summaryMap = new Map<string, ExerciseSummary>();

  for (const set of sets) {
    const exercise = exerciseMap.get(set.exercise_id);
    if (!exercise) continue;
    const existing = summaryMap.get(set.exercise_id);
    if (existing) {
      existing.totalVolume += set.volume_kg;
      existing.setCount += 1;
      if (set.weight_kg > existing.maxWeight) {
        existing.maxWeight = set.weight_kg;
      }
    } else {
      summaryMap.set(set.exercise_id, {
        exercise,
        totalVolume: set.volume_kg,
        maxWeight: set.weight_kg,
        setCount: 1,
      });
    }
  }
  return Array.from(summaryMap.values());
}

export default function ComparisonCard({ sets, exercises }: ComparisonCardProps) {
  const summaries = summarizeByExercise(sets, exercises);

  return (
    <div
      data-testid="comparison-card"
      className="bg-zinc-800 rounded-xl p-5 flex flex-col gap-3"
    >
      <h3 className="text-sm font-semibold text-zinc-400 uppercase tracking-wider">
        Session Breakdown
      </h3>

      {summaries.length === 0 ? (
        <p className="text-sm text-zinc-500">No sets recorded.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {summaries.map(({ exercise, totalVolume, maxWeight, setCount }) => (
            <div
              key={exercise.id}
              data-testid={`comparison-row-${exercise.id}`}
              className="flex items-center justify-between py-2 border-b border-zinc-700 last:border-0"
            >
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-semibold text-zinc-200">
                  {exercise.name}
                </span>
                <span className="text-xs text-zinc-500">
                  {setCount} {setCount === 1 ? 'set' : 'sets'} · max {maxWeight} kg
                </span>
              </div>
              <div className="flex flex-col items-end gap-0.5">
                <span className="text-sm font-bold text-zinc-100">
                  {totalVolume.toLocaleString()} kg
                </span>
                <span className="text-xs text-zinc-500">volume</span>
              </div>
            </div>
          ))}
        </div>
      )}

      <p className="text-xs text-zinc-600 mt-1">
        Previous session comparison coming soon.
      </p>
    </div>
  );
}
