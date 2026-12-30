import { useState } from 'react';
import { format } from 'date-fns';
import { formatSensorValue } from '../lib/sensorFormat';

const LIMIT_OPTIONS = [25, 50, 100];
const lastUpdateFormatter = new Intl.DateTimeFormat('id-ID', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

function formatLastUpdate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '--' : lastUpdateFormatter.format(date);
}

export default function SensorDataTable({ data = [], lastUpdate }) {
  const [limit, setLimit] = useState(25);

  const displayData = data.slice(0, limit);

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-col gap-3 mb-4 sm:flex-row sm:items-center sm:justify-between">
        <h3 className="text-lg font-semibold text-text-light">Recent Readings</h3>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="text-xs text-gray-400">
            Last update: <span className="font-medium text-gray-200">{lastUpdate ? formatLastUpdate(lastUpdate) : '--'}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-gray-400">Tampilkan:</span>
            <div className="flex gap-1">
              {LIMIT_OPTIONS.map((n) => (
                <button
                  key={n}
                  onClick={() => setLimit(n)}
                  className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                    limit === n
                      ? 'bg-primary text-white'
                      : 'bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-gray-200'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-700">
              <th className="px-4 py-3 text-left text-gray-400 font-medium">Time</th>
              <th className="px-4 py-3 text-right text-gray-400 font-medium">pH</th>
              <th className="px-4 py-3 text-right text-gray-400 font-medium">TDS (PPM)</th>
              <th className="px-4 py-3 text-right text-gray-400 font-medium">Turbidity (NTU)</th>
              <th className="px-4 py-3 text-right text-gray-400 font-medium">Temp (°C)</th>
            </tr>
          </thead>
          <tbody>
            {displayData.length > 0 ? (
              displayData.map((row, idx) => (
                <tr key={idx} className="border-b border-gray-800 hover:bg-gray-800/20 transition-colors">
                  <td className="px-4 py-3 text-gray-300">
                    {format(new Date(row.timestamp), 'HH:mm:ss')}
                  </td>
                  <td className="px-4 py-3 text-right text-text-light font-medium">
                    {formatSensorValue('ph', row.ph)}
                  </td>
                  <td className="px-4 py-3 text-right text-text-light font-medium">
                    {formatSensorValue('tds', row.tds)}
                  </td>
                  <td className="px-4 py-3 text-right text-text-light font-medium">
                    {formatSensorValue('turbidity', row.turbidity)}
                  </td>
                  <td className="px-4 py-3 text-right text-text-light font-medium">
                    {formatSensorValue('temperature', row.temperature)}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-gray-400">
                  No data available
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {displayData.length > 0 && (
        <div className="px-4 py-3 border-t border-gray-700 text-xs text-gray-400">
          Menampilkan {displayData.length} dari {data.length} data
        </div>
      )}
    </div>
  );
}
