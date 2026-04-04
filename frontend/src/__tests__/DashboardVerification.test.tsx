/**
 * P3-S1-V: Dashboard Screen Connection Point Verification
 *
 * Verifies:
 *   1. Data binding: today_summary → TodaySummaryCard
 *   2. Data binding: weekly_stats → WeeklyStatsCard
 *   3. Data binding: personal_records → PersonalRecordsCard
 *   4. Navigation: start_workout_button → /workout
 *   5. Navigation: today_summary_card → /session/:id  (MISMATCH DETECTED)
 *   6. Navigation: weekly_stats_card → /history       (MISMATCH DETECTED)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import DashboardPage from '../pages/DashboardPage';
import TodaySummaryCard from '../components/dashboard/TodaySummaryCard';
import WeeklyStatsCard from '../components/dashboard/WeeklyStatsCard';
import PersonalRecordsCard from '../components/dashboard/PersonalRecordsCard';
import type { TodaySummary, WeeklyStats, PersonalRecord } from '../types';

// ---------------------------------------------------------------------------
// Mock @tauri-apps/api/core
// ---------------------------------------------------------------------------
vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}));

import { invoke } from '@tauri-apps/api/core';
const mockInvoke = vi.mocked(invoke);

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const mockSession = {
  id: 'session-abc',
  date: '2026-04-04',
  total_volume_kg: 2400,
  duration_minutes: 75,
  memo: null,
  created_at: '2026-04-04T08:00:00Z',
  updated_at: '2026-04-04T09:15:00Z',
};

const mockTodaySummaryWithWorkout: TodaySummary = {
  session: mockSession,
  sets: [
    {
      id: 'set-1',
      session_id: 'session-abc',
      exercise_id: 'ex-bench',
      set_number: 1,
      reps: 5,
      weight_kg: 120,
      volume_kg: 600,
      estimated_at: '2026-04-04T08:05:00Z',
      notes: null,
      created_at: '2026-04-04T08:05:00Z',
    },
    {
      id: 'set-2',
      session_id: 'session-abc',
      exercise_id: 'ex-squat',
      set_number: 2,
      reps: 5,
      weight_kg: 160,
      volume_kg: 800,
      estimated_at: '2026-04-04T08:20:00Z',
      notes: null,
      created_at: '2026-04-04T08:20:00Z',
    },
  ],
  total_volume_kg: 2400,
};

const mockTodaySummaryEmpty: TodaySummary = {
  session: null,
  sets: [],
  total_volume_kg: 0,
};

const mockWeeklyStats: WeeklyStats = {
  session_count: 5,
  total_volume_kg: 12000,
  exercise_count: 4,
};

const mockPersonalRecords: PersonalRecord[] = [
  { exercise_id: 'ex-deadlift', exercise_name: 'Deadlift', max_weight_kg: 200 },
  { exercise_id: 'ex-squat', exercise_name: 'Squat', max_weight_kg: 160 },
  { exercise_id: 'ex-bench', exercise_name: 'Bench Press', max_weight_kg: 120 },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  });
}

function renderDashboardWithRoutes(initialPath = '/') {
  const qc = makeQueryClient();
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/workout" element={<div data-testid="workout-page">Workout</div>} />
          <Route path="/session/:id" element={<div data-testid="session-detail-page">Session Detail</div>} />
          <Route path="/history" element={<div data-testid="history-page">History</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// 1. Data Binding: today_summary → TodaySummaryCard
// ---------------------------------------------------------------------------

describe('Verification: today_summary → TodaySummaryCard binding', () => {
  it('invokes get_today_summary command on mount', async () => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_today_summary') return Promise.resolve(mockTodaySummaryWithWorkout);
      if (cmd === 'get_weekly_stats') return Promise.resolve(mockWeeklyStats);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      return Promise.resolve(null);
    });

    renderDashboardWithRoutes();

    await waitFor(() => {
      expect(screen.getByTestId('today-summary-card')).toBeInTheDocument();
    });

    expect(mockInvoke).toHaveBeenCalledWith('get_today_summary');
  });

  it('passes total_volume_kg from today_summary to TodaySummaryCard for display', async () => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_today_summary') return Promise.resolve(mockTodaySummaryWithWorkout);
      if (cmd === 'get_weekly_stats') return Promise.resolve(mockWeeklyStats);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      return Promise.resolve(null);
    });

    renderDashboardWithRoutes();

    await waitFor(() => {
      expect(screen.getByTestId('today-summary-card')).toBeInTheDocument();
    });

    // total_volume_kg: 2400 should render as "2,400 kg"
    expect(screen.getByText('2,400 kg')).toBeInTheDocument();
  });

  it('passes sets array length from today_summary to TodaySummaryCard', async () => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_today_summary') return Promise.resolve(mockTodaySummaryWithWorkout);
      if (cmd === 'get_weekly_stats') return Promise.resolve(mockWeeklyStats);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      return Promise.resolve(null);
    });

    renderDashboardWithRoutes();

    await waitFor(() => {
      expect(screen.getByTestId('today-summary-card')).toBeInTheDocument();
    });

    // 2 sets in mockTodaySummaryWithWorkout
    expect(screen.getByText('2 sets')).toBeInTheDocument();
  });

  it('passes session.duration_minutes from today_summary to TodaySummaryCard', async () => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_today_summary') return Promise.resolve(mockTodaySummaryWithWorkout);
      if (cmd === 'get_weekly_stats') return Promise.resolve(mockWeeklyStats);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      return Promise.resolve(null);
    });

    renderDashboardWithRoutes();

    await waitFor(() => {
      expect(screen.getByTestId('today-summary-card')).toBeInTheDocument();
    });

    // duration_minutes: 75
    expect(screen.getByText('75 min')).toBeInTheDocument();
  });

  it('shows empty state when today_summary has no session', async () => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_today_summary') return Promise.resolve(mockTodaySummaryEmpty);
      if (cmd === 'get_weekly_stats') return Promise.resolve(mockWeeklyStats);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      return Promise.resolve(null);
    });

    renderDashboardWithRoutes();

    await waitFor(() => {
      expect(screen.getByTestId('today-summary-card')).toBeInTheDocument();
    });

    expect(screen.getByTestId('empty-state-message')).toBeInTheDocument();
    expect(screen.getByText(/no workout today/i)).toBeInTheDocument();
  });

  it('TodaySummaryCard renders directly with workout data props', () => {
    render(<TodaySummaryCard summary={mockTodaySummaryWithWorkout} />);

    expect(screen.getByTestId('today-summary-card')).toBeInTheDocument();
    expect(screen.getByText('2,400 kg')).toBeInTheDocument();
    expect(screen.getByText('2 sets')).toBeInTheDocument();
    expect(screen.getByText('75 min')).toBeInTheDocument();
  });

  it('TodaySummaryCard renders directly with empty data props', () => {
    render(<TodaySummaryCard summary={mockTodaySummaryEmpty} />);

    expect(screen.getByTestId('today-summary-card')).toBeInTheDocument();
    expect(screen.getByTestId('empty-state-message')).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// 2. Data Binding: weekly_stats → WeeklyStatsCard
// ---------------------------------------------------------------------------

describe('Verification: weekly_stats → WeeklyStatsCard binding', () => {
  it('invokes get_weekly_stats command on mount', async () => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_today_summary') return Promise.resolve(mockTodaySummaryEmpty);
      if (cmd === 'get_weekly_stats') return Promise.resolve(mockWeeklyStats);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      return Promise.resolve(null);
    });

    renderDashboardWithRoutes();

    await waitFor(() => {
      expect(screen.getByTestId('weekly-stats-card')).toBeInTheDocument();
    });

    expect(mockInvoke).toHaveBeenCalledWith('get_weekly_stats');
  });

  it('passes session_count from weekly_stats to WeeklyStatsCard', async () => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_today_summary') return Promise.resolve(mockTodaySummaryEmpty);
      if (cmd === 'get_weekly_stats') return Promise.resolve(mockWeeklyStats);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      return Promise.resolve(null);
    });

    renderDashboardWithRoutes();

    await waitFor(() => {
      expect(screen.getByTestId('weekly-stats-card')).toBeInTheDocument();
    });

    // session_count: 5
    expect(screen.getByText('5')).toBeInTheDocument();
  });

  it('passes total_volume_kg from weekly_stats to WeeklyStatsCard', async () => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_today_summary') return Promise.resolve(mockTodaySummaryEmpty);
      if (cmd === 'get_weekly_stats') return Promise.resolve(mockWeeklyStats);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      return Promise.resolve(null);
    });

    renderDashboardWithRoutes();

    await waitFor(() => {
      expect(screen.getByTestId('weekly-stats-card')).toBeInTheDocument();
    });

    // total_volume_kg: 12000 should render as "12,000 kg"
    expect(screen.getByText('12,000 kg')).toBeInTheDocument();
  });

  it('passes exercise_count from weekly_stats to WeeklyStatsCard', async () => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_today_summary') return Promise.resolve(mockTodaySummaryEmpty);
      if (cmd === 'get_weekly_stats') return Promise.resolve(mockWeeklyStats);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      return Promise.resolve(null);
    });

    renderDashboardWithRoutes();

    await waitFor(() => {
      expect(screen.getByTestId('weekly-stats-card')).toBeInTheDocument();
    });

    // exercise_count: 4
    expect(screen.getByText('4')).toBeInTheDocument();
  });

  it('WeeklyStatsCard renders directly with stats props', () => {
    render(<WeeklyStatsCard stats={mockWeeklyStats} />);

    expect(screen.getByTestId('weekly-stats-card')).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByText('12,000 kg')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// 3. Data Binding: personal_records → PersonalRecordsCard
// ---------------------------------------------------------------------------

describe('Verification: personal_records → PersonalRecordsCard binding', () => {
  it('invokes get_personal_records command on mount', async () => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_today_summary') return Promise.resolve(mockTodaySummaryEmpty);
      if (cmd === 'get_weekly_stats') return Promise.resolve(mockWeeklyStats);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      return Promise.resolve(null);
    });

    renderDashboardWithRoutes();

    await waitFor(() => {
      expect(screen.getByTestId('personal-records-card')).toBeInTheDocument();
    });

    expect(mockInvoke).toHaveBeenCalledWith('get_personal_records');
  });

  it('passes all records from personal_records to PersonalRecordsCard', async () => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_today_summary') return Promise.resolve(mockTodaySummaryEmpty);
      if (cmd === 'get_weekly_stats') return Promise.resolve(mockWeeklyStats);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      return Promise.resolve(null);
    });

    renderDashboardWithRoutes();

    await waitFor(() => {
      expect(screen.getByTestId('personal-records-card')).toBeInTheDocument();
    });

    expect(screen.getByText('Deadlift')).toBeInTheDocument();
    expect(screen.getByText('Squat')).toBeInTheDocument();
    expect(screen.getByText('Bench Press')).toBeInTheDocument();
    expect(screen.getByText('200 kg')).toBeInTheDocument();
    expect(screen.getByText('160 kg')).toBeInTheDocument();
    expect(screen.getByText('120 kg')).toBeInTheDocument();
  });

  it('shows empty state when personal_records is an empty array', async () => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_today_summary') return Promise.resolve(mockTodaySummaryEmpty);
      if (cmd === 'get_weekly_stats') return Promise.resolve(mockWeeklyStats);
      if (cmd === 'get_personal_records') return Promise.resolve([]);
      return Promise.resolve(null);
    });

    renderDashboardWithRoutes();

    await waitFor(() => {
      expect(screen.getByTestId('personal-records-card')).toBeInTheDocument();
    });

    expect(screen.getByText(/no records yet/i)).toBeInTheDocument();
  });

  it('PersonalRecordsCard renders directly with records props', () => {
    render(<PersonalRecordsCard records={mockPersonalRecords} />);

    expect(screen.getByTestId('personal-records-card')).toBeInTheDocument();
    expect(screen.getByText('Deadlift')).toBeInTheDocument();
    expect(screen.getByText('200 kg')).toBeInTheDocument();
  });

  it('PersonalRecordsCard renders directly with empty records props', () => {
    render(<PersonalRecordsCard records={[]} />);

    expect(screen.getByTestId('personal-records-card')).toBeInTheDocument();
    expect(screen.getByText(/no records yet/i)).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// 4. Navigation: start_workout_button → /workout
// ---------------------------------------------------------------------------

describe('Verification: start_workout_button → /workout navigation', () => {
  beforeEach(() => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_today_summary') return Promise.resolve(mockTodaySummaryEmpty);
      if (cmd === 'get_weekly_stats') return Promise.resolve(mockWeeklyStats);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      return Promise.resolve(null);
    });
  });

  it('start_workout_button is present in the DOM', async () => {
    renderDashboardWithRoutes();

    await waitFor(() => {
      expect(screen.getByTestId('start-workout-button')).toBeInTheDocument();
    });
  });

  it('clicking start_workout_button navigates to /workout route', async () => {
    const user = userEvent.setup();
    renderDashboardWithRoutes();

    await waitFor(() => {
      expect(screen.getByTestId('start-workout-button')).toBeInTheDocument();
    });

    await user.click(screen.getByTestId('start-workout-button'));

    await waitFor(() => {
      expect(screen.getByTestId('workout-page')).toBeInTheDocument();
    });

    expect(screen.queryByTestId('start-workout-button')).not.toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// 5. Navigation: today_summary_card → /session/:id
//    MISMATCH: TodaySummaryCard has NO click handler / navigate call.
//    This test documents the MISSING connection.
// ---------------------------------------------------------------------------

describe('Verification: today_summary_card → /session/:id navigation [MISMATCH]', () => {
  beforeEach(() => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_today_summary') return Promise.resolve(mockTodaySummaryWithWorkout);
      if (cmd === 'get_weekly_stats') return Promise.resolve(mockWeeklyStats);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      return Promise.resolve(null);
    });
  });

  it('MISMATCH: today_summary_card is NOT navigable to /session/:id — no onClick handler exists', async () => {
    const user = userEvent.setup();
    renderDashboardWithRoutes();

    await waitFor(() => {
      expect(screen.getByTestId('today-summary-card')).toBeInTheDocument();
    });

    // Click the card — there is no navigation handler so /session/:id should NOT appear
    await user.click(screen.getByTestId('today-summary-card'));

    // The session detail page is NOT rendered — navigation is missing
    expect(screen.queryByTestId('session-detail-page')).not.toBeInTheDocument();

    // The dashboard is still showing — we did NOT navigate away
    expect(screen.getByTestId('today-summary-card')).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// 6. Navigation: weekly_stats_card → /history
//    MISMATCH: WeeklyStatsCard has NO click handler / navigate call.
//    This test documents the MISSING connection.
// ---------------------------------------------------------------------------

describe('Verification: weekly_stats_card → /history navigation [MISMATCH]', () => {
  beforeEach(() => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_today_summary') return Promise.resolve(mockTodaySummaryEmpty);
      if (cmd === 'get_weekly_stats') return Promise.resolve(mockWeeklyStats);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      return Promise.resolve(null);
    });
  });

  it('MISMATCH: weekly_stats_card is NOT navigable to /history — no onClick handler exists', async () => {
    const user = userEvent.setup();
    renderDashboardWithRoutes();

    await waitFor(() => {
      expect(screen.getByTestId('weekly-stats-card')).toBeInTheDocument();
    });

    // Click the card — there is no navigation handler so /history should NOT appear
    await user.click(screen.getByTestId('weekly-stats-card'));

    // The history page is NOT rendered — navigation is missing
    expect(screen.queryByTestId('history-page')).not.toBeInTheDocument();

    // The dashboard is still showing — we did NOT navigate away
    expect(screen.getByTestId('weekly-stats-card')).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// 7. TypeScript ↔ Rust model type compatibility checks (structural)
// ---------------------------------------------------------------------------

describe('Verification: TypeScript types match Rust models', () => {
  it('TodaySummary type accepts Rust-serialised shape', () => {
    // Rust serialises TodaySummary as { session: Session | null, sets: Set[], total_volume_kg: f64 }
    const rustPayload: TodaySummary = {
      session: {
        id: 's1',
        date: '2026-04-04',
        total_volume_kg: 500.0,
        duration_minutes: 30,   // Rust f64, TS number — compatible
        memo: null,
        created_at: '2026-04-04T08:00:00Z',
        updated_at: '2026-04-04T08:30:00Z',
      },
      sets: [],
      total_volume_kg: 500.0,
    };

    render(<TodaySummaryCard summary={rustPayload} />);
    expect(screen.getByTestId('today-summary-card')).toBeInTheDocument();
    expect(screen.getByText('500 kg')).toBeInTheDocument();
  });

  it('WeeklyStats type accepts Rust-serialised shape', () => {
    // Rust serialises WeeklyStats as { session_count: i64, total_volume_kg: f64, exercise_count: i64 }
    const rustPayload: WeeklyStats = {
      session_count: 3,    // Rust i64, TS number — compatible
      total_volume_kg: 900.0,
      exercise_count: 2,   // Rust i64, TS number — compatible
    };

    render(<WeeklyStatsCard stats={rustPayload} />);
    expect(screen.getByTestId('weekly-stats-card')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('900 kg')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
  });

  it('PersonalRecord type accepts Rust-serialised shape', () => {
    // Rust serialises PersonalRecord as { exercise_id: String, exercise_name: String, max_weight_kg: f64 }
    const rustPayload: PersonalRecord[] = [
      { exercise_id: 'ex-1', exercise_name: 'Deadlift', max_weight_kg: 220.5 },
    ];

    render(<PersonalRecordsCard records={rustPayload} />);
    expect(screen.getByTestId('personal-records-card')).toBeInTheDocument();
    expect(screen.getByText('Deadlift')).toBeInTheDocument();
    expect(screen.getByText('220.5 kg')).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// 8. Invoke command names match registered Tauri commands
// ---------------------------------------------------------------------------

describe('Verification: invoke command names match Tauri command registrations', () => {
  it('calls invoke with exact command name "get_today_summary"', async () => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_today_summary') return Promise.resolve(mockTodaySummaryEmpty);
      if (cmd === 'get_weekly_stats') return Promise.resolve(mockWeeklyStats);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      return Promise.resolve(null);
    });

    renderDashboardWithRoutes();

    await waitFor(() => {
      expect(screen.getByTestId('today-summary-card')).toBeInTheDocument();
    });

    const callArgs = mockInvoke.mock.calls.map((c) => c[0]);
    expect(callArgs).toContain('get_today_summary');
  });

  it('calls invoke with exact command name "get_weekly_stats"', async () => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_today_summary') return Promise.resolve(mockTodaySummaryEmpty);
      if (cmd === 'get_weekly_stats') return Promise.resolve(mockWeeklyStats);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      return Promise.resolve(null);
    });

    renderDashboardWithRoutes();

    await waitFor(() => {
      expect(screen.getByTestId('weekly-stats-card')).toBeInTheDocument();
    });

    const callArgs = mockInvoke.mock.calls.map((c) => c[0]);
    expect(callArgs).toContain('get_weekly_stats');
  });

  it('calls invoke with exact command name "get_personal_records"', async () => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_today_summary') return Promise.resolve(mockTodaySummaryEmpty);
      if (cmd === 'get_weekly_stats') return Promise.resolve(mockWeeklyStats);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      return Promise.resolve(null);
    });

    renderDashboardWithRoutes();

    await waitFor(() => {
      expect(screen.getByTestId('personal-records-card')).toBeInTheDocument();
    });

    const callArgs = mockInvoke.mock.calls.map((c) => c[0]);
    expect(callArgs).toContain('get_personal_records');
  });

  it('calls invoke with no extra arguments for get_today_summary', async () => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_today_summary') return Promise.resolve(mockTodaySummaryEmpty);
      if (cmd === 'get_weekly_stats') return Promise.resolve(mockWeeklyStats);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      return Promise.resolve(null);
    });

    renderDashboardWithRoutes();

    await waitFor(() => {
      expect(screen.getByTestId('today-summary-card')).toBeInTheDocument();
    });

    const todayCall = mockInvoke.mock.calls.find((c) => c[0] === 'get_today_summary');
    expect(todayCall).toBeDefined();
    // No payload argument — matches Rust command signature (no params beyond AppHandle)
    expect(todayCall!.length).toBe(1);
  });
});
