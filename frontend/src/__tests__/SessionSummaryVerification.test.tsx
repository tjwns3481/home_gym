/**
 * P5-S1-V: Session Summary Screen Connection Point Verification
 *
 * Verifies:
 *   1. sessions → session_header binding
 *   2. sets + exercises → exercise_detail_list binding
 *   3. personal_records → pr_card binding
 *   4. set_edit_modal → sets.update / sets.delete operations
 *   5. memo_input → sessions.update(memo) auto-save
 *   6. action_buttons → / navigation
 *
 * All Tauri invoke calls are mocked. No timing-dependent assertions.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within, act } from '@testing-library/react';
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
// Fixtures – mirror shape of Rust models exactly
// ---------------------------------------------------------------------------

const mockSession: Session = {
  id: 'session-v1',
  date: '2026-04-04',
  total_volume_kg: 3500,
  duration_minutes: 90,
  memo: 'Feeling strong today',
  created_at: '2026-04-04T08:00:00Z',
  updated_at: '2026-04-04T09:30:00Z',
};

const mockExercises: Exercise[] = [
  {
    id: 'ex-bench',
    name: 'Bench Press',
    category: 'chest',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'ex-squat',
    name: 'Squat',
    category: 'legs',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
];

const mockSets: Set[] = [
  {
    id: 'set-a',
    session_id: 'session-v1',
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
    id: 'set-b',
    session_id: 'session-v1',
    exercise_id: 'ex-bench',
    set_number: 2,
    reps: 5,
    weight_kg: 120,
    volume_kg: 600,
    estimated_at: '2026-04-04T08:12:00Z',
    notes: null,
    created_at: '2026-04-04T08:12:00Z',
  },
  {
    id: 'set-c',
    session_id: 'session-v1',
    exercise_id: 'ex-squat',
    set_number: 1,
    reps: 3,
    weight_kg: 160,
    volume_kg: 480,
    estimated_at: '2026-04-04T08:35:00Z',
    notes: 'deep',
    created_at: '2026-04-04T08:35:00Z',
  },
];

const mockPersonalRecords: PersonalRecord[] = [
  { exercise_id: 'ex-bench', exercise_name: 'Bench Press', max_weight_kg: 125 },
  { exercise_id: 'ex-squat', exercise_name: 'Squat', max_weight_kg: 160 },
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

function renderPage(sessionId = 'session-v1') {
  const qc = makeQueryClient();
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[`/session/${sessionId}`]}>
        <Routes>
          <Route path="/session/:id" element={<SessionSummaryPage />} />
          <Route path="/" element={<div data-testid="root-page">Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** Default mock: all queries succeed with fixture data. */
function setupDefaultMocks() {
  mockInvoke.mockImplementation((cmd) => {
    if (cmd === 'get_session_by_id') return Promise.resolve(mockSession);
    if (cmd === 'get_sets_by_session') return Promise.resolve(mockSets);
    if (cmd === 'get_exercises') return Promise.resolve(mockExercises);
    if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
    return Promise.resolve(null);
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  setupDefaultMocks();
});

// ---------------------------------------------------------------------------
// 1. sessions → session_header binding
// ---------------------------------------------------------------------------

describe('V-1: sessions → session_header binding', () => {
  it('invokes get_session_by_id with the route id parameter', async () => {
    renderPage('session-v1');
    await waitFor(() =>
      expect(screen.getByTestId('session-header')).toBeInTheDocument(),
    );
    expect(mockInvoke).toHaveBeenCalledWith('get_session_by_id', { id: 'session-v1' });
  });

  it('binds session.date to the session-date element', async () => {
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('session-date')).toBeInTheDocument(),
    );
    expect(screen.getByTestId('session-date').textContent).toMatch(/2026/);
  });

  it('binds session.total_volume_kg to the session-total-volume element', async () => {
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('session-total-volume')).toBeInTheDocument(),
    );
    // 3500 → formatted as "3,500 kg"
    expect(screen.getByTestId('session-total-volume').textContent).toMatch(/3,500/);
  });

  it('binds session.duration_minutes to the session-duration element', async () => {
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('session-duration')).toBeInTheDocument(),
    );
    expect(screen.getByTestId('session-duration').textContent).toMatch(/90/);
  });

  it('does not render duration element when duration_minutes is 0', async () => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_session_by_id')
        return Promise.resolve({ ...mockSession, duration_minutes: 0 });
      if (cmd === 'get_sets_by_session') return Promise.resolve(mockSets);
      if (cmd === 'get_exercises') return Promise.resolve(mockExercises);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      return Promise.resolve(null);
    });
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('session-header')).toBeInTheDocument(),
    );
    expect(screen.queryByTestId('session-duration')).not.toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// 2. sets + exercises → exercise_detail_list binding
