import { Cpu, Timer, Wifi } from 'lucide-react';

const DEVICE_SETTINGS = [
  {
    icon: Timer,
    label: 'Read Interval',
    value: 'Firmware default',
    detail: 'Mengikuti siklus baca ESP32 di hardware.',
  },
  {
    icon: Cpu,
    label: 'Calibration',
    value: 'Website + ESP32',
    detail: 'Nilai kalibrasi dikirim ke device dan disimpan di flash ESP32.',
  },
  {
    icon: Wifi,
    label: 'Data Source',
    value: 'MQTT',
    detail: 'Dashboard membaca data realtime dari firmware.',
  },
];

export default function Settings() {
  return (
    <div className="space-y-6">
      <div className="card">
        <h3 className="text-lg font-semibold text-text-light mb-2">Device Configuration</h3>
        <p className="text-gray-400 text-sm">
          Interval baca mengikuti konfigurasi firmware ESP32.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {DEVICE_SETTINGS.map((item) => {
          const Icon = item.icon;

          return (
            <div key={item.label} className="card">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center">
                  <Icon size={20} className="text-primary" />
                </div>
                <div>
                  <p className="text-gray-400 text-xs uppercase tracking-wider">{item.label}</p>
                  <p className="text-text-light font-semibold">{item.value}</p>
                </div>
              </div>
              <p className="text-gray-500 text-sm">{item.detail}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
