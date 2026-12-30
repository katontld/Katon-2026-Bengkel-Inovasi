import { useState, useEffect, useRef } from 'react';
import { supabase } from '../lib/supabase';
import {
  requestSensorReading,
  saveCalibrationToDevice,
  setCalibrationMode,
  connectMQTT,
} from '../lib/mqtt';
import { AlertCircle, CheckCircle, Plus, Trash2, Zap } from 'lucide-react';

const SENSORS = ['ph', 'tds', 'turbidity'];
const FIRMWARE_CALIBRATIONS = {
  ph: [
    { id: 'ph-1', sensor: 'ph', point_index: 1, ref_value: 6.86, voltage: 2.607, label: 'Larutan pH Titik 1' },
    { id: 'ph-2', sensor: 'ph', point_index: 2, ref_value: 4.01, voltage: 3.0157, label: 'Larutan pH Titik 2' },
  ],
  tds: [
    { id: 'tds-1', sensor: 'tds', point_index: 1, ref_value: 500, voltage: 0.3115, label: 'Larutan TDS Titik 1' },
    { id: 'tds-2', sensor: 'tds', point_index: 2, ref_value: 1000, voltage: 0.4238, label: 'Larutan TDS Titik 2' },
  ],
  turbidity: [
    { id: 'turbidity-0', sensor: 'turbidity', point_index: 0, ref_value: 0, voltage: 0, label: 'Aquades / Air Jernih 0 NTU' },
  ],
};
const DEFAULT_CALIBRATIONS = {
  ph: FIRMWARE_CALIBRATIONS.ph,
  tds: FIRMWARE_CALIBRATIONS.tds,
  turbidity: FIRMWARE_CALIBRATIONS.turbidity,
};

function normalizeCalibrations(data) {
  return Object.fromEntries(
    SENSORS.map((sensor) => {
      const records = (data?.filter((c) => c.sensor === sensor) || []).filter((cal) =>
        !(sensor === 'turbidity' && Number(cal.point_index) === 1 &&
          Number(cal.ref_value) === 10 && String(cal.label || '').includes('10 NTU'))
      );
      const defaults = FIRMWARE_CALIBRATIONS[sensor].map((expected) => {
        const existing = records.find((cal) => Number(cal.point_index) === expected.point_index);
        return {
          ...expected,
          ...(existing || {}),
          label: expected.label,
          point_index: expected.point_index,
        };
      });

      const additional = records
        .filter((cal) => !defaults.some((item) => item.point_index === Number(cal.point_index)))
        .map((cal) => ({ ...cal, point_index: Number(cal.point_index) }));
      const normalized = [...defaults, ...additional]
        .sort((a, b) => a.point_index - b.point_index);

      return [sensor, normalized];
    })
  );
}

function calibrationKey(sensor, pointIndex) {
  return `${sensor}-${pointIndex}`;
}

function getSensorInstructions(sensor) {
  if (sensor === 'ph') return 'Gunakan 2-6 larutan. Isi nilai sesuai pH meter, lalu ambil tegangan probe pada setiap titik.';
  if (sensor === 'tds') return 'Gunakan 2-6 sampel. Isi PPM sesuai TDS meter, lalu ambil tegangan probe pada setiap titik.';
  return 'Aquades/air jernih 0 NTU sudah cukup untuk kalibrasi. Titik larutan NTU lain dapat ditambahkan bila tersedia.';
}

function getSlopeText(sensor, points) {
  const validPoints = (points || []).filter((point) =>
    point.voltage !== null && point.voltage !== '' && point.ref_value !== '' &&
    Number.isFinite(Number(point.voltage)) && Number.isFinite(Number(point.ref_value))
  );
  if (validPoints.length < 2) return 'Menunggu minimal dua titik tersimpan';

  const uniqueVoltages = new Set(validPoints.map((point) => Number(point.voltage).toFixed(3)));
  if (uniqueVoltages.size < validPoints.length) return 'Ada tegangan titik yang terlalu berdekatan';
  if (sensor === 'turbidity') {
    const sortedVoltages = validPoints.map((point) => Number(point.voltage)).sort((a, b) => a - b);
    const hasClosePoints = sortedVoltages.some((voltage, index) =>
      index > 0 && voltage - sortedVoltages[index - 1] < 0.01
    );
    if (hasClosePoints) return 'Selisih tegangan <0,0100 V; firmware memakai kalibrasi aquades saja';
  }
  return `Interpolasi antar ${validPoints.length} titik aktif`;
}