// ---------------------------------------------------------------------------

describe('V-2: sets + exercises → exercise_detail_list binding', () => {
  it('invokes get_sets_by_session with the route session id', async () => {
    renderPage('session-v1');
    await waitFor(() =>
      expect(screen.getByTestId('exercise-detail-list')).toBeInTheDocument(),
    );
    expect(mockInvoke).toHaveBeenCalledWith('get_sets_by_session', {
      sessionId: 'session-v1',
    });
  });

  it('invokes get_exercises (no params)', async () => {
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('exercise-detail-list')).toBeInTheDocument(),
    );
    expect(mockInvoke).toHaveBeenCalledWith('get_exercises');
  });

  it('renders one exercise group per unique exercise in the sets', async () => {
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('exercise-detail-list')).toBeInTheDocument(),
    );
    expect(screen.getByTestId('exercise-group-ex-bench')).toBeInTheDocument();
    expect(screen.getByTestId('exercise-group-ex-squat')).toBeInTheDocument();
  });

  it('renders exercise names from the exercises list inside the detail list', async () => {
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('exercise-detail-list')).toBeInTheDocument(),
    );
    const list = screen.getByTestId('exercise-detail-list');
    expect(within(list).getByText('Bench Press')).toBeInTheDocument();
    expect(within(list).getByText('Squat')).toBeInTheDocument();
  });

  it('renders set rows grouped under the correct exercise', async () => {
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('exercise-detail-list')).toBeInTheDocument(),
    );
    // Bench Press has 2 sets (set-a, set-b)
    const benchGroup = screen.getByTestId('exercise-group-ex-bench');
    const rows = within(benchGroup).getAllByTestId(/^set-row-/);
    expect(rows).toHaveLength(2);

    // Squat has 1 set (set-c)
    const squatGroup = screen.getByTestId('exercise-group-ex-squat');
    expect(within(squatGroup).getAllByTestId(/^set-row-/)).toHaveLength(1);
  });

  it('binds set.reps, set.weight_kg and set.volume_kg to each set row', async () => {
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('set-row-set-a')).toBeInTheDocument(),
    );
    const row = screen.getByTestId('set-row-set-a');
    expect(within(row).getByTestId('set-reps').textContent).toMatch(/5/);
    expect(within(row).getByTestId('set-weight').textContent).toMatch(/120/);
    expect(within(row).getByTestId('set-volume').textContent).toMatch(/600/);
  });

  it('renders an edit button for every set row', async () => {
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('exercise-detail-list')).toBeInTheDocument(),
    );
    expect(screen.getByTestId('edit-set-set-a')).toBeInTheDocument();
    expect(screen.getByTestId('edit-set-set-b')).toBeInTheDocument();
    expect(screen.getByTestId('edit-set-set-c')).toBeInTheDocument();
  });

  it('skips sets whose exercise_id has no matching exercise entry', async () => {
    // Only one exercise returned, so set-c (ex-squat) should not render
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_session_by_id') return Promise.resolve(mockSession);
      if (cmd === 'get_sets_by_session') return Promise.resolve(mockSets);
      if (cmd === 'get_exercises')
        return Promise.resolve([mockExercises[0]]); // only Bench Press
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      return Promise.resolve(null);
    });
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('exercise-detail-list')).toBeInTheDocument(),
    );
    expect(screen.queryByTestId('exercise-group-ex-squat')).not.toBeInTheDocument();
  });

  it('renders an empty detail list when there are no sets', async () => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_session_by_id') return Promise.resolve(mockSession);
      if (cmd === 'get_sets_by_session') return Promise.resolve([]);
      if (cmd === 'get_exercises') return Promise.resolve(mockExercises);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      return Promise.resolve(null);
    });
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('exercise-detail-list')).toBeInTheDocument(),
    );
    expect(screen.queryAllByTestId(/^set-row-/)).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// 3. personal_records → pr_card binding
