import type { Set } from '../../types';

interface SessionLogProps {
  sets: Set[];
  exerciseName: string;
}

export default function SessionLog({ sets, exerciseName }: SessionLogProps) {
  return (
    <div className="flex flex-col gap-2 p-4 bg-zinc-800 rounded-xl">
      <div className="flex items-center justify-between mb-1">
        <span className="text-sm text-zinc-400 font-medium uppercase tracking-wider">
          Session Log
        </span>
        {sets.length > 0 && (
          <span className="text-xs text-zinc-500">{sets.length} sets</span>
        )}
      </div>

      {sets.length === 0 ? (
        <div
          data-testid="session-log-empty"
          className="text-center py-6 text-zinc-500 text-sm"
        >
          No sets completed yet
        </div>
      ) : (
        <div
          data-testid="session-log-list"
          className="flex flex-col gap-1 max-h-56 overflow-y-auto pr-1"
        >
          {/* Header */}
          <div className="grid grid-cols-4 gap-2 px-2 mb-1 text-xs text-zinc-500 uppercase tracking-wider">
            <span>#</span>
            <span>{exerciseName.length > 8 ? exerciseName.slice(0, 8) + '…' : exerciseName}</span>
            <span>Reps</span>
            <span>Weight</span>
          </div>

          {sets.map((set) => (
            <div
              key={set.id}
              data-testid="session-log-item"
              className="grid grid-cols-4 gap-2 items-center px-2 py-1.5 rounded-lg bg-zinc-700/60 text-sm"
            >
              <span className="font-bold text-zinc-400">{set.set_number}</span>
              <span className="text-zinc-300 truncate">{exerciseName}</span>
              <span className="font-semibold text-blue-400">{set.reps}</span>
              <span className="font-semibold text-zinc-100">{set.weight_kg} kg</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
