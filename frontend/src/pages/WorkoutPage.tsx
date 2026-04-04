import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import CameraFeed from '../components/workout/CameraFeed';
import ExerciseInfo from '../components/workout/ExerciseInfo';
import RepAdjuster from '../components/workout/RepAdjuster';
import WeightEditor from '../components/workout/WeightEditor';
import RestTimer from '../components/workout/RestTimer';
import SessionLog from '../components/workout/SessionLog';
import { useCameraStore } from '../stores/useCameraStore';
import { initCamera, processFrame, closeCamera, createSession, createSet } from '../lib/invoke';
import type { Set, RecognitionResult } from '../types';

// ---------------------------------------------------------------------------
// End-workout confirmation dialog
// ---------------------------------------------------------------------------
interface EndWorkoutDialogProps {
  onConfirm: () => void;
  onCancel: () => void;
  isSaving: boolean;
}

function EndWorkoutDialog({ onConfirm, onCancel, isSaving }: EndWorkoutDialogProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
      <div
        data-testid="end-workout-dialog"
        className="bg-zinc-800 rounded-2xl p-6 w-80 flex flex-col gap-4 shadow-2xl"
      >
        <h2 className="text-lg font-bold text-zinc-100">End Workout?</h2>
        <p className="text-sm text-zinc-400">
          Your session will be saved and you'll see the summary.
        </p>
        <div className="flex gap-3">
          <button
            data-testid="end-workout-cancel-btn"
            onClick={onCancel}
            disabled={isSaving}
            className="flex-1 py-2.5 rounded-lg bg-zinc-700 text-zinc-300 font-semibold hover:bg-zinc-600 disabled:opacity-50 transition-colors"
          >
            Keep Going
          </button>
          <button
            data-testid="end-workout-confirm-btn"
            onClick={onConfirm}
            disabled={isSaving}
            className="flex-1 py-2.5 rounded-lg bg-red-600 text-white font-semibold hover:bg-red-500 disabled:opacity-50 transition-colors"
          >
            {isSaving ? 'Saving…' : 'End Workout'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// WorkoutPage
// ---------------------------------------------------------------------------
export default function WorkoutPage() {
  const navigate = useNavigate();
  const { status, setStatus, latestResult, setLatestResult, setCameraError, cameraError, clearCameraError } =
    useCameraStore();

  // Local session state
  const [completedSets, setCompletedSets] = useState<Set[]>([]);
  const [currentSetNumber, setCurrentSetNumber] = useState(1);
  const [repCount, setRepCount] = useState(0);
  const [weightKg, setWeightKg] = useState(0);
  const [exerciseName, setExerciseName] = useState('—');

  // UI state
  const [showWeightEditor, setShowWeightEditor] = useState(false);
  const [showEndDialog, setShowEndDialog] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Track session start time
  const startTimeRef = useRef<number>(Date.now());

  // ---------------------------------------------------------------------------
  // Camera init / teardown
  // ---------------------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;

    async function start() {
      setStatus('starting');
      clearCameraError();
      try {
        await initCamera();
        if (!cancelled) setStatus('running');
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : String(err);
          setCameraError(msg);
          setStatus('error');
        }
      }
    }

    start();

    return () => {
      cancelled = true;
      closeCamera().catch(() => {});
      setStatus('idle');
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------------------------------------------------------------------------
  // Frame processing callback (throttled via rAF in CameraFeed)
  // ---------------------------------------------------------------------------
  const processingRef = useRef(false);

  const handleFrame = useCallback(
    async (frameBase64: string) => {
      if (processingRef.current) return;
      processingRef.current = true;
      try {
        const result: RecognitionResult = await processFrame(frameBase64);
        setLatestResult(result);
        setExerciseName(result.exercise || '—');
        setRepCount(result.rep_count);
        setWeightKg(result.weight_kg);
      } catch {
        // Silently ignore frame errors
      } finally {
        processingRef.current = false;
      }
    },
    [setLatestResult],
  );

  // ---------------------------------------------------------------------------
  // Rep adjustment
  // ---------------------------------------------------------------------------
  function handleIncrement() {
    setRepCount((prev) => prev + 1);
  }

  function handleDecrement() {
    setRepCount((prev) => Math.max(0, prev - 1));
  }

  // ---------------------------------------------------------------------------
  // Weight editing
  // ---------------------------------------------------------------------------
  function handleWeightConfirm(newWeight: number) {
    setWeightKg(newWeight);
    setShowWeightEditor(false);
  }

  // ---------------------------------------------------------------------------
  // End workout - save session + sets → navigate
  // ---------------------------------------------------------------------------
  async function handleConfirmEnd() {
    setIsSaving(true);
    try {
      const durationMinutes = Math.round((Date.now() - startTimeRef.current) / 60_000);
      const today = new Date().toISOString().split('T')[0];

      const session = await createSession({ date: today });

      // Save all completed sets
      await Promise.all(
        completedSets.map((s, idx) =>
          createSet({
            session_id: session.id,
            exercise_id: s.exercise_id || 'unknown',
            set_number: idx + 1,
            reps: s.reps,
            weight_kg: s.weight_kg,
          }),
        ),
      );

      // Also save current in-progress set if reps > 0
      if (repCount > 0) {
        await createSet({
          session_id: session.id,
          exercise_id: 'unknown',
          set_number: completedSets.length + 1,
          reps: repCount,
          weight_kg: weightKg,
        });
      }

      // Close camera before navigating
      await closeCamera().catch(() => {});
      setStatus('idle');

      navigate(`/session/${session.id}`);
    } catch {
      setIsSaving(false);
      setShowEndDialog(false);
    }
  }

  // ---------------------------------------------------------------------------
  // Log current set manually
  // ---------------------------------------------------------------------------
  function handleLogSet() {
    if (repCount <= 0) return;
    const newSet: Set = {
      id: `temp-${Date.now()}`,
      session_id: '',
      exercise_id: '',
      set_number: currentSetNumber,
      reps: repCount,
      weight_kg: weightKg,
      volume_kg: repCount * weightKg,
      estimated_at: new Date().toISOString(),
      notes: null,
      created_at: new Date().toISOString(),
    };
    setCompletedSets((prev) => [...prev, newSet]);
    setCurrentSetNumber((prev) => prev + 1);
    setRepCount(0);
  }

  // ---------------------------------------------------------------------------
  // Camera retry
  // ---------------------------------------------------------------------------
  async function handleRetry() {
    setStatus('starting');
    clearCameraError();
    try {
      await initCamera();
      setStatus('running');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setCameraError(msg);
      setStatus('error');
    }
  }

  // ---------------------------------------------------------------------------
  // Render helpers
  // ---------------------------------------------------------------------------
  const isRunning = status === 'running';
  const currentResult = latestResult;

  return (
    <div className="flex h-screen w-screen bg-zinc-950 overflow-hidden">
      {/* ------------------------------------------------------------------ */}
      {/* Main camera area                                                     */}
      {/* ------------------------------------------------------------------ */}
      <div className="relative flex-1 flex flex-col p-3 gap-2 min-w-0">
        {/* Camera status badge */}
        <div
          data-testid="camera-status"
          className="absolute top-5 left-5 z-10 flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/60 text-xs font-semibold"
        >
          <span
            className={`w-2 h-2 rounded-full ${
              status === 'running'
                ? 'bg-green-400 animate-pulse'
                : status === 'starting'
                  ? 'bg-yellow-400 animate-pulse'
                  : status === 'error'
                    ? 'bg-red-400'
                    : 'bg-zinc-500'
            }`}
          />
          <span
            className={
              status === 'running'
                ? 'text-green-300'
                : status === 'starting'
                  ? 'text-yellow-300'
                  : status === 'error'
                    ? 'text-red-300'
                    : 'text-zinc-400'
            }
          >
            {status === 'running'
              ? 'Live'
              : status === 'starting'
                ? 'Starting…'
                : status === 'error'
                  ? 'Error'
                  : 'Idle'}
          </span>
        </div>

        {/* Camera feed / error state */}
        {status === 'error' ? (
          <div
            data-testid="camera-error"
            className="flex-1 flex flex-col items-center justify-center gap-4 bg-zinc-900 rounded-xl"
          >
            <svg
              className="w-16 h-16 text-zinc-600"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M15.75 10.5l4.72-4.72a.75.75 0 011.28.53v11.38a.75.75 0 01-1.28.53l-4.72-4.72M12 18.75H4.5a2.25 2.25 0 01-2.25-2.25V9m12.841 9.091L16.5 19.5m-1.409-1.409c.407-.407.659-.97.659-1.591v-9a2.25 2.25 0 00-2.25-2.25h-9c-.621 0-1.184.252-1.591.659m12.182 12.182L2.909 5.909M1.5 4.5l1.409 1.409"
              />
            </svg>
            <p className="text-zinc-400 text-sm text-center px-4">
              {cameraError ?? 'Camera failed to start'}
            </p>
            <button
              data-testid="camera-retry-btn"
              onClick={handleRetry}
              className="px-5 py-2.5 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-500 transition-colors"
            >
              Retry
            </button>
          </div>
        ) : (
          <div className="flex-1 min-h-0">
            <CameraFeed
              latestResult={currentResult}
              isRunning={isRunning}
              onFrame={isRunning ? handleFrame : undefined}
            />
          </div>
        )}

        {/* Bottom action bar */}
        <div className="flex items-center gap-3">
          <button
            onClick={handleLogSet}
            disabled={repCount <= 0}
            className="flex-1 py-3 rounded-xl bg-blue-600 text-white font-semibold disabled:opacity-40 hover:bg-blue-500 transition-colors"
          >
            Log Set {currentSetNumber}
          </button>
          <button
            data-testid="end-workout-btn"
            onClick={() => setShowEndDialog(true)}
            className="py-3 px-5 rounded-xl bg-zinc-700 text-zinc-200 font-semibold hover:bg-zinc-600 transition-colors"
          >
            End Workout
          </button>
        </div>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* Right sidebar                                                        */}
      {/* ------------------------------------------------------------------ */}
      <aside
        data-testid="workout-sidebar"
        className="w-80 flex flex-col gap-3 p-3 border-l border-zinc-800 overflow-y-auto"
      >
        {/* Exercise info */}
        <ExerciseInfo
          exerciseName={exerciseName}
          setNumber={currentSetNumber}
          repCount={repCount}
          weightKg={weightKg}
          confidence={currentResult?.confidence ?? 0}
        />

        {/* Rep adjuster */}
        <RepAdjuster
          repCount={repCount}
          onIncrement={handleIncrement}
          onDecrement={handleDecrement}
        />

        {/* Weight editor trigger */}
        <button
          onClick={() => setShowWeightEditor(true)}
          className="flex items-center justify-between w-full px-4 py-3 bg-zinc-800 rounded-xl hover:bg-zinc-700 transition-colors"
        >
          <span className="text-sm text-zinc-400 font-medium">Weight</span>
          <span className="text-lg font-bold text-zinc-100">
            {weightKg} <span className="text-sm font-normal text-zinc-400">kg</span>
          </span>
        </button>

        {/* Rest timer */}
        <RestTimer />

        {/* Session log */}
        <div className="flex-1 min-h-0">
          <SessionLog sets={completedSets} exerciseName={exerciseName} />
        </div>
      </aside>

      {/* ------------------------------------------------------------------ */}
      {/* Modals                                                               */}
      {/* ------------------------------------------------------------------ */}
      <WeightEditor
        isOpen={showWeightEditor}
        currentWeight={weightKg}
        onConfirm={handleWeightConfirm}
        onClose={() => setShowWeightEditor(false)}
      />

      {showEndDialog && (
        <EndWorkoutDialog
          onConfirm={handleConfirmEnd}
          onCancel={() => setShowEndDialog(false)}
          isSaving={isSaving}
        />
      )}
    </div>
  );
}
