import { useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getSessionById,
  getSetsBySession,
  getExercises,
  getPersonalRecords,
  updateSet,
  deleteSet,
  updateSession,
  deleteSession,
} from '../lib/invoke';
import type { Set, UpdateSet } from '../types';
import SessionHeader from '../components/session/SessionHeader';
import ExerciseDetailList from '../components/session/ExerciseDetailList';
import SetEditModal from '../components/session/SetEditModal';
import PrCard from '../components/session/PrCard';
import ComparisonCard from '../components/session/ComparisonCard';
import MemoInput from '../components/session/MemoInput';

export default function SessionSummaryPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [editingSet, setEditingSet] = useState<Set | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const sessionQuery = useQuery({
    queryKey: ['session', id],
    queryFn: () => getSessionById(id!),
    enabled: !!id,
  });

  const setsQuery = useQuery({
    queryKey: ['sets', id],
    queryFn: () => getSetsBySession(id!),
    enabled: !!id,
  });

  const exercisesQuery = useQuery({
    queryKey: ['exercises'],
    queryFn: getExercises,
  });

  const prQuery = useQuery({
    queryKey: ['personal_records'],
    queryFn: getPersonalRecords,
  });

  const isLoading =
    sessionQuery.isLoading ||
    setsQuery.isLoading ||
    exercisesQuery.isLoading ||
    prQuery.isLoading;

  const isError =
    sessionQuery.isError ||
    setsQuery.isError ||
    exercisesQuery.isError ||
    prQuery.isError;

  function handleRetry() {
    sessionQuery.refetch();
    setsQuery.refetch();
    exercisesQuery.refetch();
    prQuery.refetch();
  }

  async function handleSaveSet(setId: string, payload: UpdateSet) {
    await updateSet(setId, payload);
    queryClient.invalidateQueries({ queryKey: ['sets', id] });
    queryClient.invalidateQueries({ queryKey: ['session', id] });
    setEditingSet(null);
  }

  async function handleDeleteSet(setId: string) {
    await deleteSet(setId);
    queryClient.invalidateQueries({ queryKey: ['sets', id] });
    queryClient.invalidateQueries({ queryKey: ['session', id] });
    setEditingSet(null);
  }

  const handleSaveMemo = useCallback(
    async (sessionId: string, memo: string) => {
      await updateSession(sessionId, { memo });
      queryClient.invalidateQueries({ queryKey: ['session', sessionId] });
    },
    [queryClient],
  );

  async function handleConfirmDelete() {
    if (!id) return;
    setIsDeleting(true);
    try {
      await deleteSession(id);
      navigate('/');
    } finally {
      setIsDeleting(false);
    }
  }

  if (isLoading) {
    return (
      <main
        data-testid="session-summary-loading"
        className="flex flex-col gap-4 p-6 max-w-2xl mx-auto"
      >
        {[...Array(4)].map((_, i) => (
          <div
            key={i}
            className="bg-zinc-800 rounded-xl h-32 animate-pulse"
          />
        ))}
      </main>
    );
  }

  if (isError || !sessionQuery.data) {
    return (
      <main
        data-testid="session-summary-error"
        className="flex flex-col items-center justify-center min-h-screen gap-4 p-6"
      >
        <p className="text-zinc-300 text-lg font-semibold">
          세션을 불러오지 못했습니다
        </p>
        <p className="text-zinc-500 text-sm">
          세션 데이터를 불러오는 중 오류가 발생했습니다.
        </p>
        <button
          onClick={handleRetry}
          className="px-6 py-2 bg-zinc-700 hover:bg-zinc-600 text-zinc-100 rounded-lg transition-colors min-h-[44px]"
        >
          다시 시도
        </button>
      </main>
    );
  }

  const session = sessionQuery.data;
  const sets = setsQuery.data ?? [];
  const exercises = exercisesQuery.data ?? [];
  const personalRecords = prQuery.data ?? [];

  return (
    <main className="flex flex-col gap-5 p-6 max-w-2xl mx-auto pb-24">
      <SessionHeader session={session} />

      <ExerciseDetailList
        sets={sets}
        exercises={exercises}
        onEditSet={setEditingSet}
      />

      <PrCard
        sets={sets}
        exercises={exercises}
        personalRecords={personalRecords}
      />

      <ComparisonCard sets={sets} exercises={exercises} />

      <MemoInput
        sessionId={session.id}
        initialMemo={session.memo}
        onSave={handleSaveMemo}
      />

      {/* Action buttons */}
      <div className="flex gap-3 mt-2">
        <button
          data-testid="action-delete-button"
          onClick={() => setShowDeleteConfirm(true)}
          className="flex-none px-5 py-3 text-sm font-semibold text-red-400 border border-red-800 hover:border-red-600 hover:text-red-300 rounded-xl transition-colors min-h-[44px]"
        >
          세션 삭제
        </button>
        <button
          data-testid="action-save-button"
          onClick={() => navigate('/')}
          className="flex-1 px-5 py-3 text-sm font-semibold text-zinc-900 bg-zinc-100 hover:bg-white rounded-xl transition-colors min-h-[44px]"
        >
          완료
        </button>
      </div>

      {/* Set Edit Modal */}
      {editingSet && (
        <SetEditModal
          set={editingSet}
          onSave={handleSaveSet}
          onDelete={handleDeleteSet}
          onCancel={() => setEditingSet(null)}
        />
      )}

      {/* Delete Confirm Dialog */}
      {showDeleteConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
        >
          <div
            data-testid="delete-confirm-dialog"
            className="bg-zinc-800 rounded-xl p-6 w-full max-w-sm mx-4 flex flex-col gap-4 shadow-xl"
          >
            <h2 className="text-lg font-semibold text-zinc-100">
              세션을 삭제할까요?
            </h2>
            <p className="text-sm text-zinc-400">
              이 세션과 관련된 모든 세트가 영구적으로 삭제됩니다.
              이 작업은 되돌릴 수 없습니다.
            </p>
            <div className="flex gap-3 pt-1">
              <button
                data-testid="cancel-delete-button"
                onClick={() => setShowDeleteConfirm(false)}
                disabled={isDeleting}
                className="flex-1 px-4 py-2 text-sm text-zinc-400 hover:text-zinc-200 border border-zinc-600 hover:border-zinc-400 rounded-lg transition-colors min-h-[44px]"
              >
                취소
              </button>
              <button
                data-testid="confirm-delete-button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="flex-1 px-4 py-2 text-sm font-semibold text-red-400 border border-red-800 hover:border-red-600 rounded-lg transition-colors min-h-[44px] disabled:opacity-50"
              >
                {isDeleting ? '삭제 중...' : '삭제'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
