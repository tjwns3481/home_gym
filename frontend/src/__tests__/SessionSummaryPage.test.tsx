import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import SessionSummaryPage from '../pages/SessionSummaryPage';
import type { Session, Set, Exercise, PersonalRecord } from '../types';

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
const mockSession: Session = {
  id: 'session-1',
  date: '2026-04-04',
  total_volume_kg: 2700,
  duration_minutes: 75,
  memo: 'Great workout!',
  created_at: '2026-04-04T09:00:00Z',
  updated_at: '2026-04-04T10:15:00Z',
};

const mockExercises: Exercise[] = [
  {
    id: 'ex-1',
    name: 'Bench Press',
    category: 'chest',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'ex-2',
    name: 'Squat',
    category: 'legs',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
];

const mockSets: Set[] = [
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
  {
    id: 'set-2',
    session_id: 'session-1',
    exercise_id: 'ex-1',
    set_number: 2,
    reps: 5,
    weight_kg: 100,
    volume_kg: 500,
    estimated_at: '2026-04-04T09:10:00Z',
    notes: null,
    created_at: '2026-04-04T09:10:00Z',
  },
  {
    id: 'set-3',
    session_id: 'session-1',
    exercise_id: 'ex-2',
    set_number: 1,
    reps: 3,
    weight_kg: 140,
    volume_kg: 420,
    estimated_at: '2026-04-04T09:30:00Z',
    notes: null,
    created_at: '2026-04-04T09:30:00Z',
  },
];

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

function renderSession(id = 'session-1') {
  const qc = makeQueryClient();
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[`/session/${id}`]}>
        <Routes>
          <Route path="/session/:id" element={<SessionSummaryPage />} />
          <Route path="/" element={<div data-testid="dashboard-page">Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockInvoke.mockImplementation((cmd, _args) => {
    if (cmd === 'get_session_by_id') return Promise.resolve(mockSession);
    if (cmd === 'get_sets_by_session') return Promise.resolve(mockSets);
    if (cmd === 'get_exercises') return Promise.resolve(mockExercises);
    if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
    return Promise.resolve(null);
  });
});

// ---------------------------------------------------------------------------
// SessionHeader tests
// ---------------------------------------------------------------------------
describe('SessionSummaryPage - session header', () => {
  it('renders session date', async () => {
    renderSession();
    await waitFor(() => {
      expect(screen.getByTestId('session-header')).toBeInTheDocument();
    });
    expect(screen.getByTestId('session-date')).toBeInTheDocument();
    expect(screen.getByTestId('session-date').textContent).toMatch(/2026/);
  });

  it('renders session total volume', async () => {
    renderSession();
    await waitFor(() => {
      expect(screen.getByTestId('session-total-volume')).toBeInTheDocument();
    });
    expect(screen.getByTestId('session-total-volume').textContent).toMatch(/2,700/);
  });

  it('renders session duration', async () => {
    renderSession();
    await waitFor(() => {
      expect(screen.getByTestId('session-duration')).toBeInTheDocument();
    });
    expect(screen.getByTestId('session-duration').textContent).toMatch(/75/);
  });
});

