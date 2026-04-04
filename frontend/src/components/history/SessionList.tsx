import { useNavigate } from 'react-router-dom';
import type { Session } from '../../types';

interface SessionCardProps {
  session: Session;
  onClick: (id: string) => void;
}

function formatVolume(kg: number): string {
  return `${kg.toLocaleString()} kg`;
}

function formatDate(dateStr: string): string {
  const date = new Date(dateStr + 'T00:00:00');
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function SessionCard({ session, onClick }: SessionCardProps) {
  return (
    <button
      data-testid="session-card"
      onClick={() => onClick(session.id)}
      className="w-full text-left bg-zinc-800 hover:bg-zinc-700 active:bg-zinc-700 rounded-xl p-4 transition-colors duration-150 flex items-center justify-between min-h-[44px] gap-3 group"
      aria-label={`Session on ${session.date}`}
    >
      <div className="flex flex-col gap-1 min-w-0">
        <span className="text-sm font-semibold text-zinc-100 group-hover:text-white truncate">
          {formatDate(session.date)}
        </span>
        <span className="text-xs text-zinc-400">
          {session.duration_minutes} min
        </span>
      </div>

      <div className="flex flex-col items-end gap-1 flex-shrink-0">
        <span className="text-sm font-bold text-blue-400">
          {formatVolume(session.total_volume_kg)}
        </span>
        <span className="text-xs text-zinc-500">total volume</span>
      </div>
    </button>
  );
}

interface DateGroupProps {
  yearMonth: string;
  label: string;
  sessions: Session[];
  onSessionClick: (id: string) => void;
}

function DateGroup({ yearMonth, label, sessions, onSessionClick }: DateGroupProps) {
  return (
    <div data-testid={`date-group-${yearMonth}`} className="flex flex-col gap-2">
      <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider px-1">
        {label}
      </h3>
      <div className="flex flex-col gap-2">
        {sessions.map((session) => (
          <SessionCard key={session.id} session={session} onClick={onSessionClick} />
        ))}
      </div>
    </div>
  );
}

interface SessionListProps {
  sessions: Session[];
}

function getYearMonth(dateStr: string): string {
  return dateStr.slice(0, 7); // "2026-04"
}

function formatYearMonth(yearMonth: string): string {
  const [year, month] = yearMonth.split('-');
  const date = new Date(parseInt(year), parseInt(month) - 1, 1);
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long' });
}

export default function SessionList({ sessions }: SessionListProps) {
  const navigate = useNavigate();

  function handleSessionClick(id: string) {
    navigate(`/session/${id}`);
  }

  if (sessions.length === 0) {
    return (
      <div
        data-testid="session-list-empty"
        className="flex flex-col items-center justify-center py-16 gap-3 text-center"
      >
        <p className="text-lg font-semibold text-zinc-300">No sessions found</p>
        <p className="text-sm text-zinc-500">
          Adjust the filters or start a new workout to see it here.
        </p>
      </div>
    );
  }

  // Group sessions by year-month
  const groups = new Map<string, Session[]>();
  for (const session of sessions) {
    const key = getYearMonth(session.date);
    if (!groups.has(key)) {
      groups.set(key, []);
    }
    groups.get(key)!.push(session);
  }

  // Sort groups descending
  const sortedKeys = Array.from(groups.keys()).sort((a, b) => b.localeCompare(a));

  return (
    <div data-testid="session-list" className="flex flex-col gap-5">
      {sortedKeys.map((key) => (
        <DateGroup
          key={key}
          yearMonth={key}
          label={formatYearMonth(key)}
          sessions={groups.get(key)!}
          onSessionClick={handleSessionClick}
        />
      ))}
    </div>
  );
}
