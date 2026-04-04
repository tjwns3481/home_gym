import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import DashboardPage from '../pages/DashboardPage';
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
// Test data
// ---------------------------------------------------------------------------
const mockSession = {
  id: 'session-1',
  date: '2026-04-04',
  total_volume_kg: 1200,
  duration_minutes: 60,
  memo: null,
  created_at: '2026-04-04T09:00:00Z',
  updated_at: '2026-04-04T10:00:00Z',
};

const mockTodaySummaryWithWorkout: TodaySummary = {
  session: mockSession,
  sets: [
    {
      id: 'set-1',
      session_id: 'session-1',
      exercise_id: 'ex-1',
      set_number: 1,
      reps: 5,
      weight_kg: 100,
      volume_kg: 500,
      estimated_at: '2026-04-04T09:05:00Z',
      notes: null,
      created_at: '2026-04-04T09:05:00Z',
    },
  ],
  total_volume_kg: 1200,
};

const mockTodaySummaryEmpty: TodaySummary = {
  session: null,
  sets: [],
  total_volume_kg: 0,
};

const mockWeeklyStats: WeeklyStats = {
  session_count: 4,
  total_volume_kg: 5200,
  exercise_count: 3,
};

const mockPersonalRecords: PersonalRecord[] = [
  { exercise_id: 'ex-1', exercise_name: 'Bench Press', max_weight_kg: 120 },
  { exercise_id: 'ex-2', exercise_name: 'Squat', max_weight_kg: 150 },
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

let navigateTo = '';
function renderDashboard() {
  const qc = makeQueryClient();
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route
            path="/workout"
            element={<div data-testid="workout-page">Workout Page</div>}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  navigateTo = '';
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------
describe('DashboardPage - workout exists state', () => {
  beforeEach(() => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_today_summary') return Promise.resolve(mockTodaySummaryWithWorkout);
      if (cmd === 'get_weekly_stats') return Promise.resolve(mockWeeklyStats);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      return Promise.resolve(null);
    });
  });

  it('renders the TodaySummaryCard with session volume when workout exists', async () => {
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByTestId('today-summary-card')).toBeInTheDocument();
    });
    expect(screen.getByText('1,200 kg')).toBeInTheDocument();
  });

  it('renders WeeklyStatsCard with correct session count', async () => {
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByTestId('weekly-stats-card')).toBeInTheDocument();
    });
    expect(screen.getByText('4')).toBeInTheDocument();
  });

  it('renders WeeklyStatsCard with total volume', async () => {
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByTestId('weekly-stats-card')).toBeInTheDocument();
    });
    expect(screen.getByText('5,200 kg')).toBeInTheDocument();
  });

  it('renders WeeklyStatsCard with exercise count', async () => {
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByTestId('weekly-stats-card')).toBeInTheDocument();
    });
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('renders PersonalRecordsCard with exercise PRs', async () => {
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByTestId('personal-records-card')).toBeInTheDocument();
    });
    expect(screen.getByText('Bench Press')).toBeInTheDocument();
    expect(screen.getByText('Squat')).toBeInTheDocument();
    expect(screen.getByText('120 kg')).toBeInTheDocument();
    expect(screen.getByText('150 kg')).toBeInTheDocument();
  });
});

describe('DashboardPage - empty state (no workout today)', () => {
  beforeEach(() => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_today_summary') return Promise.resolve(mockTodaySummaryEmpty);
      if (cmd === 'get_weekly_stats') return Promise.resolve(mockWeeklyStats);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      return Promise.resolve(null);
    });
  });

  it('shows empty state message when no workout today', async () => {
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByTestId('today-summary-card')).toBeInTheDocument();
    });
    expect(screen.getByText(/no workout today/i)).toBeInTheDocument();
  });

  it('shows encouragement text in empty state', async () => {
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByTestId('today-summary-card')).toBeInTheDocument();
    });
    // Some encouragement text should be present
    expect(screen.getByTestId('empty-state-message')).toBeInTheDocument();
  });
});

describe('DashboardPage - navigation', () => {
  beforeEach(() => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_today_summary') return Promise.resolve(mockTodaySummaryEmpty);
      if (cmd === 'get_weekly_stats') return Promise.resolve(mockWeeklyStats);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      return Promise.resolve(null);
    });
  });

  it('renders a Start Workout button', async () => {
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByTestId('start-workout-button')).toBeInTheDocument();
    });
  });

  it('navigates to /workout when Start Workout is clicked', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByTestId('start-workout-button')).toBeInTheDocument();
    });
    await user.click(screen.getByTestId('start-workout-button'));
    await waitFor(() => {
      expect(screen.getByTestId('workout-page')).toBeInTheDocument();
    });
  });
});

describe('DashboardPage - loading state', () => {
  it('shows loading skeletons while data is being fetched', () => {
    // Never resolve to keep loading state
    mockInvoke.mockImplementation(() => new Promise(() => {}));
    renderDashboard();
    expect(screen.getByTestId('dashboard-loading')).toBeInTheDocument();
  });
});

describe('DashboardPage - error state', () => {
  it('shows error state with retry button when queries fail', async () => {
    mockInvoke.mockImplementation(() => Promise.reject(new Error('Network error')));
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByTestId('dashboard-error')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
  });

  it('retries all queries when retry button is clicked', async () => {
    const user = userEvent.setup();
    mockInvoke.mockImplementation(() => Promise.reject(new Error('Network error')));
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByTestId('dashboard-error')).toBeInTheDocument();
    });

    // Switch mock to succeed
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_today_summary') return Promise.resolve(mockTodaySummaryEmpty);
      if (cmd === 'get_weekly_stats') return Promise.resolve(mockWeeklyStats);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      return Promise.resolve(null);
    });

    await user.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() => {
      expect(screen.getByTestId('today-summary-card')).toBeInTheDocument();
    });
  });
});
