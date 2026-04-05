import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getEquipment, deleteEquipment } from '../../lib/invoke';
import type { Equipment } from '../../types';
import EquipmentModal from './EquipmentModal';

export default function EquipmentSettings() {
  const qc = useQueryClient();
  const [modalEquipment, setModalEquipment] = useState<Equipment | null | undefined>(undefined);
  // undefined = modal closed, null = add mode, Equipment = edit mode

  const {
    data: equipmentList,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['equipment'],
    queryFn: getEquipment,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteEquipment(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['equipment'] }),
  });

  function handleDelete(eq: Equipment) {
    if (window.confirm(`Delete "${eq.name}"?`)) {
      deleteMutation.mutate(eq.id);
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <span className="text-zinc-400 text-sm">기구를 불러오는 중…</span>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex flex-col items-center gap-3 py-12">
        <p className="text-red-400 text-sm">기구를 불러오지 못했습니다.</p>
        <button
          onClick={() => refetch()}
          className="px-4 py-2 text-sm font-medium rounded-md bg-zinc-700 text-zinc-100 hover:bg-zinc-600 transition-colors min-h-[44px] min-w-[44px]"
          aria-label="Retry loading equipment"
        >
          다시 시도
        </button>
      </div>
    );
  }

  return (
    <section className="space-y-4">
      {/* Header row */}
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-zinc-200">기구</h2>
        <button
          onClick={() => setModalEquipment(null)}
          className="px-4 py-2 text-sm font-medium rounded-md bg-blue-600 text-white hover:bg-blue-500 transition-colors min-h-[44px]"
          aria-label="Add equipment"
        >
          기구 추가
        </button>
      </div>

      {/* Equipment list */}
      {equipmentList && equipmentList.length === 0 ? (
        <p className="text-zinc-500 text-sm py-8 text-center">
          추가된 기구가 없습니다. 바벨 또는 다른 기구를 추가해보세요.
        </p>
      ) : (
        <ul className="space-y-2" aria-label="Equipment list">
          {equipmentList?.map((eq) => (
            <li
              key={eq.id}
              className="flex items-center justify-between bg-zinc-800 rounded-lg px-4 py-3 border border-zinc-700"
            >
              <div className="flex flex-col">
                <span className="text-sm font-medium text-zinc-100">{eq.name}</span>
                <span className="text-xs text-zinc-400">
                  {eq.category} &middot; {eq.weight_kg} kg
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setModalEquipment(eq)}
                  aria-label={`Edit ${eq.name}`}
                  className="px-3 py-1 text-xs font-medium rounded-md bg-zinc-700 text-zinc-200 hover:bg-zinc-600 transition-colors min-h-[44px] min-w-[44px]"
                >
                  수정
                </button>
                <button
                  onClick={() => handleDelete(eq)}
                  aria-label={`Delete ${eq.name}`}
                  className="px-3 py-1 text-xs font-medium rounded-md bg-zinc-700 text-red-400 hover:bg-zinc-600 hover:text-red-300 transition-colors min-h-[44px] min-w-[44px]"
                >
                  삭제
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* Delete error */}
      {deleteMutation.isError && (
        <p role="alert" className="text-sm text-red-400">
          기구 삭제에 실패했습니다. 다시 시도해주세요.
        </p>
      )}

      {/* Modal */}
      {modalEquipment !== undefined && (
        <EquipmentModal
          equipment={modalEquipment}
          onClose={() => setModalEquipment(undefined)}
        />
      )}
    </section>
  );
}
