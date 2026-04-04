interface RepAdjusterProps {
  repCount: number;
  onIncrement: () => void;
  onDecrement: () => void;
}

export default function RepAdjuster({ repCount, onIncrement, onDecrement }: RepAdjusterProps) {
  return (
    <div className="flex items-center justify-between gap-3 p-3 bg-zinc-800 rounded-xl">
      <span className="text-sm text-zinc-400 font-medium">Adjust Reps</span>
      <div className="flex items-center gap-3">
        <button
          data-testid="rep-decrement-btn"
          onClick={onDecrement}
          disabled={repCount <= 0}
          className="min-w-11 h-11 w-11 flex items-center justify-center rounded-lg bg-zinc-700 text-zinc-100 text-xl font-bold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-zinc-600 active:bg-zinc-500 transition-colors"
          aria-label="Decrease reps"
        >
          &minus;
        </button>

        <span
          data-testid="rep-adjuster-count"
          className="min-w-[2.5rem] text-center text-2xl font-bold text-zinc-100"
        >
          {repCount}
        </span>

        <button
          data-testid="rep-increment-btn"
          onClick={onIncrement}
          className="min-w-11 h-11 w-11 flex items-center justify-center rounded-lg bg-blue-600 text-white text-xl font-bold hover:bg-blue-500 active:bg-blue-400 transition-colors"
          aria-label="Increase reps"
        >
          +
        </button>
      </div>
    </div>
  );
}