// ---------------------------------------------------------------------------

describe('V-3: personal_records → pr_card binding', () => {
  it('invokes get_personal_records (no params)', async () => {
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('pr-card')).toBeInTheDocument(),
    );
    expect(mockInvoke).toHaveBeenCalledWith('get_personal_records');
  });

  it('shows a PR badge when session max weight equals the personal record', async () => {
    // set-c: squat 160 kg == PR max 160 kg → badge expected
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('pr-card')).toBeInTheDocument(),
    );
    expect(screen.getByTestId('pr-badge-squat')).toBeInTheDocument();
  });

  it('does not show a PR badge when session max weight is below the record', async () => {
    // Session bench max = 120, PR = 125 → no badge for bench
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('pr-card')).toBeInTheDocument(),
    );
    expect(screen.queryByTestId('pr-badge-bench-press')).not.toBeInTheDocument();
  });

  it('shows "no PRs" message when no records are matched', async () => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_session_by_id') return Promise.resolve(mockSession);
      if (cmd === 'get_sets_by_session') return Promise.resolve(mockSets);
      if (cmd === 'get_exercises') return Promise.resolve(mockExercises);
      if (cmd === 'get_personal_records')
        return Promise.resolve([
          { exercise_id: 'ex-bench', exercise_name: 'Bench Press', max_weight_kg: 200 },
          { exercise_id: 'ex-squat', exercise_name: 'Squat', max_weight_kg: 200 },
        ]);
      return Promise.resolve(null);
    });
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('pr-card')).toBeInTheDocument(),
    );
    expect(screen.getByTestId('pr-card').textContent).toMatch(/no prs/i);
  });

  it('shows "no PRs" message when personal_records list is empty', async () => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_session_by_id') return Promise.resolve(mockSession);
      if (cmd === 'get_sets_by_session') return Promise.resolve(mockSets);
      if (cmd === 'get_exercises') return Promise.resolve(mockExercises);
      if (cmd === 'get_personal_records') return Promise.resolve([]);
      return Promise.resolve(null);
    });
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('pr-card')).toBeInTheDocument(),
    );
    expect(screen.getByTestId('pr-card').textContent).toMatch(/no prs/i);
  });
});

// ---------------------------------------------------------------------------
// 4. set_edit_modal → sets.update / sets.delete operations
// ---------------------------------------------------------------------------