// ---------------------------------------------------------------------------
// ExerciseDetailList tests
// ---------------------------------------------------------------------------
describe('SessionSummaryPage - exercise detail list', () => {
  it('renders exercise groups', async () => {
    renderSession();
    await waitFor(() => {
      expect(screen.getByTestId('exercise-detail-list')).toBeInTheDocument();
    });
    const list = screen.getByTestId('exercise-detail-list');
    expect(within(list).getByText('Bench Press')).toBeInTheDocument();
    expect(within(list).getByText('Squat')).toBeInTheDocument();
  });

  it('renders sets grouped by exercise with set numbers', async () => {
    renderSession();
    await waitFor(() => {
      expect(screen.getByTestId('exercise-detail-list')).toBeInTheDocument();
    });
    // Bench Press has 2 sets
    const benchGroup = screen.getByTestId('exercise-group-ex-1');
    expect(within(benchGroup).getAllByTestId(/^set-row-/)).toHaveLength(2);
  });

  it('renders set details: reps, weight, volume', async () => {
    renderSession();
    await waitFor(() => {
      expect(screen.getByTestId('exercise-detail-list')).toBeInTheDocument();
    });
    // set-1: 5 reps × 100 kg = 500 kg volume
    const setRow = screen.getByTestId('set-row-set-1');
    expect(within(setRow).getByTestId('set-reps').textContent).toMatch(/5/);
    expect(within(setRow).getByTestId('set-weight').textContent).toMatch(/100/);
    expect(within(setRow).getByTestId('set-volume').textContent).toMatch(/500/);
  });

  it('renders an edit button on each set row', async () => {
    renderSession();
    await waitFor(() => {
      expect(screen.getByTestId('exercise-detail-list')).toBeInTheDocument();
    });
    expect(screen.getByTestId('edit-set-set-1')).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// SetEditModal tests
// ---------------------------------------------------------------------------
describe('SessionSummaryPage - set edit modal', () => {
  it('opens set edit modal when edit button is clicked', async () => {
    const user = userEvent.setup();
    renderSession();
    await waitFor(() => {
      expect(screen.getByTestId('edit-set-set-1')).toBeInTheDocument();
    });
    await user.click(screen.getByTestId('edit-set-set-1'));
    expect(screen.getByTestId('set-edit-modal')).toBeInTheDocument();
  });

  it('shows current reps and weight in edit modal', async () => {
    const user = userEvent.setup();
    renderSession();
    await waitFor(() => {
      expect(screen.getByTestId('edit-set-set-1')).toBeInTheDocument();
    });
    await user.click(screen.getByTestId('edit-set-set-1'));
    const modal = screen.getByTestId('set-edit-modal');
    expect(within(modal).getByTestId('edit-reps-input')).toHaveValue(5);
    expect(within(modal).getByTestId('edit-weight-input')).toHaveValue(100);
  });

  it('closes modal when cancel is clicked', async () => {
    const user = userEvent.setup();
    renderSession();
    await waitFor(() => {
      expect(screen.getByTestId('edit-set-set-1')).toBeInTheDocument();
    });
    await user.click(screen.getByTestId('edit-set-set-1'));
    expect(screen.getByTestId('set-edit-modal')).toBeInTheDocument();
    await user.click(screen.getByTestId('modal-cancel-button'));
    expect(screen.queryByTestId('set-edit-modal')).not.toBeInTheDocument();
  });

  it('calls update_set invoke when save is clicked', async () => {
    const user = userEvent.setup();
    mockInvoke.mockImplementation((cmd, _args) => {
      if (cmd === 'get_session_by_id') return Promise.resolve(mockSession);
      if (cmd === 'get_sets_by_session') return Promise.resolve(mockSets);
      if (cmd === 'get_exercises') return Promise.resolve(mockExercises);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      if (cmd === 'update_set') return Promise.resolve({ ...mockSets[0], reps: 6, weight_kg: 100, volume_kg: 600 });
      return Promise.resolve(null);
    });
    renderSession();
    await waitFor(() => {
      expect(screen.getByTestId('edit-set-set-1')).toBeInTheDocument();
    });
    await user.click(screen.getByTestId('edit-set-set-1'));
    const repsInput = screen.getByTestId('edit-reps-input');
    await user.clear(repsInput);
    await user.type(repsInput, '6');
    await user.click(screen.getByTestId('modal-save-button'));
    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith('update_set', expect.objectContaining({
        id: 'set-1',
        payload: expect.objectContaining({ reps: 6 }),
      }));
    });
  });

  it('calls delete_set invoke when delete is clicked in edit modal', async () => {
    const user = userEvent.setup();
    mockInvoke.mockImplementation((cmd, _args) => {
      if (cmd === 'get_session_by_id') return Promise.resolve(mockSession);
      if (cmd === 'get_sets_by_session') return Promise.resolve(mockSets);
      if (cmd === 'get_exercises') return Promise.resolve(mockExercises);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      if (cmd === 'delete_set') return Promise.resolve(undefined);
      return Promise.resolve(null);
    });
    renderSession();
    await waitFor(() => {
      expect(screen.getByTestId('edit-set-set-1')).toBeInTheDocument();
    });
    await user.click(screen.getByTestId('edit-set-set-1'));
    await user.click(screen.getByTestId('modal-delete-button'));
    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith('delete_set', { id: 'set-1' });
    });
  });
});

// ---------------------------------------------------------------------------
// MemoInput tests
// ---------------------------------------------------------------------------
describe('SessionSummaryPage - memo input', () => {
  it('renders memo input with existing memo value', async () => {
    renderSession();
    await waitFor(() => {
      expect(screen.getByTestId('memo-input')).toBeInTheDocument();
    });
    expect(screen.getByTestId('memo-input')).toHaveValue('Great workout!');
  });

  it('auto-saves memo after typing (debounced)', async () => {
    const user = userEvent.setup({ delay: null });
    mockInvoke.mockImplementation((cmd, _args) => {
      if (cmd === 'get_session_by_id') return Promise.resolve(mockSession);
      if (cmd === 'get_sets_by_session') return Promise.resolve(mockSets);
      if (cmd === 'get_exercises') return Promise.resolve(mockExercises);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      if (cmd === 'update_session') return Promise.resolve({ ...mockSession, memo: 'Great workout! More notes' });
      return Promise.resolve(null);
    });
    renderSession();
    await waitFor(() => {
      expect(screen.getByTestId('memo-input')).toBeInTheDocument();
    });
    const memoInput = screen.getByTestId('memo-input');
    await user.clear(memoInput);
    await user.type(memoInput, 'New memo text');
    // Auto-save triggers after blur or debounce
    await user.tab(); // trigger blur to force save
    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith('update_session', expect.objectContaining({
        id: 'session-1',
        payload: expect.objectContaining({ memo: 'New memo text' }),
      }));
    });
  });
});

