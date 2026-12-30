import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { format } from 'date-fns';
import { formatSensorValue } from '../lib/sensorFormat';

const SENSORS = [
  { key: 'ph',          label: 'pH',          unit: '',    color: '#0EA5E9' },
  { key: 'tds',         label: 'TDS',         unit: 'PPM', color: '#10B981' },
  { key: 'turbidity',   label: 'Turbidity',   unit: 'NTU', color: '#F59E0B' },
  { key: 'temperature', label: 'Temperature', unit: '°C',  color: '#EF4444' },
];

export default function RealtimeChart({ data = [] }) {
  const chartData = [...data]
    .reverse()
    .slice(-50)
    .map((r, i) => ({
      ...r,
      _idx:       i,
      time:       format(new Date(r.timestamp), 'HH:mm'),
      timeDetail: format(new Date(r.timestamp), 'HH:mm:ss'),
    }));

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {SENSORS.map((sensor) => {
        return (
          <div key={sensor.key} className="card p-4">
            <h4 className="text-sm font-semibold mb-3" style={{ color: sensor.color }}>
              {sensor.label}
              {sensor.unit && <span className="text-gray-500 font-normal ml-1">({sensor.unit})</span>}
            </h4>

            <ResponsiveContainer width="100%" height={150}>
              <LineChart data={chartData} margin={{ top: 4, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1F2937" />
                <XAxis
                  dataKey="_idx"
                  type="number"
                  domain={[0, 49]}
                  tickCount={6}
                  stroke="#374151"
                  tick={{ fill: '#6B7280', fontSize: 10 }}
                  tickFormatter={(idx) => chartData[idx]?.time ?? ''}
                />
                <YAxis
                  stroke="#6B7280"
                  tick={{ fill: '#CBD5E1', fontSize: 10 }}
                  tickLine={{ stroke: '#6B7280' }}
                  axisLine={{ stroke: '#4B5563' }}
                  width={48}
                  tickFormatter={(value) => formatSensorValue(sensor.key, value, '')}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    border: '1px solid #374151',
                    borderRadius: '6px',
                    fontSize: '12px',
                    padding: '6px 10px',
                  }}
                  labelStyle={{ color: '#9CA3AF', marginBottom: 2 }}
                  itemStyle={{ color: sensor.color }}
                  formatter={(value) => [
                    `${formatSensorValue(sensor.key, value)}${sensor.unit ? ` ${sensor.unit}` : ''}`,
                    sensor.label,
                  ]}
                  labelFormatter={(_, payload) => payload?.[0]?.payload?.timeDetail ?? ''}
                />
                <Line
                  type="monotone"
                  dataKey={sensor.key}
                  stroke={sensor.color}
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4, strokeWidth: 0, fill: sensor.color }}
                  isAnimationActive={false}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        );
      })}
    </div>
  );
}
