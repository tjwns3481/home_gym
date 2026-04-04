import { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getExercises,
  getSessions,
  getSessionsByDate,
  getExerciseStats,
  getGrowthTrend,
} from '../lib/invoke';
import type { FilterState } from '../components/history/FilterBar';
import FilterBar from '../components/history/FilterBar';
import SessionList from '../components/history/SessionList';
import ExerciseStatsCard from '../components/history/ExerciseStatsCard';
import GrowthChart from '../components/history/GrowthChart';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function getPeriodDates(period: FilterState['period']): { dateFrom: string; dateTo: string } | null {
  if (period === 'all') return null;
  const now = new Date();
  const dateTo = now.toISOString().slice(0, 10);
  const days = period === '7d' ? 7 : period === '30d' ? 30 : 90;
  const from = new Date(now);
  from.setDate(from.getDate() - days);
  return { dateFrom: from.toISOString().slice(0, 10), dateTo };
}

// ---------------------------------------------------------------------------
// Skeleton
// ---------------------------------------------------------------------------
function HistorySkeleton() {
  return (
    <div data-testid="history-loading" className="flex flex-col gap-4 p-4">
      {/* Filter bar skeleton */}
      <div className="bg-zinc-800 rounded-xl p-4 h-28 animate-pulse" />
      {/* Stats skeleton */}
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-zinc-800 rounded-xl h-28 animate-pulse" />
        <div className="bg-zinc-800 rounded-xl h-28 animate-pulse" />
      </div>
      {/* Chart skeleton */}
      <div className="bg-zinc-800 rounded-xl h-56 animate-pulse" />
      {/* Session list skeletons */}
      {[...Array(3)].map((_, i) => (
        <div key={i} className="bg-zinc-800 rounded-xl h-16 animate-pulse" />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Error state
// ---------------------------------------------------------------------------
interface ErrorStateProps {
  onRetry: () => void;
}

function ErrorState({ onRetry }: ErrorStateProps) {
  return (
    <div
      data-testid="history-error"
      className="flex flex-col items-center justify-center gap-4 p-8 text-center"
    >
      <div className="flex flex-col gap-2">
        <p className="text-lg font-semibold text-zinc-200">Failed to load history</p>
        <p className="text-sm text-zinc-500">
          Could not connect to the database. Please try again.
        </p>
      </div>
      <button
        onClick={onRetry}
        className="min-h-[44px] min-w-[44px] px-6 py-2 bg-zinc-700 hover:bg-zinc-600 text-zinc-100 font-medium rounded-lg transition-colors duration-150"
        aria-label="Retry loading history"
      >
        Retry
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// History Page
// ---------------------------------------------------------------------------
export default function HistoryPage() {
  const queryClient = useQueryClient();

  const [filters, setFilters] = useState<FilterState>({
    exerciseId: '',
    period: 'all',
    search: '',
  });

  const [chartExerciseId, setChartExerciseId] = useState<string>('');

  // Determine date range from period filter
  const periodDates = useMemo(() => getPeriodDates(filters.period), [filters.period]);

  // Queries
  const exercisesQuery = useQuery({
    queryKey: ['exercises'],
    queryFn: getExercises,
  });

  const sessionsQuery = useQuery({
    queryKey: ['sessions', filters.period],
    queryFn: () =>
      periodDates
        ? getSessionsByDate(periodDates.dateFrom, periodDates.dateTo, { limit: 200 })
        : getSessions({ limit: 200 }),
  });

  const statsQuery = useQuery({
    queryKey: ['exercise_stats', filters.exerciseId],
    queryFn: () => getExerciseStats(filters.exerciseId || undefined),
  });

  // Determine which exercise to show in chart
  const effectiveChartExerciseId = useMemo(() => {
    const exercises = exercisesQuery.data ?? [];
    if (chartExerciseId && exercises.some((e) => e.id === chartExerciseId)) {
      return chartExerciseId;
    }
    return exercises[0]?.id ?? '';
  }, [chartExerciseId, exercisesQuery.data]);

  const trendQuery = useQuery({
    queryKey: ['growth_trend', effectiveChartExerciseId, filters.period],
    queryFn: () =>
      effectiveChartExerciseId
        ? getGrowthTrend(
            effectiveChartExerciseId,
            periodDates?.dateFrom,
            periodDates?.dateTo,
          )
        : Promise.resolve([]),
    enabled: !!effectiveChartExerciseId,
  });

  const isLoading =
    exercisesQuery.isLoading ||
    sessionsQuery.isLoading ||
    statsQuery.isLoading;

  const isError =
    exercisesQuery.isError ||
    sessionsQuery.isError ||
    statsQuery.isError;

  function handleRetry() {
    queryClient.invalidateQueries({ queryKey: ['exercises'] });
    queryClient.invalidateQueries({ queryKey: ['sessions'] });
    queryClient.invalidateQueries({ queryKey: ['exercise_stats'] });
    queryClient.invalidateQueries({ queryKey: ['growth_trend'] });
    exercisesQuery.refetch();
    sessionsQuery.refetch();
    statsQuery.refetch();
    trendQuery.refetch();
  }

  if (isLoading) {
    return <HistorySkeleton />;
  }

  if (isError) {
    return <ErrorState onRetry={handleRetry} />;
  }

  const exercises = exercisesQuery.data ?? [];
  const allSessions = sessionsQuery.data?.data ?? [];
  const exerciseStats = statsQuery.data ?? [];
  const trendData = trendQuery.data ?? [];

  // Apply search + exercise filters client-side
  const filteredSessions = allSessions.filter((session) => {
    if (filters.search.trim()) {
      const q = filters.search.trim().toLowerCase();
      if (!session.date.includes(q) && !(session.memo ?? '').toLowerCase().includes(q)) {
        return false;
      }
    }
    return true;
  });

  // Filter stats by selected exercise if any
  const filteredStats = filters.exerciseId
    ? exerciseStats.filter((s) => s.exercise_id === filters.exerciseId)
    : exerciseStats;

  return (
    <div className="flex flex-col gap-4 p-4 animate-fade-in">
      {/* Filter Bar */}
      <FilterBar exercises={exercises} filters={filters} onChange={setFilters} />

      {/* Exercise Stats Cards */}
      {filteredStats.length > 0 && (
        <section data-testid="exercise-stats-section" className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-zinc-400 uppercase tracking-wider px-1">
            Exercise Stats
          </h2>
          <div className="grid grid-cols-2 gap-3">
            {filteredStats.map((stats) => (
              <ExerciseStatsCard key={stats.exercise_id} stats={stats} />
            ))}
          </div>
        </section>
      )}

      {/* Growth Chart */}
      {exercises.length > 0 && (
        <GrowthChart
          exercises={exercises}
          selectedExerciseId={effectiveChartExerciseId}
          onExerciseChange={setChartExerciseId}
          trendData={trendData}
        />
      )}

      {/* Session List */}
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold text-zinc-400 uppercase tracking-wider px-1">
          Sessions
        </h2>
        <SessionList sessions={filteredSessions} />
      </section>
    </div>
  );
}