export default function Calibration() {
  const [calibrations, setCalibrations] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('info');
  const [readingVoltages, setReadingVoltages] = useState({});
  const [readingTemperatures, setReadingTemperatures] = useState({});
  const [readingState, setReadingState] = useState({});
  const [mqttConnected, setMqttConnected] = useState(false);
  const calibrationModeRef = useRef(false);

  async function setupMQTT() {
    try {
      const client = await connectMQTT();
      if (client) {
        setMqttConnected(true);
      } else {
        setMqttConnected(false);
      }
    } catch {
      setMqttConnected(false);
    }
  }

  async function fetchCalibrations() {
    try {
      const { data, error } = await supabase
        .from('calibration')
        .select('*')
        .order('sensor', { ascending: true })
        .order('point_index', { ascending: true });

      if (error) throw error;

      setCalibrations(normalizeCalibrations(data));

    } catch {
      setCalibrations(DEFAULT_CALIBRATIONS);
      showMessage('Database cloud tidak tersambung. Menggunakan default firmware.', 'info');
    } finally {
      setLoading(false);
    }
  }

  function showMessage(text, type = 'info') {
    setMessage(text);
    setMessageType(type);
    if (type === 'success') {
      setTimeout(() => setMessage(''), 3000);
    }
  }

  useEffect(() => {
    // Initial cloud/device synchronization is intentionally started on mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchCalibrations();
    setupMQTT();

    return () => {
      if (calibrationModeRef.current) {
        setCalibrationMode('cancel', { reason: 'Halaman kalibrasi ditutup' }).catch(() => {});
        calibrationModeRef.current = false;
      }
    };
    // The setup functions are mount-only; reconnects are handled by the MQTT client.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleReadSensor = async (sensor, pointIndex) => {
    const key = calibrationKey(sensor, pointIndex);
    setReadingState((prev) => ({ ...prev, [key]: 'reading' }));
    try {
      await setCalibrationMode('start', { sensor, point_index: pointIndex });
      calibrationModeRef.current = true;
      const response = await requestSensorReading(sensor, 15000);

      if (response?.status === 'error') {
        throw new Error(response.message || 'ESP32 menolak pembacaan kalibrasi');
      }
      if ((sensor === 'ph' || sensor === 'tds') && response?.temperature_valid === false) {
        throw new Error('DS18B20 tidak terbaca. Kalibrasi pH/TDS memerlukan suhu yang valid.');
      }

      if (response?.voltage !== undefined && response?.voltage !== null) {
        setReadingVoltages((prev) => ({
          ...prev,
          [key]: response.voltage,
        }));
        if (response.temperature !== undefined && response.temperature !== null) {
          setReadingTemperatures((prev) => ({
            ...prev,
            [key]: response.temperature,
          }));
        }
        showMessage(`Sensor reading received: ${response.voltage.toFixed(4)}V`, 'success');
      } else {
        throw new Error('Invalid response from sensor');
      }
    } catch (error) {
      if (calibrationModeRef.current) {
        await setCalibrationMode('cancel', { reason: error.message }).catch(() => {});
        calibrationModeRef.current = false;
      }
      showMessage(`Error reading sensor: ${error.message}`, 'error');
    } finally {
      setReadingState((prev) => ({ ...prev, [key]: null }));
    }
  };

  const handleSaveCalibration = async (cal, voltage) => {
    const { sensor, point_index: pointIndex, label } = cal;
    const refValue = Number(cal.ref_value);
    const capturedTemperature = readingTemperatures[calibrationKey(sensor, pointIndex)] ??
      cal.calibration_temperature;
    const calibrationTemperature = sensor === 'turbidity'
      ? null
      : Number(capturedTemperature);

    if (voltage === undefined || voltage === null || voltage === '') {
      showMessage('Voltage value is required', 'error');
      return;
    }

    if (cal.ref_value === '' || !Number.isFinite(refValue)) {
      showMessage('Nilai referensi harus berupa angka', 'error');
      return;
    }

    if (sensor === 'ph' && (refValue < 0 || refValue > 14)) {
      showMessage('Nilai referensi pH harus berada di antara 0 dan 14', 'error');
      return;
    }

    if (sensor === 'tds' && refValue < 0) {
      showMessage('Nilai referensi TDS tidak boleh negatif', 'error');
      return;
    }

    if (sensor === 'turbidity' && (
      (pointIndex === 0 && refValue !== 0) ||
      (pointIndex > 0 && (refValue <= 0 || refValue > 3000))
    )) {
      showMessage(
        pointIndex === 0
          ? 'Titik aquades harus bernilai 0 NTU'
          : 'Nilai referensi turbidity harus lebih dari 0 sampai 3000 NTU',
        'error'
      );
      return;
    }

    if ((sensor === 'ph' || sensor === 'tds') && !Number.isFinite(calibrationTemperature)) {
      showMessage('Ambil ulang pembacaan agar suhu DS18B20 tersimpan bersama titik kalibrasi', 'error');
      return;
    }

    setSaving(true);
    let calibrationCompleted = false;
    let databaseUpdated = false;
    let previousCalibration = null;
    try {
      let savedToDevice = false;
      let deviceResponse = null;

      if (!mqttConnected) {
        throw new Error('ESP32 tidak terhubung ke MQTT');
      }

      const updateData = {
        sensor,
        point_index: pointIndex,
        voltage,
        ref_value: refValue,
        label,
        calibration_temperature: calibrationTemperature,
        updated_at: new Date().toISOString(),
      };

      const { data: previousData, error: previousError } = await supabase
        .from('calibration')
        .select('sensor,point_index,voltage,ref_value,label,calibration_temperature,updated_at')
        .eq('sensor', sensor)
        .eq('point_index', pointIndex)
        .maybeSingle();
      if (previousError) throw new Error(`Supabase gagal membaca data lama: ${previousError.message}`);
      previousCalibration = previousData;

      const { error } = await supabase
        .from('calibration')
        .upsert(updateData, { onConflict: 'sensor,point_index' });

      if (error) throw new Error(`Supabase gagal menyimpan: ${error.message}`);
      databaseUpdated = true;

      // Simpan ke ESP32 hanya setelah database berhasil agar status keduanya konsisten.
      deviceResponse = await saveCalibrationToDevice({
        sensor,
        point_index: pointIndex,
        voltage,
        ref_value: refValue,
        temperature: calibrationTemperature,
        timestamp: new Date(updateData.updated_at).getTime(),
      });
      savedToDevice = true;

      setCalibrations((prev) => ({
        ...prev,
        [sensor]: (prev[sensor] || []).map((cal) =>
          cal.point_index === pointIndex
            ? { ...cal, voltage, ref_value: refValue, calibration_temperature: calibrationTemperature }
            : cal
        ),
      }));

      const deviceMessage = `Calibration ${sensor} point ${pointIndex} saved to ESP32 NVS and Supabase.`;
      showMessage(deviceMessage, 'success');
      fetchCalibrations();
      calibrationCompleted = savedToDevice && deviceResponse?.status === 'saved';
    } catch (error) {
      if (databaseUpdated) {
        if (previousCalibration) {
          await supabase.from('calibration').upsert(previousCalibration, {
            onConflict: 'sensor,point_index',
          });
        } else {
          await supabase.from('calibration').delete()
            .eq('sensor', sensor)
            .eq('point_index', pointIndex);
        }
      }
      showMessage(`Error saving calibration: ${error.message}`, 'error');
    } finally {
      if (calibrationModeRef.current) {
        await setCalibrationMode(calibrationCompleted ? 'complete' : 'cancel', {
          sensor,
          point_index: pointIndex,
          reason: calibrationCompleted ? 'ESP32 dan Supabase tersimpan' : 'Penyimpanan gagal',
        }).catch(() => {});
        calibrationModeRef.current = false;
      }
      setSaving(false);
    }
  };

  const handleReferenceChange = (sensor, pointIndex, value) => {
    setCalibrations((prev) => ({
      ...prev,
      [sensor]: (prev[sensor] || []).map((cal) =>
        cal.point_index === pointIndex ? { ...cal, ref_value: value } : cal
      ),
    }));
  };

  const handleAddCalibrationPoint = (sensor) => {
    const points = calibrations[sensor] || [];
    if (points.length >= 6) {
      showMessage('Maksimal 6 titik kalibrasi per sensor', 'error');
      return;
    }

    const usedIndexes = new Set(points.map((point) => Number(point.point_index)));
    const availableIndexes = sensor === 'turbidity' ? [1, 2, 3, 4, 5] : [1, 2, 3, 4, 5, 6];
    const pointIndex = availableIndexes.find((index) => !usedIndexes.has(index));
    const unit = sensor === 'ph' ? 'pH' : sensor === 'tds' ? 'PPM' : 'NTU';
    setCalibrations((prev) => ({
      ...prev,
      [sensor]: [...points, {
        id: `${sensor}-${pointIndex}-new`,
        sensor,
        point_index: pointIndex,
        ref_value: '',
        voltage: null,
        label: `Larutan custom ${unit} titik ${pointIndex}`,
      }].sort((a, b) => a.point_index - b.point_index),
    }));
  };

  const handleDeleteCalibrationPoint = async (cal) => {
    const points = calibrations[cal.sensor] || [];
    const minimumPoints = cal.sensor === 'turbidity' ? 1 : 2;
    if (points.length <= minimumPoints) {
      showMessage(
        cal.sensor === 'turbidity'
          ? 'Titik aquades 0 NTU harus dipertahankan'
          : 'Minimal dua titik kalibrasi harus dipertahankan',
        'error'
      );
      return;
    }

    setSaving(true);
    try {
      if (cal.id && !String(cal.id).endsWith('-new')) {
        if (!mqttConnected) throw new Error('ESP32 tidak terhubung ke MQTT');

        await saveCalibrationToDevice({
          sensor: cal.sensor,
          point_index: cal.point_index,
          delete_point: true,
          timestamp: Date.now(),
        });

        const { error } = await supabase
          .from('calibration')
          .delete()
          .eq('sensor', cal.sensor)
          .eq('point_index', cal.point_index);
        if (error) {
          await saveCalibrationToDevice({
            sensor: cal.sensor,
            point_index: cal.point_index,
            voltage: Number(cal.voltage),
            ref_value: Number(cal.ref_value),
            temperature: Number(cal.calibration_temperature ?? 25),
            timestamp: Date.now(),
          });
          throw new Error(`Supabase gagal menghapus; titik ESP32 dipulihkan: ${error.message}`);
        }
      }

      setCalibrations((prev) => ({
        ...prev,
        [cal.sensor]: (prev[cal.sensor] || []).filter(
          (point) => point.point_index !== cal.point_index
        ),
      }));
      showMessage(`Titik ${cal.point_index} dihapus`, 'success');
    } catch (error) {
      showMessage(`Gagal menghapus titik: ${error.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  return loading ? (
      <div className="flex items-center justify-center h-40">
        <div className="loading" />
      </div>
    ) : (
    <div className="space-y-6">
      {message && (
        <div
          className={`p-4 rounded-lg flex gap-3 border ${
            messageType === 'success'
              ? 'bg-green-500/10 border-green-500/20'
              : messageType === 'error'
              ? 'bg-danger/10 border-danger/20'
              : 'bg-primary/10 border-primary/20'
          }`}
        >
          {messageType === 'success' ? (
            <CheckCircle size={20} className="text-green-400 flex-shrink-0 mt-0.5" />
          ) : messageType === 'error' ? (
            <AlertCircle size={20} className="text-danger flex-shrink-0 mt-0.5" />
          ) : (
            <Zap size={20} className="text-primary flex-shrink-0 mt-0.5" />
          )}
          <p
            className={
              messageType === 'success'
                ? 'text-green-400'
                : messageType === 'error'
                ? 'text-danger'
                : 'text-primary'
            }
          >
            {message}
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {SENSORS.map((sensor) => (
          <div key={sensor} className="card">
            <h3 className="text-xl font-semibold text-text-light mb-6 capitalize">
              {sensor === 'ph' ? 'pH' : sensor === 'tds' ? 'TDS' : 'Turbidity'} Calibration
            </h3>
            <p className="text-gray-400 text-sm mb-4">{getSensorInstructions(sensor)}</p>

            <div className="space-y-6">
              {calibrations[sensor]?.map((cal) => {
                const key = calibrationKey(sensor, cal.point_index);
                const liveVoltage = readingVoltages[key];
                const liveTemperature = readingTemperatures[key];
                return (
                  <div
                    key={cal.id}
                    className="border border-gray-700 rounded-lg p-4 transition-colors"
                  >
                    <div className="flex justify-between items-start mb-3">
                      <div>
                        <p className="text-gray-400 text-sm">Point {cal.point_index}</p>
                        <p className="text-text-light font-medium">{cal.label}</p>
                      </div>
                      <div className="flex items-start gap-3">
                        {((sensor === 'ph' || sensor === 'tds') && cal.point_index > 2 ||
                          (sensor === 'turbidity' && cal.point_index > 0)) && (
                          <button
                            type="button"
                            onClick={() => handleDeleteCalibrationPoint(cal)}
                            disabled={saving}
                            className="p-1.5 text-gray-500 hover:text-danger disabled:opacity-50"
                            title="Hapus titik kalibrasi"
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                        <div className="text-right">
                        <p className="text-gray-400 text-xs">Reference Value</p>
                        <p className="text-primary font-bold">
                          {cal.ref_value} {sensor === 'tds' ? 'PPM' : sensor === 'turbidity' ? 'NTU' : 'pH'}
                        </p>
                        </div>
                      </div>
                    </div>

                    {(sensor === 'ph' || sensor === 'tds' ||
                      (sensor === 'turbidity' && cal.point_index > 0)) && (
                      <label className="block mb-4">
                        <span className="block text-gray-400 text-xs mb-2">
                          Nilai referensi dari {sensor === 'ph' ? 'pH meter' : sensor === 'tds' ? 'TDS meter' : 'larutan/pembanding turbidity'}
                        </span>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min="0"
                            max={sensor === 'ph' ? '14' : sensor === 'turbidity' ? '3000' : undefined}
                            step={sensor === 'ph' ? '0.01' : sensor === 'turbidity' ? '0.1' : '1'}
                            value={cal.ref_value}
                            onChange={(event) => handleReferenceChange(sensor, cal.point_index, event.target.value)}
                            className="w-full rounded border border-gray-700 bg-bg-dark px-3 py-2 text-text-light font-mono focus:border-primary focus:outline-none"
                          />
                          <span className="text-gray-400 text-sm w-12">
                            {sensor === 'ph' ? 'pH' : sensor === 'tds' ? 'PPM' : 'NTU'}
                          </span>
                        </div>
                      </label>
                    )}

                    <div className="bg-bg-dark rounded p-3 mb-4">
                      <p className="text-gray-400 text-xs mb-1">Stored Calibration Voltage</p>
                      <p className="text-text-light font-mono text-lg">
                        {cal.voltage?.toFixed(4) || 'Not set'} V
                      </p>
                      <p className="text-gray-500 text-xs mt-1">Supabase dan ESP32 NVS</p>
                      {sensor !== 'turbidity' && cal.calibration_temperature !== undefined && cal.calibration_temperature !== null && (
                        <p className="text-gray-500 text-xs mt-1">
                          Suhu kalibrasi: {Number(cal.calibration_temperature).toFixed(1)} °C
                        </p>
                      )}
                    </div>

                    <button
                      onClick={() => handleReadSensor(sensor, cal.point_index)}
                      disabled={readingState[key] === 'reading' || !mqttConnected}
                      className={`${readingState[key] === 'reading' ? 'opacity-50 cursor-wait' : ''} btn-outline w-full mb-3`}
                    >
                      {readingState[key] === 'reading' ? 'Reading...' : 'Take Reading'}
                    </button>

                    {liveVoltage !== undefined && liveVoltage !== null && (
                      <div className="bg-primary/10 border border-primary/20 rounded p-3 mb-3">
                        <p className="text-gray-400 text-xs mb-1">Live Reading from Device</p>
                        <p className="text-primary font-mono text-lg">
                          {liveVoltage.toFixed(4)} V
                        </p>
                        {sensor !== 'turbidity' && liveTemperature !== undefined && liveTemperature !== null && (
                          <p className="text-gray-400 text-xs mt-1">
                            Suhu DS18B20: {Number(liveTemperature).toFixed(1)} °C
                          </p>
                        )}
                      </div>
                    )}

                    <button
                      onClick={() => handleSaveCalibration(cal, liveVoltage ?? cal.voltage)}
                      disabled={saving || liveVoltage === undefined || liveVoltage === null}
                      className="btn-primary w-full"
                    >
                      {saving ? 'Saving...' : 'Save Calibration Point'}
                    </button>
                  </div>
                );
              })}

              {calibrations[sensor]?.length < 6 && (
                <button
                  type="button"
                  onClick={() => handleAddCalibrationPoint(sensor)}
                  className="btn-outline w-full flex items-center justify-center gap-2"
                >
                  <Plus size={18} />
                  Tambah Larutan Kalibrasi
                </button>
              )}

              {calibrations[sensor]?.length > 1 && (
                <div className="border-t border-gray-700 pt-4 mt-4">
                  <p className="text-gray-400 text-sm mb-2">Calculated Slope</p>
                  <p className="text-primary font-bold text-lg">
                    {getSlopeText(sensor, calibrations[sensor])}
                  </p>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
    );
}
