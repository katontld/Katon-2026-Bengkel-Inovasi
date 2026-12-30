import React from 'react';
import { ChartLineUp, Database, Flask, Thermometer } from '@phosphor-icons/react';

interface Props {
  totalCount: number;
  avgVitC?: number;
  avgTemp?: number;
  avgHum?: number;
  mape?: number;
}

export const StatsOverview: React.FC<Props> = ({
  totalCount,
  avgVitC = 24.6,
  avgTemp = 27.5,
  avgHum = 67,
  mape = 14.72,
}) => {
  return (
    <div className="stats-overview-grid">
      <div className="stat-card">
        <div className="stat-icon-wrap" style={{ background: 'rgba(52, 211, 153, 0.15)', color: '#34d399' }}>
          <Database size={20} weight="duotone" />
        </div>
        <div className="stat-content">
          <div className="stat-label">Total Sampel</div>
          <div className="stat-val mono">{totalCount || 77} <span className="stat-unit">buah</span></div>
        </div>
      </div>

      <div className="stat-card">
        <div className="stat-icon-wrap" style={{ background: 'rgba(244, 162, 97, 0.15)', color: '#f4a261' }}>
          <Flask size={20} weight="duotone" />
        </div>
        <div className="stat-content">
          <div className="stat-label">Rata-rata Vit C</div>
          <div className="stat-val mono">{avgVitC.toFixed(1)} <span className="stat-unit">mg/100g</span></div>
        </div>
      </div>

      <div className="stat-card">
        <div className="stat-icon-wrap" style={{ background: 'rgba(56, 189, 248, 0.15)', color: '#38bdf8' }}>
          <ChartLineUp size={20} weight="duotone" />
        </div>
        <div className="stat-content">
          <div className="stat-label">MAPE Model</div>
          <div className="stat-val mono ok">{mape.toFixed(2)}%</div>
        </div>
      </div>

      <div className="stat-card">
        <div className="stat-icon-wrap" style={{ background: 'rgba(167, 139, 250, 0.15)', color: '#a78bfa' }}>
          <Thermometer size={20} weight="duotone" />
        </div>
        <div className="stat-content">
          <div className="stat-label">Kondisi Uji</div>
          <div className="stat-val mono">{avgTemp.toFixed(1)}°C <span className="stat-unit">/ {avgHum.toFixed(0)}% RH</span></div>
        </div>
      </div>
    </div>
  );
};
