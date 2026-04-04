import { useState } from 'react';
import type { Set, UpdateSet } from '../../types';

interface SetEditModalProps {
  set: Set;
  onSave: (id: string, payload: UpdateSet) => void;
  onDelete: (id: string) => void;
  onCancel: () => void;
}

export default function SetEditModal({ set, onSave, onDelete, onCancel }: SetEditModalProps) {
  const [reps, setReps] = useState(set.reps);
  const [weightKg, setWeightKg] = useState(set.weight_kg);
  const [notes, setNotes] = useState(set.notes ?? '');

  function handleSave() {
    onSave(set.id, { reps, weight_kg: weightKg, notes: notes || null });
  }

  function handleDelete() {
    onDelete(set.id);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
    >
      <div
        data-testid="set-edit-modal"
        className="bg-zinc-800 rounded-xl p-6 w-full max-w-sm mx-4 flex flex-col gap-5 shadow-xl"
      >
        <h2 className="text-lg font-semibold text-zinc-100">Edit Set #{set.set_number}</h2>

        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="edit-reps" className="text-sm text-zinc-400">
              Reps
            </label>
            <input
              id="edit-reps"
              data-testid="edit-reps-input"
              type="number"
              min={1}
              value={reps}
              onChange={(e) => setReps(parseInt(e.target.value, 10) || 0)}
              className="bg-zinc-700 text-zinc-100 rounded-lg px-3 py-2 text-sm border border-zinc-600 focus:outline-none focus:border-zinc-400 min-h-[44px]"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="edit-weight" className="text-sm text-zinc-400">
              Weight (kg)
            </label>
            <input
              id="edit-weight"
              data-testid="edit-weight-input"
              type="number"
              min={0}
              step={0.5}
              value={weightKg}
              onChange={(e) => setWeightKg(parseFloat(e.target.value) || 0)}
              className="bg-zinc-700 text-zinc-100 rounded-lg px-3 py-2 text-sm border border-zinc-600 focus:outline-none focus:border-zinc-400 min-h-[44px]"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="edit-notes" className="text-sm text-zinc-400">
              Notes (optional)
            </label>
            <textarea
              id="edit-notes"
              data-testid="edit-notes-input"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              className="bg-zinc-700 text-zinc-100 rounded-lg px-3 py-2 text-sm border border-zinc-600 focus:outline-none focus:border-zinc-400 resize-none"
            />
          </div>
        </div>

        <div className="flex gap-2 pt-1">
          <button
            data-testid="modal-delete-button"
            onClick={handleDelete}
            className="flex-none text-sm text-red-400 hover:text-red-300 border border-red-800 hover:border-red-600 rounded-lg px-3 py-2 transition-colors min-h-[44px]"
          >
            Delete
          </button>
          <div className="flex-1" />
          <button
            data-testid="modal-cancel-button"
            onClick={onCancel}
            className="text-sm text-zinc-400 hover:text-zinc-200 border border-zinc-600 hover:border-zinc-400 rounded-lg px-4 py-2 transition-colors min-h-[44px]"
          >
            Cancel
          </button>
          <button
            data-testid="modal-save-button"
            onClick={handleSave}
            className="text-sm text-zinc-900 bg-zinc-100 hover:bg-white rounded-lg px-4 py-2 font-semibold transition-colors min-h-[44px]"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
