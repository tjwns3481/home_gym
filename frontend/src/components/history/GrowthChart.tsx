import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import type { GrowthTrend, Exercise } from '../../types';

interface GrowthChartProps {
  exercises: Exercise[];
  selectedExerciseId: string;
  onExerciseChange: (id: string) => void;
  trendData: GrowthTrend[];
}

function formatDateLabel(dateStr: string): string {
  const date = new Date(dateStr + 'T00:00:00');
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export default function GrowthChart({
  exercises,
  selectedExerciseId,
  onExerciseChange,
  trendData,
}: GrowthChartProps) {
  const chartData = trendData.map((point) => ({
    date: formatDateLabel(point.date),
    weight: point.weight_kg,
  }));

  return (
    <div
      data-testid="growth-chart-section"
      className="bg-zinc-800 rounded-xl p-4 flex flex-col gap-4"
    >
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h3 className="text-sm font-semibold text-zinc-400 uppercase tracking-wider">
          Growth Trend
        </h3>

        <select
          data-testid="chart-exercise-select"
          value={selectedExerciseId}
          onChange={(e) => onExerciseChange(e.target.value)}
          className="bg-zinc-700 text-zinc-100 text-sm rounded-lg px-3 py-2 min-h-[44px] border border-zinc-600 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          aria-label="Select exercise for chart"
        >
          {exercises.map((ex) => (
            <option key={ex.id} value={ex.id}>
              {ex.name}
            </option>
          ))}
        </select>
      </div>

      <div data-testid="growth-chart" className="h-52">
        {chartData.length === 0 ? (
          <div className="flex items-center justify-center h-full">
            <p className="text-sm text-zinc-500">No trend data available</p>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={chartData}
              margin={{ top: 4, right: 8, left: -16, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#3f3f46" />
              <XAxis
                dataKey="date"
                tick={{ fill: '#a1a1aa', fontSize: 11 }}
                axisLine={{ stroke: '#52525b' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: '#a1a1aa', fontSize: 11 }}
                axisLine={{ stroke: '#52525b' }}
                tickLine={false}
                unit=" kg"
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#27272a',
                  border: '1px solid #3f3f46',
                  borderRadius: '8px',
                  color: '#f4f4f5',
                  fontSize: '12px',
                }}
                formatter={(value: number) => [`${value} kg`, 'Max Weight']}
              />
              <Line
                type="monotone"
                dataKey="weight"
                stroke="#3b82f6"
                strokeWidth={2}
                dot={{ fill: '#3b82f6', r: 4, strokeWidth: 0 }}
                activeDot={{ r: 6, fill: '#60a5fa' }}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