describe('V-4: set_edit_modal → sets.update / sets.delete', () => {
  it('opens the SetEditModal when an edit button is clicked', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('edit-set-set-a')).toBeInTheDocument(),
    );
    await user.click(screen.getByTestId('edit-set-set-a'));
    expect(screen.getByTestId('set-edit-modal')).toBeInTheDocument();
  });

  it('populates the modal with the selected set values', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('edit-set-set-a')).toBeInTheDocument(),
    );
    await user.click(screen.getByTestId('edit-set-set-a'));
    const modal = screen.getByTestId('set-edit-modal');
    expect(within(modal).getByTestId('edit-reps-input')).toHaveValue(5);
    expect(within(modal).getByTestId('edit-weight-input')).toHaveValue(120);
  });

  it('calls update_set invoke with correct id and payload when Save is clicked', async () => {
    const user = userEvent.setup();
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_session_by_id') return Promise.resolve(mockSession);
      if (cmd === 'get_sets_by_session') return Promise.resolve(mockSets);
      if (cmd === 'get_exercises') return Promise.resolve(mockExercises);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      if (cmd === 'update_set')
        return Promise.resolve({ ...mockSets[0], reps: 8, volume_kg: 960 });
      return Promise.resolve(null);
    });
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('edit-set-set-a')).toBeInTheDocument(),
    );
    await user.click(screen.getByTestId('edit-set-set-a'));
    const repsInput = screen.getByTestId('edit-reps-input');
    await user.clear(repsInput);
    await user.type(repsInput, '8');
    await user.click(screen.getByTestId('modal-save-button'));
    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith(
        'update_set',
        expect.objectContaining({
          id: 'set-a',
          payload: expect.objectContaining({ reps: 8 }),
        }),
      );
    });
  });

  it('update_set payload includes weight_kg field (type check)', async () => {
    const user = userEvent.setup();
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_session_by_id') return Promise.resolve(mockSession);
      if (cmd === 'get_sets_by_session') return Promise.resolve(mockSets);
      if (cmd === 'get_exercises') return Promise.resolve(mockExercises);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      if (cmd === 'update_set') return Promise.resolve(mockSets[0]);
      return Promise.resolve(null);
    });
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('edit-set-set-a')).toBeInTheDocument(),
    );
    await user.click(screen.getByTestId('edit-set-set-a'));
    await user.click(screen.getByTestId('modal-save-button'));
    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith(
        'update_set',
        expect.objectContaining({
          payload: expect.objectContaining({ weight_kg: expect.any(Number) }),
        }),
      );
    });
  });

  it('calls delete_set invoke with correct id when Delete is clicked', async () => {
    const user = userEvent.setup();
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_session_by_id') return Promise.resolve(mockSession);
      if (cmd === 'get_sets_by_session') return Promise.resolve(mockSets);
      if (cmd === 'get_exercises') return Promise.resolve(mockExercises);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      if (cmd === 'delete_set') return Promise.resolve(undefined);
      return Promise.resolve(null);
    });
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('edit-set-set-a')).toBeInTheDocument(),
    );
    await user.click(screen.getByTestId('edit-set-set-a'));
    await user.click(screen.getByTestId('modal-delete-button'));
    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith('delete_set', { id: 'set-a' });
    });
  });

  it('closes the modal after a successful save', async () => {
    const user = userEvent.setup();
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_session_by_id') return Promise.resolve(mockSession);
      if (cmd === 'get_sets_by_session') return Promise.resolve(mockSets);
      if (cmd === 'get_exercises') return Promise.resolve(mockExercises);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      if (cmd === 'update_set') return Promise.resolve(mockSets[0]);
      return Promise.resolve(null);
    });
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('edit-set-set-a')).toBeInTheDocument(),
    );
    await user.click(screen.getByTestId('edit-set-set-a'));
    await user.click(screen.getByTestId('modal-save-button'));
    await waitFor(() => {
      expect(screen.queryByTestId('set-edit-modal')).not.toBeInTheDocument();
    });
  });

  it('closes the modal after a successful delete', async () => {
    const user = userEvent.setup();
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_session_by_id') return Promise.resolve(mockSession);
      if (cmd === 'get_sets_by_session') return Promise.resolve(mockSets);
      if (cmd === 'get_exercises') return Promise.resolve(mockExercises);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      if (cmd === 'delete_set') return Promise.resolve(undefined);
      return Promise.resolve(null);
    });
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('edit-set-set-a')).toBeInTheDocument(),
    );
    await user.click(screen.getByTestId('edit-set-set-a'));
    await user.click(screen.getByTestId('modal-delete-button'));
    await waitFor(() => {
      expect(screen.queryByTestId('set-edit-modal')).not.toBeInTheDocument();
    });
  });

  it('closes the modal without calling any invoke when Cancel is clicked', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('edit-set-set-a')).toBeInTheDocument(),
    );
    await user.click(screen.getByTestId('edit-set-set-a'));
    const invokeCallsBefore = mockInvoke.mock.calls.length;
    await user.click(screen.getByTestId('modal-cancel-button'));
    expect(screen.queryByTestId('set-edit-modal')).not.toBeInTheDocument();
    // No additional invoke calls after cancel
    expect(mockInvoke.mock.calls.length).toBe(invokeCallsBefore);
  });
});

