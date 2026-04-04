import type { Exercise } from '../../types';

export interface FilterState {
  exerciseId: string;
  period: 'all' | '7d' | '30d' | '90d';
  search: string;
}

interface FilterBarProps {
  exercises: Exercise[];
  filters: FilterState;
  onChange: (filters: FilterState) => void;
}

const PERIOD_OPTIONS: { value: FilterState['period']; label: string }[] = [
  { value: 'all', label: 'All Time' },
  { value: '7d', label: 'Last 7 Days' },
  { value: '30d', label: 'Last 30 Days' },
  { value: '90d', label: 'Last 90 Days' },
];

export default function FilterBar({ exercises, filters, onChange }: FilterBarProps) {
  function handleExerciseChange(e: React.ChangeEvent<HTMLSelectElement>) {
    onChange({ ...filters, exerciseId: e.target.value });
  }

  function handlePeriodChange(e: React.ChangeEvent<HTMLSelectElement>) {
    onChange({ ...filters, period: e.target.value as FilterState['period'] });
  }

  function handleSearchChange(e: React.ChangeEvent<HTMLInputElement>) {
    onChange({ ...filters, search: e.target.value });
  }

  const selectClass =
    'bg-zinc-700 text-zinc-100 text-sm rounded-lg px-3 py-2 min-h-[44px] border border-zinc-600 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent';

  return (
    <div
      data-testid="filter-bar"
      className="flex flex-col gap-3 p-4 bg-zinc-800/60 rounded-xl"
    >
      <div className="flex gap-2 flex-wrap">
        {/* Exercise type dropdown */}
        <select
          data-testid="exercise-filter"
          value={filters.exerciseId}
          onChange={handleExerciseChange}
          className={selectClass}
          aria-label="Filter by exercise"
        >
          <option value="">All Exercises</option>
          {exercises.map((ex) => (
            <option key={ex.id} value={ex.id}>
              {ex.name}
            </option>
          ))}
        </select>

        {/* Period filter */}
        <select
          data-testid="period-filter"
          value={filters.period}
          onChange={handlePeriodChange}
          className={selectClass}
          aria-label="Filter by period"
        >
          {PERIOD_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {/* Search input */}
      <input
        data-testid="search-filter"
        type="search"
        placeholder="Search sessions..."
        value={filters.search}
        onChange={handleSearchChange}
        className="bg-zinc-700 text-zinc-100 text-sm rounded-lg px-3 py-2 min-h-[44px] border border-zinc-600 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent placeholder:text-zinc-500 w-full"
        aria-label="Search sessions"
      />
    </div>
  );
}
