import { useState, useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  createEquipment,
  updateEquipment,
  createPlate,
  deletePlate,
  getPlatesByEquipment,
} from '../../lib/invoke';
import type {
  Equipment,
  CreateEquipment,
  EquipmentPlate,
  CreateEquipmentPlate,
} from '../../types';

interface EquipmentModalProps {
  equipment: Equipment | null; // null = add mode
  onClose: () => void;
}

interface PlateEntry {
  weight_kg: number;
  color: string;
  quantity: number;
}

const PLATE_COLORS = ['red', 'blue', 'yellow', 'green', 'white', 'black', 'gray'];

export default function EquipmentModal({ equipment, onClose }: EquipmentModalProps) {
  const qc = useQueryClient();
  const isEdit = equipment !== null;

  // Form state
  const [name, setName] = useState(equipment?.name ?? '');
  const [category, setCategory] = useState(equipment?.category ?? 'barbell');
  const [weightKg, setWeightKg] = useState(equipment?.weight_kg.toString() ?? '20');
  const [description, setDescription] = useState(equipment?.description ?? '');
  const [plates, setPlates] = useState<PlateEntry[]>([]);
  const [existingPlates, setExistingPlates] = useState<EquipmentPlate[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  // Load existing plates in edit mode
  useEffect(() => {
    if (isEdit && equipment) {
      getPlatesByEquipment(equipment.id)
        .then(setExistingPlates)
        .catch(() => setExistingPlates([]));
    }
  }, [isEdit, equipment]);

  const createMutation = useMutation({
    mutationFn: (payload: CreateEquipment) => createEquipment(payload),
    onSuccess: async (eq) => {
      // Create new plates
      await Promise.all(
        plates.map((p) =>
          createPlate({
            equipment_id: eq.id,
            weight_kg: p.weight_kg,
            color: p.color,
            quantity: p.quantity,
          } satisfies CreateEquipmentPlate),
        ),
      );
      qc.invalidateQueries({ queryKey: ['equipment'] });
      onClose();
    },
  });

  const updateMutation = useMutation({
    mutationFn: () =>
      updateEquipment(equipment!.id, {
        name,
        category,
        weight_kg: parseFloat(weightKg),
        description: description || null,
      }),
    onSuccess: async () => {
      // Add new plates
      await Promise.all(
        plates.map((p) =>
          createPlate({
            equipment_id: equipment!.id,
            weight_kg: p.weight_kg,
            color: p.color,
            quantity: p.quantity,
          } satisfies CreateEquipmentPlate),
        ),
      );
      qc.invalidateQueries({ queryKey: ['equipment'] });
      onClose();
    },
  });

  function handleDeleteExistingPlate(plateId: string) {
    deletePlate(plateId).then(() => {
      setExistingPlates((prev) => prev.filter((p) => p.id !== plateId));
    });
  }

  function addPlateRow() {
    setPlates((prev) => [...prev, { weight_kg: 25, color: 'red', quantity: 2 }]);
  }

  function removePlateRow(idx: number) {
    setPlates((prev) => prev.filter((_, i) => i !== idx));
  }

  function updatePlateRow(idx: number, field: keyof PlateEntry, value: string | number) {
    setPlates((prev) =>
      prev.map((p, i) => (i === idx ? { ...p, [field]: value } : p)),
    );
  }

  function validate(): boolean {
    if (!name.trim()) {
      setFormError('Name is required.');
      return false;
    }
    const w = parseFloat(weightKg);
    if (isNaN(w) || w < 0) {
      setFormError('Weight must be a non-negative number.');
      return false;
    }
    setFormError(null);
    return true;
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;

    if (isEdit) {
      updateMutation.mutate();
    } else {
      createMutation.mutate({
        name: name.trim(),
        category,
        weight_kg: parseFloat(weightKg),
        description: description.trim() || null,
      });
    }
  }

  const isPending = createMutation.isPending || updateMutation.isPending;
  const mutationError = createMutation.error ?? updateMutation.error;

  return (
    /* Backdrop */
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
      role="dialog"
      aria-modal="true"
      aria-label={isEdit ? `Edit ${equipment?.name}` : 'Add equipment'}
    >
      <div className="relative w-full max-w-lg mx-4 bg-zinc-900 border border-zinc-700 rounded-xl shadow-2xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-zinc-800">
          <h2 className="text-lg font-semibold text-zinc-100">
            {isEdit ? 'Edit Equipment' : 'Add Equipment'}
          </h2>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className="text-zinc-400 hover:text-zinc-200 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center rounded-md"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-5 h-5" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          {/* Name */}
          <div className="flex flex-col gap-1">
            <label htmlFor="eq-name" className="text-sm font-medium text-zinc-300">
              Name <span className="text-red-400">*</span>
            </label>
            <input
              id="eq-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Olympic Barbell"
              required
              className="bg-zinc-800 border border-zinc-700 rounded-md px-3 py-2 text-zinc-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[44px]"
            />
          </div>

          {/* Category */}
          <div className="flex flex-col gap-1">
            <label htmlFor="eq-category" className="text-sm font-medium text-zinc-300">
              Category
            </label>
            <select
              id="eq-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="bg-zinc-800 border border-zinc-700 rounded-md px-3 py-2 text-zinc-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[44px]"
            >
              <option value="barbell">Barbell</option>
              <option value="dumbbell">Dumbbell</option>
              <option value="kettlebell">Kettlebell</option>
              <option value="machine">Machine</option>
              <option value="other">Other</option>
            </select>
          </div>

          {/* Weight */}
          <div className="flex flex-col gap-1">
            <label htmlFor="eq-weight" className="text-sm font-medium text-zinc-300">
              Base Weight (kg) <span className="text-red-400">*</span>
            </label>
            <input
              id="eq-weight"
              type="number"
              min={0}
              step={0.5}
              value={weightKg}
              onChange={(e) => setWeightKg(e.target.value)}
              required
              className="bg-zinc-800 border border-zinc-700 rounded-md px-3 py-2 text-zinc-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[44px]"
            />
          </div>

          {/* Description */}
          <div className="flex flex-col gap-1">
            <label htmlFor="eq-desc" className="text-sm font-medium text-zinc-300">
              Description
            </label>
            <textarea
              id="eq-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              placeholder="Optional notes"
              className="bg-zinc-800 border border-zinc-700 rounded-md px-3 py-2 text-zinc-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
            />
          </div>

          {/* Existing plates (edit mode) */}
          {isEdit && existingPlates.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm font-medium text-zinc-300">Existing Plates</p>
              {existingPlates.map((ep) => (
                <div
                  key={ep.id}
                  className="flex items-center justify-between bg-zinc-800 rounded-md px-3 py-2 text-sm text-zinc-200"
                >
                  <span>
                    {ep.weight_kg} kg — {ep.color} × {ep.quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteExistingPlate(ep.id)}
                    aria-label={`Remove plate ${ep.weight_kg}kg`}
                    className="text-red-400 hover:text-red-300 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* New plates */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-zinc-300">Add Plates</p>
              <button
                type="button"
                onClick={addPlateRow}
                className="text-blue-400 hover:text-blue-300 text-sm transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center px-2"
              >
                + Add plate
              </button>
            </div>
            {plates.map((plate, idx) => (
              <div key={idx} className="grid grid-cols-3 gap-2 items-center bg-zinc-800 rounded-md p-3">
                <input
                  type="number"
                  min={0.5}
                  step={0.5}
                  value={plate.weight_kg}
                  onChange={(e) => updatePlateRow(idx, 'weight_kg', parseFloat(e.target.value))}
                  aria-label="Plate weight kg"
                  className="bg-zinc-700 border border-zinc-600 rounded px-2 py-1 text-zinc-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[44px]"
                />
                <select
                  value={plate.color}
                  onChange={(e) => updatePlateRow(idx, 'color', e.target.value)}
                  aria-label="Plate color"
                  className="bg-zinc-700 border border-zinc-600 rounded px-2 py-1 text-zinc-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[44px]"
                >
                  {PLATE_COLORS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={plate.quantity}
                    onChange={(e) => updatePlateRow(idx, 'quantity', parseInt(e.target.value, 10))}
                    aria-label="Plate quantity"
                    className="w-16 bg-zinc-700 border border-zinc-600 rounded px-2 py-1 text-zinc-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[44px]"
                  />
                  <button
                    type="button"
                    onClick={() => removePlateRow(idx)}
                    aria-label="Remove plate row"
                    className="text-red-400 hover:text-red-300 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4" aria-hidden="true">
                      <polyline points="3 6 5 6 21 6" />
                      <path d="M19 6l-1 14H6L5 6" />
                    </svg>
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Errors */}
          {formError && (
            <p role="alert" className="text-sm text-red-400">
              {formError}
            </p>
          )}
          {mutationError && (
            <p role="alert" className="text-sm text-red-400">
              {String(mutationError)}
            </p>
          )}

          {/* Actions */}
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium rounded-md bg-zinc-700 text-zinc-200 hover:bg-zinc-600 transition-colors min-h-[44px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="px-4 py-2 text-sm font-medium rounded-md bg-blue-600 text-white hover:bg-blue-500 transition-colors disabled:opacity-50 min-h-[44px]"
            >
              {isPending ? 'Saving…' : isEdit ? 'Save Changes' : 'Add Equipment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