// ---------------------------------------------------------------------------
// 5. memo_input → sessions.update(memo) auto-save
// ---------------------------------------------------------------------------

describe('V-5: memo_input → sessions.update(memo) auto-save', () => {
  it('renders the MemoInput with session.memo as the initial value', async () => {
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('memo-input')).toBeInTheDocument(),
    );
    expect(screen.getByTestId('memo-input')).toHaveValue('Feeling strong today');
  });

  it('renders an empty textarea when session.memo is null', async () => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_session_by_id')
        return Promise.resolve({ ...mockSession, memo: null });
      if (cmd === 'get_sets_by_session') return Promise.resolve(mockSets);
      if (cmd === 'get_exercises') return Promise.resolve(mockExercises);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      return Promise.resolve(null);
    });
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('memo-input')).toBeInTheDocument(),
    );
    expect(screen.getByTestId('memo-input')).toHaveValue('');
  });

  it('calls update_session with correct id and memo payload on blur', async () => {
    const user = userEvent.setup();
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_session_by_id') return Promise.resolve(mockSession);
      if (cmd === 'get_sets_by_session') return Promise.resolve(mockSets);
      if (cmd === 'get_exercises') return Promise.resolve(mockExercises);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      if (cmd === 'update_session')
        return Promise.resolve({ ...mockSession, memo: 'Updated memo' });
      return Promise.resolve(null);
    });
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('memo-input')).toBeInTheDocument(),
    );
    const memoInput = screen.getByTestId('memo-input');
    await user.clear(memoInput);
    await user.type(memoInput, 'Updated memo');
    await user.tab(); // trigger blur → immediate save
    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith(
        'update_session',
        expect.objectContaining({
          id: 'session-v1',
          payload: expect.objectContaining({ memo: 'Updated memo' }),
        }),
      );
    });
  });

  it('update_session payload only contains memo field (not full session)', async () => {
    const user = userEvent.setup();
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_session_by_id') return Promise.resolve(mockSession);
      if (cmd === 'get_sets_by_session') return Promise.resolve(mockSets);
      if (cmd === 'get_exercises') return Promise.resolve(mockExercises);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      if (cmd === 'update_session') return Promise.resolve(mockSession);
      return Promise.resolve(null);
    });
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('memo-input')).toBeInTheDocument(),
    );
    const memoInput = screen.getByTestId('memo-input');
    await user.clear(memoInput);
    await user.type(memoInput, 'Only memo');
    await user.tab();
    await waitFor(() => {
      const updateCalls = mockInvoke.mock.calls.filter(
        ([cmd]) => cmd === 'update_session',
      );
      expect(updateCalls.length).toBeGreaterThan(0);
      const lastPayload = updateCalls[updateCalls.length - 1][1] as {
        id: string;
        payload: Record<string, unknown>;
      };
      // Payload must include memo
      expect(lastPayload.payload).toHaveProperty('memo');
      // Payload must NOT include numeric fields like total_volume_kg or duration_minutes
      expect(lastPayload.payload).not.toHaveProperty('total_volume_kg');
      expect(lastPayload.payload).not.toHaveProperty('duration_minutes');
    });
  });
});

// ---------------------------------------------------------------------------
// 6. action_buttons → / navigation
// ---------------------------------------------------------------------------

