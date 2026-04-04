import { useQuery } from '@tanstack/react-query';
import { listCameraDevices } from '../../lib/invoke';

interface CameraSettingsProps {
  selectedDeviceId: string;
  onDeviceChange: (id: string) => void;
}

export default function CameraSettings({
  selectedDeviceId,
  onDeviceChange,
}: CameraSettingsProps) {
  const {
    data: cameras,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['camera-devices'],
    queryFn: listCameraDevices,
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <span className="text-zinc-400 text-sm">Loading camera devices…</span>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex flex-col items-center gap-3 py-12">
        <p className="text-red-400 text-sm">Failed to load camera devices.</p>
        <button
          onClick={() => refetch()}
          className="px-4 py-2 text-sm font-medium rounded-md bg-zinc-700 text-zinc-100 hover:bg-zinc-600 transition-colors min-h-[44px] min-w-[44px]"
          aria-label="Retry loading camera devices"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <section className="space-y-6">
      {/* Device selector */}
      <div className="flex flex-col gap-2">
        <label
          htmlFor="camera-device-select"
          className="text-sm font-medium text-zinc-300"
        >
          Camera Device
        </label>
        <select
          id="camera-device-select"
          aria-label="Camera device"
          value={selectedDeviceId}
          onChange={(e) => onDeviceChange(e.target.value)}
          className="bg-zinc-800 border border-zinc-700 rounded-md px-3 py-2 text-zinc-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[44px]"
        >
          <option value="">Select a camera…</option>
          {cameras?.map((cam) => (
            <option key={cam.id} value={cam.id}>
              {cam.name}
            </option>
          ))}
        </select>
        {cameras && cameras.length > 0 && selectedDeviceId && (
          <p className="text-xs text-zinc-500">
            Resolution:{' '}
            {cameras.find((c) => c.id === selectedDeviceId)?.resolution ?? '—'}
          </p>
        )}
      </div>

      {/* Preview placeholder */}
      <div
        data-testid="camera-preview"
        className="flex items-center justify-center rounded-lg bg-zinc-800 border border-zinc-700 aspect-video"
      >
        <span className="text-zinc-500 text-sm">Camera preview unavailable in settings</span>
      </div>
    </section>
  );
}
