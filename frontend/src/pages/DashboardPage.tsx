import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { getTodaySummary, getWeeklyStats, getPersonalRecords } from '../lib/invoke';
import TodaySummaryCard from '../components/dashboard/TodaySummaryCard';
import WeeklyStatsCard from '../components/dashboard/WeeklyStatsCard';
import PersonalRecordsCard from '../components/dashboard/PersonalRecordsCard';

// ---------------------------------------------------------------------------
// Skeleton loader
// ---------------------------------------------------------------------------
function SkeletonCard() {
  return (
    <div className="bg-zinc-800 rounded-xl p-6 animate-pulse">
      <div className="h-3 w-24 bg-zinc-700 rounded mb-4" />
      <div className="h-8 w-40 bg-zinc-700 rounded mb-2" />
      <div className="h-3 w-32 bg-zinc-700 rounded" />
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div data-testid="dashboard-loading" className="flex flex-col gap-4 p-4">
      <SkeletonCard />
      <SkeletonCard />
      <SkeletonCard />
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
      data-testid="dashboard-error"
      className="flex flex-col items-center justify-center gap-4 p-8 text-center"
    >
      <div className="flex flex-col gap-2">
        <p className="text-lg font-semibold text-zinc-200">Failed to load dashboard</p>
        <p className="text-sm text-zinc-500">
          Could not connect to the database. Please try again.
        </p>
      </div>
      <button
        onClick={onRetry}
        className="min-h-[44px] min-w-[44px] px-6 py-2 bg-zinc-700 hover:bg-zinc-600 text-zinc-100 font-medium rounded-lg transition-colors duration-150"
        aria-label="Retry loading dashboard"
      >
        Retry
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Dashboard Page
// ---------------------------------------------------------------------------
export default function DashboardPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const todayQuery = useQuery({
    queryKey: ['today_summary'],
    queryFn: getTodaySummary,
  });

  const weeklyQuery = useQuery({
    queryKey: ['weekly_stats'],
    queryFn: getWeeklyStats,
  });

  const prQuery = useQuery({
    queryKey: ['personal_records'],
    queryFn: getPersonalRecords,
  });

  const isLoading = todayQuery.isLoading || weeklyQuery.isLoading || prQuery.isLoading;
  const isError = todayQuery.isError || weeklyQuery.isError || prQuery.isError;

  function handleRetry() {
    queryClient.invalidateQueries({ queryKey: ['today_summary'] });
    queryClient.invalidateQueries({ queryKey: ['weekly_stats'] });
    queryClient.invalidateQueries({ queryKey: ['personal_records'] });
    todayQuery.refetch();
    weeklyQuery.refetch();
    prQuery.refetch();
  }

  if (isLoading) {
    return <DashboardSkeleton />;
  }

  if (isError) {
    return <ErrorState onRetry={handleRetry} />;
  }

  // Provide safe fallbacks for data
  const today = todayQuery.data ?? { session: null, sets: [], total_volume_kg: 0 };
  const weekly = weeklyQuery.data ?? { session_count: 0, total_volume_kg: 0, exercise_count: 0 };
  const records = prQuery.data ?? [];

  return (
    <div className="flex flex-col gap-4 p-4 animate-fade-in">
      {/* Today Summary */}
      <TodaySummaryCard summary={today} />

      {/* Weekly Stats */}
      <WeeklyStatsCard stats={weekly} />

      {/* Personal Records */}
      <PersonalRecordsCard records={records} />

      {/* Start Workout CTA */}
      <button
        data-testid="start-workout-button"
        onClick={() => navigate('/workout')}
        className="min-h-[44px] w-full py-3 bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white font-semibold rounded-xl transition-colors duration-150 text-base"
      >
        Start Workout
      </button>
    </div>
  );
}
