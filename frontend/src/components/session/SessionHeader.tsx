import type { Session } from '../../types';

interface SessionHeaderProps {
  session: Session;
}

function formatDate(dateStr: string): string {
  const date = new Date(dateStr);
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  });
}

function formatVolume(kg: number): string {
  return `${kg.toLocaleString()} kg`;
}

export default function SessionHeader({ session }: SessionHeaderProps) {
  return (
    <div
      data-testid="session-header"
      className="bg-zinc-800 rounded-xl p-6 flex flex-col gap-3"
    >
      <div className="flex items-start justify-between">
        <div className="flex flex-col gap-1">
          <span
            data-testid="session-date"
            className="text-lg font-semibold text-zinc-100"
          >
            {formatDate(session.date)}
          </span>
          {session.duration_minutes > 0 && (
            <span
              data-testid="session-duration"
              className="text-sm text-zinc-400"
            >
              {session.duration_minutes} min
            </span>
          )}
        </div>
        <div className="flex flex-col items-end gap-1">
          <span
            data-testid="session-total-volume"
            className="text-2xl font-bold text-zinc-100"
          >
            {formatVolume(session.total_volume_kg)}
          </span>
          <span className="text-xs text-zinc-500 uppercase tracking-wider">
            Total Volume
          </span>
        </div>
      </div>
    </div>
  );
}