// ---------------------------------------------------------------------------
// PR card tests
// ---------------------------------------------------------------------------
describe('SessionSummaryPage - PR card', () => {
  it('renders PR card section', async () => {
    renderSession();
    await waitFor(() => {
      expect(screen.getByTestId('pr-card')).toBeInTheDocument();
    });
  });

  it('shows PR badges for exercises with personal records', async () => {
    renderSession();
    await waitFor(() => {
      expect(screen.getByTestId('pr-card')).toBeInTheDocument();
    });
    // PRs should be visible
    expect(screen.getByTestId('pr-card').textContent).toMatch(/PR|Personal Record/i);
  });
});

// ---------------------------------------------------------------------------
// Action buttons tests
// ---------------------------------------------------------------------------
describe('SessionSummaryPage - action buttons', () => {
  it('renders Save and Delete action buttons', async () => {
    renderSession();
    await waitFor(() => {
      expect(screen.getByTestId('action-save-button')).toBeInTheDocument();
    });
    expect(screen.getByTestId('action-delete-button')).toBeInTheDocument();
  });

  it('navigates to / when Save button is clicked', async () => {
    const user = userEvent.setup();
    renderSession();
    await waitFor(() => {
      expect(screen.getByTestId('action-save-button')).toBeInTheDocument();
    });
    await user.click(screen.getByTestId('action-save-button'));
    await waitFor(() => {
      expect(screen.getByTestId('dashboard-page')).toBeInTheDocument();
    });
  });

  it('shows delete confirm dialog when Delete button is clicked', async () => {
    const user = userEvent.setup();
    renderSession();
    await waitFor(() => {
      expect(screen.getByTestId('action-delete-button')).toBeInTheDocument();
    });
    await user.click(screen.getByTestId('action-delete-button'));
    expect(screen.getByTestId('delete-confirm-dialog')).toBeInTheDocument();
  });

  it('calls delete_session and navigates to / when delete is confirmed', async () => {
    const user = userEvent.setup();
    mockInvoke.mockImplementation((cmd, _args) => {
      if (cmd === 'get_session_by_id') return Promise.resolve(mockSession);
      if (cmd === 'get_sets_by_session') return Promise.resolve(mockSets);
      if (cmd === 'get_exercises') return Promise.resolve(mockExercises);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      if (cmd === 'delete_session') return Promise.resolve(undefined);
      return Promise.resolve(null);
    });
    renderSession();
    await waitFor(() => {
      expect(screen.getByTestId('action-delete-button')).toBeInTheDocument();
    });
    await user.click(screen.getByTestId('action-delete-button'));
    expect(screen.getByTestId('delete-confirm-dialog')).toBeInTheDocument();
    await user.click(screen.getByTestId('confirm-delete-button'));
    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith('delete_session', { id: 'session-1' });
    });
    await waitFor(() => {
      expect(screen.getByTestId('dashboard-page')).toBeInTheDocument();
    });
  });

  it('closes confirm dialog without deleting when cancel is clicked', async () => {
    const user = userEvent.setup();
    renderSession();
    await waitFor(() => {
      expect(screen.getByTestId('action-delete-button')).toBeInTheDocument();
    });
    await user.click(screen.getByTestId('action-delete-button'));
    expect(screen.getByTestId('delete-confirm-dialog')).toBeInTheDocument();
    await user.click(screen.getByTestId('cancel-delete-button'));
    expect(screen.queryByTestId('delete-confirm-dialog')).not.toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Loading state
// ---------------------------------------------------------------------------
describe('SessionSummaryPage - loading state', () => {
  it('shows loading skeleton while data is being fetched', () => {
    mockInvoke.mockImplementation(() => new Promise(() => {}));
    renderSession();
    expect(screen.getByTestId('session-summary-loading')).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Error state
// ---------------------------------------------------------------------------
describe('SessionSummaryPage - error state', () => {
  it('shows error state with retry button when query fails', async () => {
    mockInvoke.mockImplementation(() => Promise.reject(new Error('Network error')));
    renderSession();
    await waitFor(() => {
      expect(screen.getByTestId('session-summary-error')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Comparison card tests
// ---------------------------------------------------------------------------
describe('SessionSummaryPage - comparison card', () => {
  it('renders comparison card section', async () => {
    renderSession();
    await waitFor(() => {
      expect(screen.getByTestId('comparison-card')).toBeInTheDocument();
    });
  });
});
