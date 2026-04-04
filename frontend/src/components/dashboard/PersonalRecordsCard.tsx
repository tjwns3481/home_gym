import type { PersonalRecord } from '../../types';

interface PersonalRecordsCardProps {
  records: PersonalRecord[];
}

export default function PersonalRecordsCard({ records }: PersonalRecordsCardProps) {
  return (
    <div
      data-testid="personal-records-card"
      className="bg-zinc-800 rounded-xl p-6 flex flex-col gap-4"
    >
      <h2 className="text-sm font-semibold text-zinc-400 uppercase tracking-wider">
        Personal Records
      </h2>

      {records.length === 0 ? (
        <p className="text-sm text-zinc-500">No records yet. Start lifting!</p>
      ) : (
        <ul className="flex flex-col gap-3" role="list">
          {records.map((record) => (
            <li
              key={record.exercise_id}
              className="flex items-center justify-between"
            >
              <span className="text-sm font-medium text-zinc-200">
                {record.exercise_name}
              </span>
              <span className="text-sm font-bold text-blue-400">
                {record.max_weight_kg} kg
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
