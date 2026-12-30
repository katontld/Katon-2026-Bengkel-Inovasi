import { Activity, Signal, Wifi, WifiOff } from 'lucide-react';

const timeFormatter = new Intl.DateTimeFormat('id-ID', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

const dateTimeFormatter = new Intl.DateTimeFormat('id-ID', {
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
  if (Number.isNaN(date.getTime())) return '--';

  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();
  return isToday ? timeFormatter.format(date) : dateTimeFormatter.format(date);
}

export default function StatusBar({ status, lastUpdate, mqttConnected }) {
  // LWT otomatis publish "offline" ke broker saat ESP32 terputus
  const isOnline = ['online', 'monitoring'].includes(status?.status);
  const wifiRssi = status?.wifi_rssi ?? null;

  return (
    <div className="card">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">

        {/* Device Online/Offline */}
        <div className="flex items-center gap-2.5">
          <span className="relative flex h-3 w-3">
            {isOnline && (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-60" />
            )}
            <span className={`relative inline-flex rounded-full h-3 w-3 ${isOnline ? 'bg-green-400' : 'bg-red-500'}`} />
          </span>
          <div>
            <p className="text-[10px] text-gray-500 leading-none mb-0.5">Perangkat</p>
            <p className={`text-sm font-bold leading-none ${isOnline ? 'text-green-400' : 'text-red-400'}`}>
              {isOnline ? 'ONLINE' : 'OFFLINE'}
            </p>
          </div>
        </div>

        <div className="h-8 w-px bg-gray-700 hidden sm:block" />

        {/* MQTT Connection */}
        <div className="flex items-center gap-2">
          {mqttConnected
            ? <Wifi size={15} className="text-primary flex-shrink-0" />
            : <WifiOff size={15} className="text-warning flex-shrink-0" />
          }
          <div>
            <p className="text-[10px] text-gray-500 leading-none mb-0.5">MQTT</p>
            <p className={`text-sm font-semibold leading-none ${mqttConnected ? 'text-primary' : 'text-warning'}`}>
              {mqttConnected ? 'Terhubung' : 'Terputus'}
            </p>
          </div>
        </div>

        {/* Last Update */}
        {lastUpdate && (
          <>
            <div className="h-8 w-px bg-gray-700 hidden sm:block" />
            <div className="flex items-center gap-2">
              <Activity size={15} className="text-gray-500 flex-shrink-0" />
              <div>
                <p className="text-[10px] text-gray-500 leading-none mb-0.5">Update Terakhir</p>
                <p className="text-sm font-medium text-text-light leading-none">
                  {formatLastUpdate(lastUpdate)}
                </p>
              </div>
            </div>
          </>
        )}

        {/* WiFi RSSI */}
        {wifiRssi !== null && (
          <>
            <div className="h-8 w-px bg-gray-700 hidden sm:block" />
            <div className="flex items-center gap-2">
              <Signal size={15} className="text-gray-500 flex-shrink-0" />
              <div>
                <p className="text-[10px] text-gray-500 leading-none mb-0.5">WiFi</p>
                <p className="text-sm font-medium text-text-light leading-none">{wifiRssi} dBm</p>
              </div>
            </div>
          </>
        )}

        {/* Uptime (if available) */}
        {status?.uptime_seconds != null && (
          <>
            <div className="h-8 w-px bg-gray-700 hidden lg:block" />
            <div className="hidden lg:block">
              <p className="text-[10px] text-gray-500 leading-none mb-0.5">Uptime</p>
              <p className="text-sm font-medium text-text-light leading-none">
                {(status.uptime_seconds / 3600).toFixed(1)}h
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
