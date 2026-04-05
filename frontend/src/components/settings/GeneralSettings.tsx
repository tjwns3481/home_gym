import { useState, useEffect } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { getAllSettings, setSetting } from '../../lib/invoke';

interface GeneralSettingsProps {
  onSaveSuccess?: () => void;
}

export default function GeneralSettings({ onSaveSuccess }: GeneralSettingsProps) {
  const [confidenceThreshold, setConfidenceThreshold] = useState('0.75');
  const [saveSuccess, setSaveSuccess] = useState(false);

  const {
    data: settings,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['all-settings'],
    queryFn: getAllSettings,
  });

  // Populate form from fetched settings
  useEffect(() => {
    if (!settings) return;
    const ct = settings.find((s) => s.key === 'confidence_threshold');
    if (ct) setConfidenceThreshold(ct.value);
  }, [settings]);

  const saveMutation = useMutation({
    mutationFn: () =>
      setSetting({
        key: 'confidence_threshold',
        value: confidenceThreshold,
        data_type: 'float',
      }),
    onSuccess: () => {
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2000);
      onSaveSuccess?.();
    },
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <span className="text-zinc-400 text-sm">설정을 불러오는 중…</span>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex flex-col items-center gap-3 py-12">
        <p className="text-red-400 text-sm">설정을 불러오지 못했습니다.</p>
        <button
          onClick={() => refetch()}
          className="px-4 py-2 text-sm font-medium rounded-md bg-zinc-700 text-zinc-100 hover:bg-zinc-600 transition-colors min-h-[44px] min-w-[44px]"
          aria-label="Retry loading settings"
        >
          다시 시도
        </button>
      </div>
    );
  }

  return (
    <section className="space-y-6">
      {/* Confidence threshold */}
      <div className="flex flex-col gap-3 bg-zinc-800 rounded-lg p-4 border border-zinc-700">
        <div className="flex items-center justify-between">
          <label
            htmlFor="confidence-threshold"
            className="text-sm font-medium text-zinc-300"
          >
            신뢰도 임계값
          </label>
          <span className="text-sm font-mono text-blue-400">
            {parseFloat(confidenceThreshold).toFixed(2)}
          </span>
        </div>
        <input
          id="confidence-threshold"
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={confidenceThreshold}
          onChange={(e) => setConfidenceThreshold(e.target.value)}
          aria-label="Confidence threshold"
          className="w-full accent-blue-500 min-h-[44px]"
        />
        <p className="text-xs text-zinc-500">
          운동 인식을 위한 최소 신뢰도 점수 (0.0–1.0). 값이 높을수록 오탐지가 줄어듭니다.
        </p>
      </div>

      {/* Data management */}
      <div className="flex flex-col gap-3 bg-zinc-800 rounded-lg p-4 border border-zinc-700">
        <p className="text-sm font-medium text-zinc-300">데이터 관리</p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => {
              /* placeholder */
            }}
            className="px-4 py-2 text-sm font-medium rounded-md bg-zinc-700 text-zinc-200 hover:bg-zinc-600 transition-colors min-h-[44px]"
            aria-label="Export data"
          >
            데이터 내보내기
          </button>
          <button
            type="button"
            onClick={() => {
              /* placeholder */
            }}
            className="px-4 py-2 text-sm font-medium rounded-md bg-zinc-700 text-zinc-200 hover:bg-zinc-600 transition-colors min-h-[44px]"
            aria-label="Backup"
          >
            백업
          </button>
        </div>
      </div>

      {/* Save row */}
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => saveMutation.mutate()}
          disabled={saveMutation.isPending}
          className="px-6 py-2 text-sm font-medium rounded-md bg-blue-600 text-white hover:bg-blue-500 transition-colors disabled:opacity-50 min-h-[44px]"
          aria-label="Save general settings"
        >
          {saveMutation.isPending ? '저장 중…' : '저장'}
        </button>
        {saveSuccess && (
          <span className="text-sm text-green-400" role="status">
            저장되었습니다.
          </span>
        )}
        {saveMutation.isError && (
          <span className="text-sm text-red-400" role="alert">
            설정 저장에 실패했습니다.
          </span>
        )}
      </div>
    </section>
  );
}
