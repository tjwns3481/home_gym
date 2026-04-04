import type { PersonalRecord, Set, Exercise } from '../../types';

interface PrCardProps {
  sets: Set[];
  exercises: Exercise[];
  personalRecords: PersonalRecord[];
}

interface PrAchievement {
  exerciseName: string;
  maxWeightKg: number;
}

/**
 * Computes the maximum weight lifted per exercise from the given sets.
 */
function computeSessionMaxWeights(sets: Set[]): Map<string, number> {
  const maxWeights = new Map<string, number>();
  for (const set of sets) {
    const current = maxWeights.get(set.exercise_id) ?? 0;
    if (set.weight_kg > current) {
      maxWeights.set(set.exercise_id, set.weight_kg);
    }
  }
  return maxWeights;
}

/**
 * Determines which exercises in this session matched or exceeded a personal record.
 */
function findSessionPRs(
  sets: Set[],
  exercises: Exercise[],
  personalRecords: PersonalRecord[],
): PrAchievement[] {
  const exerciseMap = new Map<string, Exercise>(exercises.map((e) => [e.id, e]));
  const prMap = new Map<string, PersonalRecord>(personalRecords.map((pr) => [pr.exercise_id, pr]));
  const sessionMaxWeights = computeSessionMaxWeights(sets);

  return Array.from(sessionMaxWeights.entries()).flatMap(([exerciseId, sessionMax]) => {
    const pr = prMap.get(exerciseId);
    if (!pr || sessionMax < pr.max_weight_kg) return [];
    const exercise = exerciseMap.get(exerciseId);
    return [{ exerciseName: exercise?.name ?? pr.exercise_name, maxWeightKg: sessionMax }];
  });
}

export default function PrCard({ sets, exercises, personalRecords }: PrCardProps) {
  const achievements = findSessionPRs(sets, exercises, personalRecords);

  return (
    <div
      data-testid="pr-card"
      className="bg-zinc-800 rounded-xl p-5 flex flex-col gap-3"
    >
      <h3 className="text-sm font-semibold text-zinc-400 uppercase tracking-wider">
        Personal Records
      </h3>

      {achievements.length === 0 ? (
        <p className="text-sm text-zinc-500">
          No PRs this session. Keep pushing!
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {achievements.map((ach) => (
            <div
              key={ach.exerciseName}
              data-testid={`pr-badge-${ach.exerciseName.toLowerCase().replace(/\s+/g, '-')}`}
              className="flex items-center gap-2 bg-emerald-900/40 border border-emerald-700 rounded-lg px-3 py-2"
            >
              <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider">
                PR
              </span>
              <span className="text-sm font-semibold text-zinc-100">
                {ach.exerciseName}
              </span>
              <span className="text-sm text-emerald-300">
                {ach.maxWeightKg} kg
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
