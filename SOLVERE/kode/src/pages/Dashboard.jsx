import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { connectMQTT, subscribeTopic } from '../lib/mqtt';
import GaugeCard from '../components/GaugeCard';
import RealtimeChart from '../components/RealtimeChart';
import SensorDataTable from '../components/SensorDataTable';

const READINGS_CACHE_KEY = 'solvere_readings_cache';

function loadCachedReadings() {
  try {
    const cached = JSON.parse(localStorage.getItem(READINGS_CACHE_KEY) || '[]');
    return Array.isArray(cached) ? cached : [];
  } catch {
    return [];
  }
}

function saveCachedReadings(readings) {
  try {
    localStorage.setItem(READINGS_CACHE_KEY, JSON.stringify(readings.slice(0, 200)));
  } catch (error) {
    console.error('Failed to cache readings:', error);
  }
}

export default function Dashboard() {
  const [readings, setReadings] = useState([]);
  const [currentReading, setCurrentReading] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let channel = null;
    let cancelled = false;
    let unsubscribeData = () => {};

    const init = async () => {
      const cachedReadings = loadCachedReadings();

      try {
        const { data: storedReadings, error: readingsError } = await supabase
          .from('readings')
          .select('*')
          .order('timestamp', { ascending: false })
          .limit(200);

        if (readingsError) throw readingsError;

        const data = storedReadings?.length ? storedReadings : cachedReadings;
        setReadings(data);
        setCurrentReading(data[0] ?? null);
        if (storedReadings?.length) saveCachedReadings(storedReadings);
      } catch (error) {
        console.error('Failed to load readings from Supabase:', error);
        setReadings(cachedReadings);
        setCurrentReading(cachedReadings[0] ?? null);
      } finally {
        setLoading(false);
      }

      // Connect MQTT
      try {
        const client = await connectMQTT();
        if (cancelled) return;

        if (client) unsubscribeData = subscribeTopic('solvere/data', (payload) => {
          // Normalisasi field name (firmware lama pakai turb_status)
          const normalized = {
            ...payload,
            timestamp: new Date().toISOString(),
            turbidity_status: payload.turbidity_status ?? payload.turb_status ?? 'normal',
          };
          setCurrentReading(normalized);
          setReadings((prev) => {
            const nextReadings = [normalized, ...prev].slice(0, 200);
            saveCachedReadings(nextReadings);
            return nextReadings;
          });

        });
      } catch {
        // Supabase real-time fallback (v2 API)
        channel = supabase
          .channel('readings-rt')
          .on(
            'postgres_changes',
            { event: 'INSERT', schema: 'public', table: 'readings' },
            (payload) => {
              setCurrentReading(payload.new);
              setReadings((prev) => {
                const nextReadings = [payload.new, ...prev].slice(0, 200);
                saveCachedReadings(nextReadings);
                return nextReadings;
              });
            }
          )
          .subscribe();
      }
    };

    init();

    return () => {
      cancelled = true;
      unsubscribeData();
      if (channel) supabase.removeChannel(channel);
      // MQTT connection is kept alive for other components
    };
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <div className="loading mb-4" />
          <p className="text-text-light">Memuat dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Speedometer Gauges */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <GaugeCard
          sensor="pH"
          value={currentReading?.ph}
          unit="pH"
          min={0}
          max={14}
          color="#0EA5E9"
          decimals={2}
        />
        <GaugeCard
          sensor="TDS"
          value={currentReading?.tds}
          unit="PPM"
          min={0}
          max={1500}
          color="#10B981"
          decimals={0}
        />
        <GaugeCard
          sensor="Turbidity"
          value={currentReading?.turbidity}
          unit="NTU"
          min={0}
          max={3000}
          color="#F59E0B"
          decimals={1}
        />
        <GaugeCard
          sensor="Temperature"
          value={currentReading?.temperature}
          unit="°C"
          min={10}
          max={100}
          color="#EF4444"
          decimals={1}
        />
      </div>

      {/* Sensor Charts — 4 separate panels */}
      <RealtimeChart data={readings} />

      {/* Historical Table */}
      <SensorDataTable data={readings} lastUpdate={currentReading?.timestamp} />
    </div>
  );
}
