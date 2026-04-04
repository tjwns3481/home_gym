import { useState, useEffect } from 'react';

interface WeightEditorProps {
  isOpen: boolean;
  currentWeight: number;
  onConfirm: (weight: number) => void;
  onClose: () => void;
}

export default function WeightEditor({
  isOpen,
  currentWeight,
  onConfirm,
  onClose,
}: WeightEditorProps) {
  const [value, setValue] = useState(String(currentWeight));

  // Sync input when modal opens with new weight
  useEffect(() => {
    if (isOpen) {
      setValue(String(currentWeight));
    }
  }, [isOpen, currentWeight]);

  if (!isOpen) return null;

  function handleConfirm() {
    const parsed = parseFloat(value);
    if (!isNaN(parsed) && parsed >= 0) {
      onConfirm(parsed);
    }
  }

  return (
    // Backdrop
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
      <div
        data-testid="weight-editor-modal"
        className="bg-zinc-800 rounded-2xl p-6 w-80 flex flex-col gap-4 shadow-2xl"
      >
        <h2 className="text-lg font-bold text-zinc-100">Edit Weight</h2>

        <div className="flex items-center gap-2">
          <input
            data-testid="weight-input"
            type="number"
            min="0"
            step="0.5"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="flex-1 bg-zinc-700 text-zinc-100 rounded-lg px-3 py-2 text-lg font-semibold outline-none focus:ring-2 focus:ring-blue-500"
            autoFocus
          />
          <span className="text-zinc-400 font-medium">kg</span>
        </div>

        <div className="flex gap-3">
          <button
            data-testid="weight-cancel-btn"
            onClick={onClose}
            className="flex-1 py-2.5 rounded-lg bg-zinc-700 text-zinc-300 font-semibold hover:bg-zinc-600 transition-colors"
          >
            Cancel
          </button>
          <button
            data-testid="weight-confirm-btn"
            onClick={handleConfirm}
            className="flex-1 py-2.5 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-500 transition-colors"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
