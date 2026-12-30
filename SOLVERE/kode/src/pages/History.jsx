import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { format, startOfDay, endOfDay, parseISO } from 'date-fns';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { FileText, Trash2 } from 'lucide-react';
import { generateReportPDF, generateDetailedReportPDF } from '../lib/pdfGenerator';
import { formatSensorValue } from '../lib/sensorFormat';

const COLORS = {
  ph: '#0EA5E9',
  tds: '#10B981',
  turbidity: '#F59E0B',
  temperature: '#EF4444',
};

const CHART_SERIES = [
  { key: 'ph', label: 'pH', color: COLORS.ph },
  { key: 'tds', label: 'TDS (PPM)', color: COLORS.tds },
  { key: 'turbidity', label: 'Turbidity (NTU)', color: COLORS.turbidity },
  { key: 'temperature', label: 'Temperature (°C)', color: COLORS.temperature },
];

function ChartLegend({ hiddenSeries, onToggle }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 pb-3 text-sm">
      {CHART_SERIES.map((series) => {
        const hidden = hiddenSeries.has(series.key);
        return (
          <button
            key={series.key}
            type="button"
            onClick={() => onToggle(series.key)}
            className={`inline-flex items-center gap-2 transition-opacity ${hidden ? 'opacity-40' : 'opacity-100'}`}
            aria-pressed={!hidden}
            title={`${hidden ? 'Tampilkan' : 'Sembunyikan'} ${series.label}`}
          >
            <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: series.color }} />
            <span className={hidden ? 'line-through text-gray-500' : 'text-gray-300'}>{series.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function formatChartTooltip(value, name) {
  const seriesName = String(name ?? '');
  if (seriesName === 'pH') return [formatSensorValue('ph', value), seriesName];
  if (seriesName.startsWith('TDS')) return [formatSensorValue('tds', value), seriesName];
  if (seriesName.startsWith('Turbidity')) return [formatSensorValue('turbidity', value), seriesName];
  return [formatSensorValue('temperature', value), seriesName];
}

function formatCombinedAxis(value) {
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) return '';
  return Number.isInteger(numericValue) ? String(numericValue) : numericValue.toFixed(2);
}

export default function History() {
  const [startDate, setStartDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [endDate, setEndDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [reportType, setReportType] = useState('raw');
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [chartType, setChartType] = useState('line');
  const [deleteDate, setDeleteDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [deleting, setDeleting] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [message, setMessage] = useState('');
  const [hiddenSeries, setHiddenSeries] = useState(() => new Set());

  const toggleSeries = (series) => {
    setHiddenSeries((current) => {
      const next = new Set(current);
      if (next.has(series)) next.delete(series);
      else next.add(series);
      return next;
    });
  };

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const start = startOfDay(parseISO(startDate)).toISOString();
        const end = endOfDay(parseISO(endDate)).toISOString();

        if (reportType === 'raw') {
          const { data: readings } = await supabase
            .from('readings')
            .select('*')
            .gte('timestamp', start)
            .lte('timestamp', end)
            .order('timestamp', { ascending: true });

          setData(
            readings?.map((r) => ({
              ...r,
              timeLabel: format(new Date(r.timestamp), 'HH:mm:ss'),
            })) || []
          );
        } else {
          const { data: report } = await supabase.rpc(
            `get_${reportType}_report`,
            {
              start_time: start,
              end_time: end,
            }
          );

          setData(
            report?.map((r) => ({
              ...r,
              timeLabel:
                reportType === 'hourly'
                  ? format(new Date(r.hour), 'HH:00')
                  : format(new Date(r.day || r.month), 'yyyy-MM-dd'),
            })) || []
          );
        }
      } catch (error) {
        console.error('Error fetching report:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [startDate, endDate, reportType, refreshKey]);

  const handleDeleteRow = async (row) => {
    if (!row.id || !window.confirm(`Hapus data pukul ${row.timeLabel}? Tindakan ini tidak dapat dibatalkan.`)) return;

    setDeleting(true);
    setMessage('');
    try {
      const { data: deletedRows, error } = await supabase
        .from('readings')
        .delete()
        .eq('id', row.id)
        .select('id');
      if (error) throw error;
      if (!deletedRows?.length) {
        throw new Error('Data tidak dihapus. Jalankan readings_public_delete_setup.sql di Supabase.');
      }
      setMessage('Data berhasil dihapus.');
      setRefreshKey((value) => value + 1);
    } catch (error) {
      setMessage(`Gagal menghapus data: ${error.message}`);
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteDate = async () => {
    if (!deleteDate || !window.confirm(`Hapus semua data tanggal ${deleteDate}? Tindakan ini tidak dapat dibatalkan.`)) return;

    setDeleting(true);
    setMessage('');
    try {
      const dayStart = startOfDay(parseISO(deleteDate)).toISOString();
      const dayEnd = endOfDay(parseISO(deleteDate)).toISOString();
      const { data: deletedRows, error } = await supabase
        .from('readings')
        .delete()
        .gte('timestamp', dayStart)
        .lte('timestamp', dayEnd)
        .select('id');
      if (error) throw error;
      setMessage(`${deletedRows?.length || 0} data pada tanggal ${deleteDate} berhasil dihapus.`);
      setRefreshKey((value) => value + 1);
    } catch (error) {
      setMessage(`Gagal menghapus data: ${error.message}`);
    } finally {
      setDeleting(false);
    }
  };

  const handleExportPDF = () => {
    if (data.length === 0) {
      alert('No data to export');
      return;
    }

    generateDetailedReportPDF(reportType, startDate, endDate, data);
  };

  const handleExportChartPDF = () => {
    if (data.length === 0) {
      alert('No data to export');
      return;
    }

    const title = 'SOLVERE Water Quality Report';
    const subtitle = `${reportType.charAt(0).toUpperCase() + reportType.slice(1)} Report: ${startDate} to ${endDate}`;
    generateReportPDF('chart-container', `solvere_chart_${reportType}_${format(new Date(), 'yyyy-MM-dd')}.pdf`, title, subtitle);
  };

  const chartData = data.map((item) => ({
    ...item,
    name: item.timeLabel || item.timestamp,
  }));

  return (
    <div className="space-y-6">
      {/* Filters */}
      <div className="card">
        <h3 className="text-lg font-semibold text-text-light mb-4">Report Filters</h3>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-gray-400 text-sm font-medium mb-2">Start Date</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="input-field"
            />
          </div>
          <div>
            <label className="block text-gray-400 text-sm font-medium mb-2">End Date</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="input-field"
            />
          </div>
          <div>
            <label className="block text-gray-400 text-sm font-medium mb-2">Report Type</label>
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value)}
              className="input-field"
            >
              <option value="raw">Raw Data (5 sec)</option>
              <option value="hourly">Hourly Report</option>
              <option value="daily">Daily Report</option>
              <option value="monthly">Monthly Report</option>
            </select>
          </div>
          <div className="flex items-end gap-2 flex-wrap">
            <button onClick={handleExportPDF} className="btn-secondary flex-1 flex items-center justify-center gap-2 min-w-[140px]">
              <FileText size={18} />
              PDF Report
            </button>
            <button onClick={handleExportChartPDF} className="btn-secondary flex-1 flex items-center justify-center gap-2 min-w-[140px]">
              <FileText size={18} />
              PDF Chart
            </button>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <h3 className="text-lg font-semibold text-text-light">Hapus Data Berdasarkan Tanggal</h3>
            <p className="mt-1 text-sm text-gray-400">Pilih tanggal untuk menghapus seluruh data pada hari tersebut.</p>
          </div>
          <div className="flex w-full flex-col gap-2 sm:flex-row md:w-auto">
            <input
              type="date"
              value={deleteDate}
              onChange={(event) => setDeleteDate(event.target.value)}
              className="input-field sm:w-48"
            />
            <button
              type="button"
              onClick={handleDeleteDate}
              disabled={deleting}
              className="btn-danger flex items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Trash2 size={18} />
              Hapus Tanggal
            </button>
          </div>
        </div>
        {message && <p className="mt-4 rounded-md border border-gray-700 bg-bg-dark px-4 py-3 text-sm text-gray-300">{message}</p>}
      </div>

      {/* Tabs */}
      <div className="card">
        <div className="border-b border-gray-700 mb-6">
          <div className="flex gap-4">
            {['line', 'bar'].map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setChartType(type)}
                className="px-4 py-3 border-b-2 capitalize font-medium transition-colors"
                style={{
                  borderColor: chartType === type ? '#0EA5E9' : 'transparent',
                  color: chartType === type ? '#0EA5E9' : '#9CA3AF',
                }}
              >
                {type} Chart
              </button>
            ))}
          </div>
        </div>

        <div id="chart-container" className="h-[460px] bg-bg-card px-2 py-4 flex flex-col">
        <ChartLegend hiddenSeries={hiddenSeries} onToggle={toggleSeries} />
        {loading ? (
          <div className="flex items-center justify-center h-80">
            <div className="loading"></div>
          </div>
        ) : data.length > 0 ? (
          <div className="min-h-0 flex-1">
          <ResponsiveContainer width="100%" height="100%">
            {chartType === 'line' ? (
            <LineChart data={chartData} margin={{ top: 16, right: 24, left: -8, bottom: 12 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
              <XAxis
                dataKey="timeLabel"
                stroke="#9CA3AF"
                style={{ fontSize: '12px' }}
              />
              <YAxis width={52} stroke="#9CA3AF" style={{ fontSize: '12px' }} tickFormatter={formatCombinedAxis} />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'rgba(15, 23, 42, 0.95)',
                  border: '1px solid #374151',
                  borderRadius: '6px',
                  color: '#F1F5F9',
                }}
                formatter={formatChartTooltip}
              />
              {!hiddenSeries.has('ph') && (
              <Line
                type="monotone"
                dataKey={reportType === 'raw' ? 'ph' : 'ph_avg'}
                stroke={COLORS.ph}
                dot={false}
                name="pH"
                strokeWidth={2}
              />
              )}
              {!hiddenSeries.has('tds') && (
              <Line
                type="monotone"
                dataKey={reportType === 'raw' ? 'tds' : 'tds_avg'}
                stroke={COLORS.tds}
                dot={false}
                name="TDS (PPM)"
                strokeWidth={2}
              />
              )}
              {!hiddenSeries.has('turbidity') && (
              <Line
                type="monotone"
                dataKey={reportType === 'raw' ? 'turbidity' : 'turb_avg'}
                stroke={COLORS.turbidity}
                dot={false}
                name="Turbidity (NTU)"
                strokeWidth={2}
              />
              )}
              {!hiddenSeries.has('temperature') && (
              <Line
                type="monotone"
                dataKey={reportType === 'raw' ? 'temperature' : 'temp_avg'}
                stroke={COLORS.temperature}
                dot={false}
                name="Temperature (°C)"
                strokeWidth={2}
              />
              )}
            </LineChart>
            ) : (
            <BarChart data={chartData} margin={{ top: 16, right: 24, left: -8, bottom: 12 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
              <XAxis dataKey="timeLabel" stroke="#9CA3AF" style={{ fontSize: '12px' }} />
              <YAxis width={52} stroke="#9CA3AF" style={{ fontSize: '12px' }} tickFormatter={formatCombinedAxis} />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'rgba(15, 23, 42, 0.95)',
                  border: '1px solid #374151',
                  borderRadius: '6px',
                  color: '#F1F5F9',
                }}
                formatter={formatChartTooltip}
              />
              {!hiddenSeries.has('ph') && <Bar dataKey={reportType === 'raw' ? 'ph' : 'ph_avg'} fill={COLORS.ph} name="pH" />}
              {!hiddenSeries.has('tds') && <Bar dataKey={reportType === 'raw' ? 'tds' : 'tds_avg'} fill={COLORS.tds} name="TDS (PPM)" />}
              {!hiddenSeries.has('turbidity') && <Bar dataKey={reportType === 'raw' ? 'turbidity' : 'turb_avg'} fill={COLORS.turbidity} name="Turbidity (NTU)" />}
              {!hiddenSeries.has('temperature') && <Bar dataKey={reportType === 'raw' ? 'temperature' : 'temp_avg'} fill={COLORS.temperature} name="Temperature (°C)" />}
            </BarChart>
            )}
          </ResponsiveContainer>
          </div>
        ) : (
          <div className="flex items-center justify-center h-80 text-gray-400">
            No data available for the selected date range
          </div>
        )}
        </div>
      </div>

      {/* Data Table */}
      {data.length > 0 && (
        <div className="card overflow-hidden">
          <h3 className="text-lg font-semibold text-text-light mb-4">Report Data</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-700">
                  <th className="px-4 py-3 text-left text-gray-400 font-medium">Time</th>
                  <th className="px-4 py-3 text-right text-gray-400 font-medium">pH</th>
                  <th className="px-4 py-3 text-right text-gray-400 font-medium">TDS (PPM)</th>
                  <th className="px-4 py-3 text-right text-gray-400 font-medium">Turbidity (NTU)</th>
                  <th className="px-4 py-3 text-right text-gray-400 font-medium">Temp (°C)</th>
                  {reportType !== 'raw' && (
                    <>
                      <th className="px-4 py-3 text-right text-gray-400 font-medium">pH Min-Max</th>
                      <th className="px-4 py-3 text-right text-gray-400 font-medium">TDS Min-Max</th>
                    </>
                  )}
                  {reportType === 'raw' && (
                    <th className="w-16 px-4 py-3 text-center text-gray-400 font-medium">Aksi</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {data.slice(0, 50).map((row, idx) => (
                  <tr key={idx} className="border-b border-gray-800 hover:bg-gray-800/20">
                    <td className="px-4 py-3 text-gray-300">{row.timeLabel}</td>
                    <td className="px-4 py-3 text-right text-text-light font-medium">
                      {formatSensorValue('ph', row.ph ?? row.ph_avg)}
                    </td>
                    <td className="px-4 py-3 text-right text-text-light font-medium">
                      {formatSensorValue('tds', row.tds ?? row.tds_avg)}
                    </td>
                    <td className="px-4 py-3 text-right text-text-light font-medium">
                      {formatSensorValue('turbidity', row.turbidity ?? row.turb_avg)}
                    </td>
                    <td className="px-4 py-3 text-right text-text-light font-medium">
                      {formatSensorValue('temperature', row.temperature ?? row.temp_avg)}
                    </td>
                    {reportType !== 'raw' && (
                      <>
                        <td className="px-4 py-3 text-right text-gray-400 text-xs">
                          {formatSensorValue('ph', row.ph_min)}-{formatSensorValue('ph', row.ph_max)}
                        </td>
                        <td className="px-4 py-3 text-right text-gray-400 text-xs">
                          {formatSensorValue('tds', row.tds_min)}-{formatSensorValue('tds', row.tds_max)}
                        </td>
                      </>
                    )}
                    {reportType === 'raw' && (
                      <td className="px-4 py-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleDeleteRow(row)}
                          disabled={deleting}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-danger/15 hover:text-danger disabled:cursor-not-allowed disabled:opacity-50"
                          title="Hapus data"
                          aria-label={`Hapus data pukul ${row.timeLabel}`}
                        >
                          <Trash2 size={17} />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-3 border-t border-gray-700 text-xs text-gray-400">
            Showing {Math.min(50, data.length)} of {data.length} records
          </div>
        </div>
      )}
    </div>
  );
}
