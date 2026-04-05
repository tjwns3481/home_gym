import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import HistoryPage from '../pages/HistoryPage';
import type { Session, Exercise, ExerciseStats, GrowthTrend, PaginatedResult } from '../types';

// ---------------------------------------------------------------------------
// Mock @tauri-apps/api/core
// ---------------------------------------------------------------------------
vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}));

import { invoke } from '@tauri-apps/api/core';
const mockInvoke = vi.mocked(invoke);

// ---------------------------------------------------------------------------
// Mock recharts (ResizeObserver / getBoundingClientRect not available in jsdom)
// ---------------------------------------------------------------------------
vi.mock('recharts', async () => {
  const actual = await vi.importActual<typeof import('recharts')>('recharts');
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div data-testid="responsive-container" style={{ width: 500, height: 300 }}>
        {children}
      </div>
    ),
  };
});

// ---------------------------------------------------------------------------
// Test data
// ---------------------------------------------------------------------------
const mockExercises: Exercise[] = [
  { id: 'ex-1', name: 'Bench Press', category: 'chest', created_at: '', updated_at: '' },
  { id: 'ex-2', name: 'Squat', category: 'legs', created_at: '', updated_at: '' },
];

const mockSessions: Session[] = [
  {
    id: 'session-1',
    date: '2026-04-04',
    total_volume_kg: 1200,
    duration_minutes: 60,
    memo: null,
    created_at: '2026-04-04T09:00:00Z',
    updated_at: '2026-04-04T10:00:00Z',
  },
  {
    id: 'session-2',
    date: '2026-04-02',
    total_volume_kg: 900,
    duration_minutes: 45,
    memo: null,
    created_at: '2026-04-02T09:00:00Z',
    updated_at: '2026-04-02T09:45:00Z',
  },
  {
    id: 'session-3',
    date: '2026-03-30',
    total_volume_kg: 1050,
    duration_minutes: 55,
    memo: null,
    created_at: '2026-03-30T09:00:00Z',
    updated_at: '2026-03-30T09:55:00Z',
  },
];

const mockPaginatedSessions: PaginatedResult<Session> = {
  data: mockSessions,
  total: 3,
  limit: 20,
  offset: 0,
};

const mockExerciseStats: ExerciseStats[] = [
  {
    exercise_id: 'ex-1',
    exercise_name: 'Bench Press',
    max_weight_kg: 120,
    total_volume_30d: 8400,
    session_count: 7,
  },
  {
    exercise_id: 'ex-2',
    exercise_name: 'Squat',
    max_weight_kg: 150,
    total_volume_30d: 12000,
    session_count: 6,
  },
];