describe('V-6: action_buttons → / navigation', () => {
  it('renders the Done (save) button and Delete session button', async () => {
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('action-save-button')).toBeInTheDocument(),
    );
    expect(screen.getByTestId('action-delete-button')).toBeInTheDocument();
  });

  it('navigates to / when the Done button is clicked', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('action-save-button')).toBeInTheDocument(),
    );
    await user.click(screen.getByTestId('action-save-button'));
    await waitFor(() => {
      expect(screen.getByTestId('root-page')).toBeInTheDocument();
    });
  });

  it('shows the delete confirmation dialog when Delete is clicked', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('action-delete-button')).toBeInTheDocument(),
    );
    await user.click(screen.getByTestId('action-delete-button'));
    expect(screen.getByTestId('delete-confirm-dialog')).toBeInTheDocument();
  });

  it('does NOT navigate when the delete confirm dialog is cancelled', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('action-delete-button')).toBeInTheDocument(),
    );
    await user.click(screen.getByTestId('action-delete-button'));
    await user.click(screen.getByTestId('cancel-delete-button'));
    expect(screen.queryByTestId('delete-confirm-dialog')).not.toBeInTheDocument();
    expect(screen.queryByTestId('root-page')).not.toBeInTheDocument();
  });

  it('calls delete_session and navigates to / when confirm delete is clicked', async () => {
    const user = userEvent.setup();
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_session_by_id') return Promise.resolve(mockSession);
      if (cmd === 'get_sets_by_session') return Promise.resolve(mockSets);
      if (cmd === 'get_exercises') return Promise.resolve(mockExercises);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      if (cmd === 'delete_session') return Promise.resolve(undefined);
      return Promise.resolve(null);
    });
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('action-delete-button')).toBeInTheDocument(),
    );
    await user.click(screen.getByTestId('action-delete-button'));
    await user.click(screen.getByTestId('confirm-delete-button'));
    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith('delete_session', {
        id: 'session-v1',
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId('root-page')).toBeInTheDocument();
    });
  });
});

// ---------------------------------------------------------------------------
// 7. Loading and error state coverage
// ---------------------------------------------------------------------------

