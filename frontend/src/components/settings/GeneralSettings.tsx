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
        <span className="text-zinc-400 text-sm">Loading settings…</span>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex flex-col items-center gap-3 py-12">
        <p className="text-red-400 text-sm">Failed to load settings.</p>
        <button
          onClick={() => refetch()}
          className="px-4 py-2 text-sm font-medium rounded-md bg-zinc-700 text-zinc-100 hover:bg-zinc-600 transition-colors min-h-[44px] min-w-[44px]"
          aria-label="Retry loading settings"
        >
          Retry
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
            Confidence Threshold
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
          Minimum confidence score (0.0–1.0) for exercise recognition. Higher values
          reduce false positives.
        </p>
      </div>

      {/* Data management */}
      <div className="flex flex-col gap-3 bg-zinc-800 rounded-lg p-4 border border-zinc-700">
        <p className="text-sm font-medium text-zinc-300">Data Management</p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => {
              /* placeholder */
            }}
            className="px-4 py-2 text-sm font-medium rounded-md bg-zinc-700 text-zinc-200 hover:bg-zinc-600 transition-colors min-h-[44px]"
            aria-label="Export data"
          >
            Export Data
          </button>
          <button
            type="button"
            onClick={() => {
              /* placeholder */
            }}
            className="px-4 py-2 text-sm font-medium rounded-md bg-zinc-700 text-zinc-200 hover:bg-zinc-600 transition-colors min-h-[44px]"
            aria-label="Backup"
          >
            Backup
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
          {saveMutation.isPending ? 'Saving…' : 'Save'}
        </button>
        {saveSuccess && (
          <span className="text-sm text-green-400" role="status">
            Saved successfully.
          </span>
        )}
        {saveMutation.isError && (
          <span className="text-sm text-red-400" role="alert">
            Failed to save settings.
          </span>
        )}
      </div>
    </section>
  );
}
