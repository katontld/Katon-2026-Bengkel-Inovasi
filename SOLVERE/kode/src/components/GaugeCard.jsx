import { useMemo } from 'react';

const CX = 100, CY = 100, R = 80;
const FULL_ARC = `M ${CX - R} ${CY} A ${R} ${R} 0 0 1 ${CX} ${CY - R} A ${R} ${R} 0 0 1 ${CX + R} ${CY}`;

function arcSegment(t1, t2) {
  if (t1 >= t2) return '';
  if (t1 === 0 && t2 === 1) return FULL_ARC;
  const a1 = Math.PI * (1 - t1);
  const a2 = Math.PI * (1 - t2);
  const x1 = +(CX + R * Math.cos(a1)).toFixed(3);
  const y1 = +(CY - R * Math.sin(a1)).toFixed(3);
  const x2 = +(CX + R * Math.cos(a2)).toFixed(3);
  const y2 = +(CY - R * Math.sin(a2)).toFixed(3);
  return `M ${x1} ${y1} A ${R} ${R} 0 0 1 ${x2} ${y2}`;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function toT(value, min, max) {
  return clamp((value - min) / (max - min), 0, 1);
}

export default function GaugeCard({ sensor, value, unit, min = 0, max = 100, color = '#0EA5E9', unavailableText = '--', decimals = 2 }) {
  const zones = useMemo(() => {
    return [{ t1: 0, t2: 1, stroke: color }];
  }, [color]);

  const t = typeof value === 'number' && !isNaN(value) ? toT(value, min, max) : null;

  const needle = useMemo(() => {
    if (t === null) return null;
    const angle = Math.PI * (1 - t);
    const len = R - 22;
    return {
      x: +(CX + len * Math.cos(angle)).toFixed(3),
      y: +(CY - len * Math.sin(angle)).toFixed(3),
    };
  }, [t]);

  return (
    <div className="card flex flex-col items-center py-4 px-3">
      <p className="text-gray-400 text-xs font-semibold uppercase tracking-widest mb-1">{sensor}</p>

      <svg viewBox="0 0 200 115" className="w-full max-w-[210px]">
        {/* Background track */}
        <path d={FULL_ARC} stroke="#1F2937" strokeWidth="14" fill="none" strokeLinecap="butt" />

        {/* Color zones */}
        {zones.map((z, i) => (
          <path
            key={i}
            d={arcSegment(z.t1, z.t2)}
            stroke={z.stroke}
            strokeWidth="14"
            fill="none"
            strokeLinecap="butt"
            opacity="0.88"
          />
        ))}

        {/* Needle */}
        {needle && (
          <>
            <line
              x1={CX} y1={CY}
              x2={needle.x} y2={needle.y}
              stroke="#F9FAFB" strokeWidth="2.5" strokeLinecap="round"
            />
            <circle cx={CX} cy={CY} r="6" fill="#F9FAFB" />
            <circle cx={CX} cy={CY} r="3" fill="#111827" />
          </>
        )}

        {/* Min / Max labels */}
        <text x="14" y="114" textAnchor="middle" fill="#4B5563" fontSize="9">{min}</text>
        <text x="186" y="114" textAnchor="middle" fill="#4B5563" fontSize="9">{max}</text>

      </svg>

      <div className="text-center -mt-1">
        <p className={`${t === null ? 'text-sm' : 'text-2xl'} font-bold text-white font-mono leading-tight min-h-7 flex items-center justify-center`}>
          {typeof value === 'number' && !isNaN(value) ? value.toFixed(decimals) : unavailableText}
        </p>
        <p className="text-xs text-gray-500 mt-0.5">{unit || ' '}</p>
      </div>

      <div className="h-5" />
    </div>
  );
}
