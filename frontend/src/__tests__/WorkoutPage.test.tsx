/**
 * WorkoutPage Tests - TDD RED phase
 *
 * Tests for:
 * - CameraFeed (canvas rendering, status display)
 * - ExerciseInfo (exercise name, set/rep/weight display)
 * - RepAdjuster (+/- buttons)
 * - WeightEditor (modal for manual weight input)
 * - RestTimer (countdown, start/stop, +-10s)
 * - SessionLog (completed sets list)
 * - WorkoutPage integration (camera init/close, end workout)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// ---------------------------------------------------------------------------
// Mock @tauri-apps/api/core
// ---------------------------------------------------------------------------
vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}));

import { invoke } from '@tauri-apps/api/core';
const mockInvoke = vi.mocked(invoke);

// ---------------------------------------------------------------------------
// Mock requestAnimationFrame
// ---------------------------------------------------------------------------
let rafCallbacks: FrameRequestCallback[] = [];
vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
  rafCallbacks.push(cb);
  return rafCallbacks.length;
});
vi.stubGlobal('cancelAnimationFrame', (_id: number) => {
  rafCallbacks = [];
});

// ---------------------------------------------------------------------------
// Import components after mocks
// ---------------------------------------------------------------------------
import WorkoutPage from '../pages/WorkoutPage';
import RepAdjuster from '../components/workout/RepAdjuster';
import WeightEditor from '../components/workout/WeightEditor';
import RestTimer from '../components/workout/RestTimer';
import SessionLog from '../components/workout/SessionLog';
import ExerciseInfo from '../components/workout/ExerciseInfo';

// ---------------------------------------------------------------------------
// Test data
// ---------------------------------------------------------------------------
const mockSession = {
  id: 'session-1',
  date: '2026-04-04',
  total_volume_kg: 0,
  duration_minutes: 0,
  memo: null,
  created_at: '2026-04-04T09:00:00Z',
  updated_at: '2026-04-04T09:00:00Z',
};

const mockExercise = {
  id: 'ex-1',
  name: 'Bench Press',
  category: 'chest',
  created_at: '2026-04-04T00:00:00Z',
  updated_at: '2026-04-04T00:00:00Z',
};

const mockRecognitionResult = {
  exercise: 'Bench Press',
  rep_count: 3,
  weight_kg: 80.0,
  confidence: 0.92,
  landmarks: [],
};

const mockSets = [
  {
    id: 'set-1',
    session_id: 'session-1',
    exercise_id: 'ex-1',
    set_number: 1,
    reps: 5,
    weight_kg: 80,
    volume_kg: 400,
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
    weight_kg: 80,
    volume_kg: 400,
    estimated_at: '2026-04-04T09:10:00Z',
    notes: null,
    created_at: '2026-04-04T09:10:00Z',
  },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function makeQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
}

function renderWorkout() {
  const qc = makeQueryClient();
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/workout']}>
        <Routes>
          <Route path="/workout" element={<WorkoutPage />} />
          <Route
            path="/session/:id"
            element={<div data-testid="session-page">Session Page</div>}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  rafCallbacks = [];
  mockInvoke.mockImplementation((cmd) => {
    if (cmd === 'init_camera') return Promise.resolve();
    if (cmd === 'close_camera') return Promise.resolve();
    if (cmd === 'process_frame') return Promise.resolve(mockRecognitionResult);
    if (cmd === 'get_exercises') return Promise.resolve([mockExercise]);
    if (cmd === 'create_session') return Promise.resolve(mockSession);
    if (cmd === 'create_set') return Promise.resolve(mockSets[0]);
    if (cmd === 'update_session') return Promise.resolve(mockSession);
    return Promise.resolve(null);
  });
});

afterEach(() => {
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------
// ExerciseInfo tests
// ---------------------------------------------------------------------------
describe('ExerciseInfo', () => {
  it('renders exercise name', () => {
    render(
      <ExerciseInfo
        exerciseName="Bench Press"
        setNumber={1}
        repCount={3}
        weightKg={80}
        confidence={0.92}
      />,
    );
    expect(screen.getByTestId('exercise-name')).toHaveTextContent('Bench Press');
  });

  it('renders set number', () => {
    render(
      <ExerciseInfo
        exerciseName="Bench Press"
        setNumber={2}
        repCount={5}
        weightKg={100}
        confidence={0.85}
      />,
    );
    expect(screen.getByTestId('set-number')).toHaveTextContent('2');
  });

  it('renders rep count', () => {
    render(
      <ExerciseInfo
        exerciseName="Squat"
        setNumber={1}
        repCount={8}
        weightKg={120}
        confidence={0.75}
      />,
    );
    expect(screen.getByTestId('rep-count')).toHaveTextContent('8');
  });

  it('renders weight in kg', () => {
    render(
      <ExerciseInfo
        exerciseName="Deadlift"
        setNumber={1}
        repCount={3}
        weightKg={150}
        confidence={0.9}
      />,
    );
    expect(screen.getByTestId('weight-display')).toHaveTextContent('150');
  });

  it('applies high confidence color class for confidence > 0.8', () => {
    render(
      <ExerciseInfo
        exerciseName="Bench Press"
        setNumber={1}
        repCount={3}
        weightKg={80}
        confidence={0.92}
      />,
    );
    expect(screen.getByTestId('confidence-indicator')).toHaveClass('confidence-high');
  });

  it('applies medium confidence color class for confidence 0.6-0.8', () => {
    render(
      <ExerciseInfo
        exerciseName="Bench Press"
        setNumber={1}
        repCount={3}
        weightKg={80}
        confidence={0.7}
      />,
    );
    expect(screen.getByTestId('confidence-indicator')).toHaveClass('confidence-medium');
  });

  it('applies low confidence color class for confidence < 0.6', () => {
    render(
      <ExerciseInfo
        exerciseName="Bench Press"
        setNumber={1}
        repCount={3}
        weightKg={80}
        confidence={0.4}
      />,
    );
    expect(screen.getByTestId('confidence-indicator')).toHaveClass('confidence-low');
  });
});

// ---------------------------------------------------------------------------
// RepAdjuster tests
// ---------------------------------------------------------------------------
describe('RepAdjuster', () => {
  it('renders current rep count', () => {
    render(<RepAdjuster repCount={5} onIncrement={vi.fn()} onDecrement={vi.fn()} />);
    expect(screen.getByTestId('rep-adjuster-count')).toHaveTextContent('5');
  });

  it('calls onIncrement when + button is clicked', async () => {
    const user = userEvent.setup();
    const onIncrement = vi.fn();
    render(<RepAdjuster repCount={5} onIncrement={onIncrement} onDecrement={vi.fn()} />);
    await user.click(screen.getByTestId('rep-increment-btn'));
    expect(onIncrement).toHaveBeenCalledOnce();
  });

  it('calls onDecrement when - button is clicked', async () => {
    const user = userEvent.setup();
    const onDecrement = vi.fn();
    render(<RepAdjuster repCount={5} onIncrement={vi.fn()} onDecrement={onDecrement} />);
    await user.click(screen.getByTestId('rep-decrement-btn'));
    expect(onDecrement).toHaveBeenCalledOnce();
  });

  it('disables decrement button when repCount is 0', () => {
    render(<RepAdjuster repCount={0} onIncrement={vi.fn()} onDecrement={vi.fn()} />);
    expect(screen.getByTestId('rep-decrement-btn')).toBeDisabled();
  });

  it('has minimum touch target size on buttons', () => {
    render(<RepAdjuster repCount={5} onIncrement={vi.fn()} onDecrement={vi.fn()} />);
    const incBtn = screen.getByTestId('rep-increment-btn');
    // Buttons should have min-w-11 (44px) class
    expect(incBtn.className).toMatch(/min-w-11|h-11|w-11/);
  });
});

// ---------------------------------------------------------------------------
// WeightEditor tests
// ---------------------------------------------------------------------------
describe('WeightEditor', () => {
  it('does not render modal when isOpen is false', () => {
    render(
      <WeightEditor
        isOpen={false}
        currentWeight={80}
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.queryByTestId('weight-editor-modal')).not.toBeInTheDocument();
  });

  it('renders modal when isOpen is true', () => {
    render(
      <WeightEditor
        isOpen={true}
        currentWeight={80}
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByTestId('weight-editor-modal')).toBeInTheDocument();
  });

  it('shows current weight in input', () => {
    render(
      <WeightEditor
        isOpen={true}
        currentWeight={100}
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    const input = screen.getByTestId('weight-input') as HTMLInputElement;
    expect(input.value).toBe('100');
  });

  it('calls onConfirm with new weight when saved', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(
      <WeightEditor
        isOpen={true}
        currentWeight={80}
        onConfirm={onConfirm}
        onClose={vi.fn()}
      />,
    );
    const input = screen.getByTestId('weight-input');
    await user.clear(input);
    await user.type(input, '100');
    await user.click(screen.getByTestId('weight-confirm-btn'));
    expect(onConfirm).toHaveBeenCalledWith(100);
  });

  it('calls onClose when cancel is clicked', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <WeightEditor
        isOpen={true}
        currentWeight={80}
        onConfirm={vi.fn()}
        onClose={onClose}
      />,
    );
    await user.click(screen.getByTestId('weight-cancel-btn'));
    expect(onClose).toHaveBeenCalledOnce();
  });
});

// ---------------------------------------------------------------------------
// RestTimer tests
// ---------------------------------------------------------------------------
describe('RestTimer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it('renders timer display', () => {
    render(<RestTimer />);
    expect(screen.getByTestId('rest-timer-display')).toBeInTheDocument();
  });

  it('shows 00:00 as initial state', () => {
    render(<RestTimer />);
    expect(screen.getByTestId('rest-timer-display')).toHaveTextContent('00:00');
  });

  it('renders start button when not running', () => {
    render(<RestTimer />);
    expect(screen.getByTestId('rest-timer-start-btn')).toBeInTheDocument();
  });

  it('starts countdown when start is clicked', () => {
    render(<RestTimer />);
    act(() => {
      fireEvent.click(screen.getByTestId('rest-timer-start-btn'));
    });
    // Timer should start (60 seconds default)
    expect(screen.getByTestId('rest-timer-display')).toHaveTextContent('01:00');
  });

  it('renders stop button when timer is running', () => {
    render(<RestTimer />);
    act(() => {
      fireEvent.click(screen.getByTestId('rest-timer-start-btn'));
    });
    expect(screen.getByTestId('rest-timer-stop-btn')).toBeInTheDocument();
  });

  it('stops timer when stop button is clicked', () => {
    render(<RestTimer />);
    act(() => {
      fireEvent.click(screen.getByTestId('rest-timer-start-btn'));
    });
    act(() => {
      fireEvent.click(screen.getByTestId('rest-timer-stop-btn'));
    });
    expect(screen.getByTestId('rest-timer-start-btn')).toBeInTheDocument();
  });

  it('adds 10 seconds when +10s button is clicked', () => {
    render(<RestTimer />);
    act(() => {
      fireEvent.click(screen.getByTestId('rest-timer-start-btn'));
    });
    act(() => {
      fireEvent.click(screen.getByTestId('rest-timer-add-btn'));
    });
    expect(screen.getByTestId('rest-timer-display')).toHaveTextContent('01:10');
  });

  it('subtracts 10 seconds when -10s button is clicked', () => {
    render(<RestTimer />);
    act(() => {
      fireEvent.click(screen.getByTestId('rest-timer-start-btn'));
    });
    act(() => {
      fireEvent.click(screen.getByTestId('rest-timer-subtract-btn'));
    });
    expect(screen.getByTestId('rest-timer-display')).toHaveTextContent('00:50');
  });

  it('counts down by 1 second every tick', () => {
    render(<RestTimer />);
    act(() => {
      fireEvent.click(screen.getByTestId('rest-timer-start-btn'));
    });
    // Advance 1 second
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByTestId('rest-timer-display')).toHaveTextContent('00:59');
  });
});

// ---------------------------------------------------------------------------
// SessionLog tests
// ---------------------------------------------------------------------------
describe('SessionLog', () => {
  it('renders empty state when no sets', () => {
    render(<SessionLog sets={[]} exerciseName="Bench Press" />);
    expect(screen.getByTestId('session-log-empty')).toBeInTheDocument();
  });

  it('renders completed sets', () => {
    render(<SessionLog sets={mockSets} exerciseName="Bench Press" />);
    expect(screen.getByTestId('session-log-list')).toBeInTheDocument();
    expect(screen.getAllByTestId('session-log-item')).toHaveLength(2);
  });

  it('displays set number for each set', () => {
    render(<SessionLog sets={mockSets} exerciseName="Bench Press" />);
    const items = screen.getAllByTestId('session-log-item');
    expect(items[0]).toHaveTextContent('1');
    expect(items[1]).toHaveTextContent('2');
  });

  it('displays reps for each set', () => {
    render(<SessionLog sets={mockSets} exerciseName="Bench Press" />);
    const items = screen.getAllByTestId('session-log-item');
    expect(items[0]).toHaveTextContent('5');
  });

  it('displays weight for each set', () => {
    render(<SessionLog sets={mockSets} exerciseName="Bench Press" />);
    const items = screen.getAllByTestId('session-log-item');
    expect(items[0]).toHaveTextContent('80');
  });
});

// ---------------------------------------------------------------------------
// WorkoutPage integration tests
// ---------------------------------------------------------------------------
describe('WorkoutPage', () => {
  it('renders camera canvas element', async () => {
    renderWorkout();
    await waitFor(() => {
      expect(screen.getByTestId('camera-canvas')).toBeInTheDocument();
    });
  });

  it('calls init_camera on mount', async () => {
    renderWorkout();
    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith('init_camera', { cameraId: null });
    });
  });

  it('shows camera status indicator', async () => {
    renderWorkout();
    await waitFor(() => {
      expect(screen.getByTestId('camera-status')).toBeInTheDocument();
    });
  });

  it('renders end workout button', async () => {
    renderWorkout();
    await waitFor(() => {
      expect(screen.getByTestId('end-workout-btn')).toBeInTheDocument();
    });
  });

  it('shows confirm dialog when end workout button is clicked', async () => {
    const user = userEvent.setup();
    renderWorkout();
    await waitFor(() => {
      expect(screen.getByTestId('end-workout-btn')).toBeInTheDocument();
    });
    await user.click(screen.getByTestId('end-workout-btn'));
    expect(screen.getByTestId('end-workout-dialog')).toBeInTheDocument();
  });

  it('dismisses confirm dialog when cancel is clicked', async () => {
    const user = userEvent.setup();
    renderWorkout();
    await waitFor(() => {
      expect(screen.getByTestId('end-workout-btn')).toBeInTheDocument();
    });
    await user.click(screen.getByTestId('end-workout-btn'));
    await user.click(screen.getByTestId('end-workout-cancel-btn'));
    expect(screen.queryByTestId('end-workout-dialog')).not.toBeInTheDocument();
  });

  it('calls create_session and navigates to /session/:id on confirm', async () => {
    const user = userEvent.setup();
    renderWorkout();
    await waitFor(() => {
      expect(screen.getByTestId('end-workout-btn')).toBeInTheDocument();
    });
    await user.click(screen.getByTestId('end-workout-btn'));
    await user.click(screen.getByTestId('end-workout-confirm-btn'));
    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith('create_session', expect.anything());
    });
    await waitFor(() => {
      expect(screen.getByTestId('session-page')).toBeInTheDocument();
    });
  });

  it('calls close_camera when navigating away', async () => {
    const user = userEvent.setup();
    const { unmount } = renderWorkout();
    await waitFor(() => {
      expect(screen.getByTestId('end-workout-btn')).toBeInTheDocument();
    });
    unmount();
    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith('close_camera');
    });
  });

  it('renders sidebar with exercise info', async () => {
    renderWorkout();
    await waitFor(() => {
      expect(screen.getByTestId('workout-sidebar')).toBeInTheDocument();
    });
  });

  it('renders camera error state with retry button', async () => {
    mockInvoke.mockImplementation((cmd) => {
      if (cmd === 'init_camera') return Promise.reject(new Error('Camera not found'));
      return Promise.resolve(null);
    });
    renderWorkout();
    await waitFor(() => {
      expect(screen.getByTestId('camera-error')).toBeInTheDocument();
    });
    expect(screen.getByTestId('camera-retry-btn')).toBeInTheDocument();
  });
});
