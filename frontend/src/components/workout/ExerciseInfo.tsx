import { getConfidenceLevel } from '../../types';

interface ExerciseInfoProps {
  exerciseName: string;
  setNumber: number;
  repCount: number;
  weightKg: number;
  confidence: number;
}

const confidenceClassMap = {
  high: 'confidence-high',
  medium: 'confidence-medium',
  low: 'confidence-low',
} as const;

const confidenceColorMap = {
  high: 'text-green-400',
  medium: 'text-yellow-400',
  low: 'text-red-400',
} as const;

export default function ExerciseInfo({
  exerciseName,
  setNumber,
  repCount,
  weightKg,
  confidence,
}: ExerciseInfoProps) {
  const level = getConfidenceLevel(confidence);
  const confidenceClass = confidenceClassMap[level];
  const confidenceColor = confidenceColorMap[level];
  const confidencePct = Math.round(confidence * 100);

  return (
    <div className="flex flex-col gap-3 p-4 bg-zinc-800 rounded-xl">
      {/* Exercise name */}
      <div className="flex items-center justify-between">
        <span
          data-testid="exercise-name"
          className="text-xl font-bold text-zinc-100 truncate"
        >
          {exerciseName}
        </span>
        <span
          data-testid="confidence-indicator"
          className={`text-xs font-semibold px-2 py-0.5 rounded-full ${confidenceColor} ${confidenceClass}`}
        >
          {confidencePct}%
        </span>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-3 gap-2 text-center">
        {/* Set number */}
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-zinc-400 uppercase tracking-wider">Set</span>
          <span data-testid="set-number" className="text-2xl font-bold text-zinc-100">
            {setNumber}
          </span>
        </div>

        {/* Reps */}
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-zinc-400 uppercase tracking-wider">Reps</span>
          <span data-testid="rep-count" className="text-2xl font-bold text-blue-400">
            {repCount}
          </span>
        </div>

        {/* Weight */}
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-zinc-400 uppercase tracking-wider">Weight</span>
          <span data-testid="weight-display" className="text-2xl font-bold text-zinc-100">
            {weightKg}
            <span className="text-sm font-normal text-zinc-400 ml-1">kg</span>
          </span>
        </div>
      </div>
    </div>
  );
}
