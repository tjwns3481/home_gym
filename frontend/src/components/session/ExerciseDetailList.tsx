import type { Set, Exercise } from '../../types';

interface ExerciseDetailListProps {
  sets: Set[];
  exercises: Exercise[];
  onEditSet: (set: Set) => void;
}

interface ExerciseGroup {
  exercise: Exercise;
  sets: Set[];
}

/**
 * Groups sets by exercise, preserving the order sets first appear.
 * Returns only groups where the exercise definition exists.
 */
function groupSetsByExercise(sets: Set[], exercises: Exercise[]): ExerciseGroup[] {
  const exerciseMap = new Map<string, Exercise>(exercises.map((e) => [e.id, e]));
  // Maintain insertion order using a Map (ES6 guaranteed)
  const groupMap = new Map<string, Set[]>();

  for (const set of sets) {
    if (!exerciseMap.has(set.exercise_id)) continue;
    const existing = groupMap.get(set.exercise_id);
    if (existing) {
      existing.push(set);
    } else {
      groupMap.set(set.exercise_id, [set]);
    }
  }

  return Array.from(groupMap.entries()).flatMap(([exerciseId, groupSets]) => {
    const exercise = exerciseMap.get(exerciseId);
    return exercise ? [{ exercise, sets: groupSets }] : [];
  });
}

interface SetRowProps {
  set: Set;
  onEdit: (set: Set) => void;
}

function SetRow({ set, onEdit }: SetRowProps) {
  return (
    <div
      data-testid={`set-row-${set.id}`}
      className="flex items-center gap-4 py-2 border-b border-zinc-700 last:border-0"
    >
      <span className="text-xs text-zinc-500 w-8">#{set.set_number}</span>
      <span
        data-testid="set-reps"
        className="text-sm text-zinc-200 w-16"
      >
        {set.reps} reps
      </span>
      <span
        data-testid="set-weight"
        className="text-sm text-zinc-200 w-20"
      >
        {set.weight_kg} kg
      </span>
      <span
        data-testid="set-volume"
        className="text-sm text-zinc-400 flex-1"
      >
        {set.volume_kg} kg vol
      </span>
      <button
        data-testid={`edit-set-${set.id}`}
        onClick={() => onEdit(set)}
        className="text-xs text-zinc-400 hover:text-zinc-100 px-2 py-1 rounded border border-zinc-700 hover:border-zinc-500 transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center"
        aria-label={`Edit set ${set.set_number}`}
      >
        Edit
      </button>
    </div>
  );
}

export default function ExerciseDetailList({
  sets,
  exercises,
  onEditSet,
}: ExerciseDetailListProps) {
  const groups = groupSetsByExercise(sets, exercises);

  return (
    <div data-testid="exercise-detail-list" className="flex flex-col gap-4">
      {groups.map(({ exercise, sets: groupSets }) => (
        <div
          key={exercise.id}
          data-testid={`exercise-group-${exercise.id}`}
          className="bg-zinc-800 rounded-xl p-5"
        >
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-semibold text-zinc-100">
              {exercise.name}
            </h3>
            <span className="text-xs text-zinc-500 capitalize bg-zinc-700 px-2 py-0.5 rounded-full">
              {exercise.category}
            </span>
          </div>
          <div className="flex flex-col">
            {groupSets.map((set) => (
              <SetRow key={set.id} set={set} onEdit={onEditSet} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