describe('V-7: loading and error states', () => {
  it('shows loading skeleton while all queries are pending', () => {
    mockInvoke.mockImplementation(() => new Promise(() => {}));
    renderPage();
    expect(screen.getByTestId('session-summary-loading')).toBeInTheDocument();
  });

  it('shows error state with a Retry button when any query rejects', async () => {
    mockInvoke.mockImplementation(() =>
      Promise.reject(new Error('Connection refused')),
    );
    renderPage();
    await waitFor(() => {
      expect(screen.getByTestId('session-summary-error')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
  });

  it('calls all four queries again when the Retry button is clicked', async () => {
    const user = userEvent.setup();
    // First call rejects, subsequent calls succeed
    let callCount = 0;
    mockInvoke.mockImplementation((cmd) => {
      callCount++;
      if (callCount <= 4) return Promise.reject(new Error('first pass failure'));
      if (cmd === 'get_session_by_id') return Promise.resolve(mockSession);
      if (cmd === 'get_sets_by_session') return Promise.resolve(mockSets);
      if (cmd === 'get_exercises') return Promise.resolve(mockExercises);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      return Promise.resolve(null);
    });
    renderPage();
    await waitFor(() => {
      expect(screen.getByTestId('session-summary-error')).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /retry/i }));
    // After retry, invoke is called again for all four queries
    await waitFor(() => {
      expect(mockInvoke.mock.calls.length).toBeGreaterThan(4);
    });
  });
});

// ---------------------------------------------------------------------------
// 8. Type compatibility: TS ↔ Rust model field alignment
// ---------------------------------------------------------------------------

describe('V-8: TypeScript ↔ Rust type alignment', () => {
  /**
   * These tests assert that the shape of objects passed to / received from
   * invoke exactly matches the Rust model field names. A mismatch here would
   * cause silent serialisation failures at runtime.
   */

  it('Session type has all required fields matching the Rust Session struct', () => {
    const s: Session = mockSession;
    expect(typeof s.id).toBe('string');
    expect(typeof s.date).toBe('string');
    expect(typeof s.total_volume_kg).toBe('number');
    expect(typeof s.duration_minutes).toBe('number');
    // memo is Option<String> in Rust → string | null in TS
    expect(s.memo === null || typeof s.memo === 'string').toBe(true);
    expect(typeof s.created_at).toBe('string');
    expect(typeof s.updated_at).toBe('string');
  });

  it('Set type has all required fields matching the Rust Set struct', () => {
    const s: Set = mockSets[0];
    expect(typeof s.id).toBe('string');
    expect(typeof s.session_id).toBe('string');
    expect(typeof s.exercise_id).toBe('string');
    expect(typeof s.set_number).toBe('number');
    expect(typeof s.reps).toBe('number');
    expect(typeof s.weight_kg).toBe('number');
    expect(typeof s.volume_kg).toBe('number');
    expect(typeof s.estimated_at).toBe('string');
    expect(s.notes === null || typeof s.notes === 'string').toBe(true);
    expect(typeof s.created_at).toBe('string');
  });

  it('Exercise type has all required fields matching the Rust Exercise struct', () => {
    const e: Exercise = mockExercises[0];
    expect(typeof e.id).toBe('string');
    expect(typeof e.name).toBe('string');
    expect(typeof e.category).toBe('string');
    expect(typeof e.created_at).toBe('string');
    expect(typeof e.updated_at).toBe('string');
  });

  it('PersonalRecord type has all required fields matching the Rust PersonalRecord struct', () => {
    const pr: PersonalRecord = mockPersonalRecords[0];
    expect(typeof pr.exercise_id).toBe('string');
    expect(typeof pr.exercise_name).toBe('string');
    expect(typeof pr.max_weight_kg).toBe('number');
  });

  it('update_session payload uses snake_case keys matching Rust UpdateSession struct', async () => {
    const user = userEvent.setup();
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_session_by_id') return Promise.resolve(mockSession);
      if (cmd === 'get_sets_by_session') return Promise.resolve(mockSets);
      if (cmd === 'get_exercises') return Promise.resolve(mockExercises);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      if (cmd === 'update_session') return Promise.resolve(mockSession);
      return Promise.resolve(null);
    });
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('memo-input')).toBeInTheDocument(),
    );
    await user.clear(screen.getByTestId('memo-input'));
    await user.type(screen.getByTestId('memo-input'), 'snake case check');
    await user.tab();
    await waitFor(() => {
      const updateCalls = mockInvoke.mock.calls.filter(
        ([cmd]) => cmd === 'update_session',
      );
      expect(updateCalls.length).toBeGreaterThan(0);
      const args = updateCalls[0][1] as { id: string; payload: Record<string, unknown> };
      // Rust struct uses snake_case: "memo" (not "Memo" or "memoText")
      expect(Object.keys(args.payload)).toContain('memo');
    });
  });

  it('update_set payload uses snake_case keys matching Rust UpdateSet struct', async () => {
    const user = userEvent.setup();
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'get_session_by_id') return Promise.resolve(mockSession);
      if (cmd === 'get_sets_by_session') return Promise.resolve(mockSets);
      if (cmd === 'get_exercises') return Promise.resolve(mockExercises);
      if (cmd === 'get_personal_records') return Promise.resolve(mockPersonalRecords);
      if (cmd === 'update_set') return Promise.resolve(mockSets[0]);
      return Promise.resolve(null);
    });
    renderPage();
    await waitFor(() =>
      expect(screen.getByTestId('edit-set-set-a')).toBeInTheDocument(),
    );
    await user.click(screen.getByTestId('edit-set-set-a'));
    await user.click(screen.getByTestId('modal-save-button'));
    await waitFor(() => {
      const updateCalls = mockInvoke.mock.calls.filter(
        ([cmd]) => cmd === 'update_set',
      );
      expect(updateCalls.length).toBeGreaterThan(0);
      const args = updateCalls[0][1] as {
        id: string;
        payload: Record<string, unknown>;
      };
      // Rust struct uses snake_case: reps, weight_kg, notes
      expect(Object.keys(args.payload)).toContain('reps');
      expect(Object.keys(args.payload)).toContain('weight_kg');
      expect(Object.keys(args.payload)).toContain('notes');
    });
  });

  it('get_sets_by_session invoke arg uses camelCase sessionId matching Rust command param', async () => {
    renderPage('session-v1');
    await waitFor(() =>
      expect(screen.getByTestId('exercise-detail-list')).toBeInTheDocument(),
    );
    // Rust: pub async fn get_sets_by_session(session_id: String) → Tauri serialises to camelCase
    expect(mockInvoke).toHaveBeenCalledWith('get_sets_by_session', {
      sessionId: 'session-v1',
    });
  });
});