const mockGrowthTrend: GrowthTrend[] = [
  { date: '2026-03-01', exercise_id: 'ex-1', weight_kg: 100 },
  { date: '2026-03-15', exercise_id: 'ex-1', weight_kg: 110 },
  { date: '2026-04-01', exercise_id: 'ex-1', weight_kg: 120 },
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

function renderHistory() {
  const qc = makeQueryClient();
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/history']}>
        <Routes>
          <Route path="/history" element={<HistoryPage />} />
          <Route
            path="/session/:id"
            element={<div data-testid="session-page">Session Page</div>}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function setupDefaultMocks() {
  mockInvoke.mockImplementation((cmd, _args) => {
    if (cmd === 'get_exercises') return Promise.resolve(mockExercises);
    if (cmd === 'get_sessions') return Promise.resolve(mockPaginatedSessions);
    if (cmd === 'get_sessions_by_date') return Promise.resolve(mockPaginatedSessions);
    if (cmd === 'get_exercise_stats') return Promise.resolve(mockExerciseStats);
    if (cmd === 'get_growth_trend') return Promise.resolve(mockGrowthTrend);
    return Promise.resolve(null);
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Loading state
// ---------------------------------------------------------------------------
describe('HistoryPage - loading state', () => {
  it('shows loading skeleton while data is being fetched', () => {
    mockInvoke.mockImplementation(() => new Promise(() => {}));
    renderHistory();
    expect(screen.getByTestId('history-loading')).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Error state
// ---------------------------------------------------------------------------
describe('HistoryPage - error state', () => {
  it('shows error state with retry button when queries fail', async () => {
    mockInvoke.mockImplementation(() => Promise.reject(new Error('DB error')));
    renderHistory();
    await waitFor(() => {
      expect(screen.getByTestId('history-error')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
  });

  it('retries queries when retry button is clicked', async () => {
    const user = userEvent.setup();
    mockInvoke.mockImplementation(() => Promise.reject(new Error('DB error')));
    renderHistory();
    await waitFor(() => {
      expect(screen.getByTestId('history-error')).toBeInTheDocument();
    });

    setupDefaultMocks();
    await user.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() => {
      expect(screen.getByTestId('session-list')).toBeInTheDocument();
    });
  });
});

// ---------------------------------------------------------------------------
// Session list rendering
// ---------------------------------------------------------------------------
describe('HistoryPage - session list', () => {
  beforeEach(setupDefaultMocks);

  it('renders the session list container', async () => {
    renderHistory();
    await waitFor(() => {
      expect(screen.getByTestId('session-list')).toBeInTheDocument();
    });
  });

  it('renders session cards for each session', async () => {
    renderHistory();
    await waitFor(() => {
      expect(screen.getAllByTestId('session-card')).toHaveLength(3);
    });
  });

  it('renders session volume on each card', async () => {
    renderHistory();
    await waitFor(() => {
      expect(screen.getByText('1,200 kg')).toBeInTheDocument();
      expect(screen.getByText('900 kg')).toBeInTheDocument();
      expect(screen.getByText('1,050 kg')).toBeInTheDocument();
    });
  });

  it('renders session duration on each card', async () => {
    renderHistory();
    await waitFor(() => {
      expect(screen.getByText('60 min')).toBeInTheDocument();
      expect(screen.getByText('45 min')).toBeInTheDocument();
      expect(screen.getByText('55 min')).toBeInTheDocument();
    });
  });

  it('groups sessions by date (year-month)', async () => {
    renderHistory();
    await waitFor(() => {
      // April 2026 group
      expect(screen.getByTestId('date-group-2026-04')).toBeInTheDocument();
      // March 2026 group
      expect(screen.getByTestId('date-group-2026-03')).toBeInTheDocument();
    });
  });

  it('navigates to /session/:id when a session card is clicked', async () => {
    const user = userEvent.setup();
    renderHistory();
    await waitFor(() => {
      expect(screen.getAllByTestId('session-card')).toHaveLength(3);
    });
    const cards = screen.getAllByTestId('session-card');
    await user.click(cards[0]);
    await waitFor(() => {
      expect(screen.getByTestId('session-page')).toBeInTheDocument();
    });
  });

  it('shows empty state when no sessions exist', async () => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_exercises') return Promise.resolve(mockExercises);
      if (cmd === 'get_sessions') return Promise.resolve({ data: [], total: 0, limit: 20, offset: 0 });
      if (cmd === 'get_sessions_by_date') return Promise.resolve({ data: [], total: 0, limit: 20, offset: 0 });
      if (cmd === 'get_exercise_stats') return Promise.resolve([]);
      if (cmd === 'get_growth_trend') return Promise.resolve([]);
      return Promise.resolve(null);
    });
    renderHistory();
    await waitFor(() => {
      expect(screen.getByTestId('session-list-empty')).toBeInTheDocument();
    });
  });
});

// ---------------------------------------------------------------------------
// Filter bar
// ---------------------------------------------------------------------------
describe('HistoryPage - filter bar', () => {
  beforeEach(setupDefaultMocks);

  it('renders the filter bar', async () => {
    renderHistory();
    await waitFor(() => {
      expect(screen.getByTestId('filter-bar')).toBeInTheDocument();
    });
  });

  it('renders the exercise type dropdown', async () => {
    renderHistory();
    await waitFor(() => {
      expect(screen.getByTestId('exercise-filter')).toBeInTheDocument();
    });
  });

  it('renders the period filter', async () => {
    renderHistory();
    await waitFor(() => {
      expect(screen.getByTestId('period-filter')).toBeInTheDocument();
    });
  });

  it('renders the search input', async () => {
    renderHistory();
    await waitFor(() => {
      expect(screen.getByTestId('search-filter')).toBeInTheDocument();
    });
  });

  it('populates exercise dropdown with exercise names', async () => {
    renderHistory();
    await waitFor(() => {
      const select = screen.getByTestId('exercise-filter') as HTMLSelectElement;
      expect(within(select).getByText('Bench Press')).toBeInTheDocument();
      expect(within(select).getByText('Squat')).toBeInTheDocument();
    });
  });
});

// ---------------------------------------------------------------------------
// Exercise stats cards
// ---------------------------------------------------------------------------
describe('HistoryPage - exercise stats cards', () => {
  beforeEach(setupDefaultMocks);

  it('renders exercise stats section', async () => {
    renderHistory();
    await waitFor(() => {
      expect(screen.getByTestId('exercise-stats-section')).toBeInTheDocument();
    });
  });

  it('renders a stats card for each exercise', async () => {
    renderHistory();
    await waitFor(() => {
      expect(screen.getAllByTestId('exercise-stats-card')).toHaveLength(2);
    });
  });

  it('renders max weight on each stats card', async () => {
    renderHistory();
    await waitFor(() => {
      expect(screen.getByText('120 kg')).toBeInTheDocument();
      expect(screen.getByText('150 kg')).toBeInTheDocument();
    });
  });

  it('renders 30-day volume on each stats card', async () => {
    renderHistory();
    await waitFor(() => {
      expect(screen.getByText('8,400 kg')).toBeInTheDocument();
      expect(screen.getByText('12,000 kg')).toBeInTheDocument();
    });
  });

  it('renders session count on each stats card', async () => {
    renderHistory();
    await waitFor(() => {
      // stats cards render session counts as exact numbers "7" and "6"
      const cards = screen.getAllByTestId('exercise-stats-card');
      expect(within(cards[0]).getByText('7')).toBeInTheDocument();
      expect(within(cards[1]).getByText('6')).toBeInTheDocument();
    });
  });
});

// ---------------------------------------------------------------------------
// Growth chart
// ---------------------------------------------------------------------------
describe('HistoryPage - growth chart', () => {
  beforeEach(setupDefaultMocks);

  it('renders the growth chart section', async () => {
    renderHistory();
    await waitFor(() => {
      expect(screen.getByTestId('growth-chart-section')).toBeInTheDocument();
    });
  });

  it('renders the growth chart container', async () => {
    renderHistory();
    await waitFor(() => {
      expect(screen.getByTestId('growth-chart')).toBeInTheDocument();
    });
  });

  it('renders the exercise selector for the chart', async () => {
    renderHistory();
    await waitFor(() => {
      expect(screen.getByTestId('chart-exercise-select')).toBeInTheDocument();
    });
  });
});
