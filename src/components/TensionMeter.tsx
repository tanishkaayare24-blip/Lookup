import { motion } from 'framer-motion';
import type { Delivery, TensionEvaluation } from '../types';

interface TensionMeterProps {
  currentEval: TensionEvaluation | null;
  threshold: number;
  timeline: TensionEvaluation[];
  deliveries: Delivery[];
  currentIndex: number;
  alertIndices: Set<number>;
  isAlertActive: boolean;
}

export function TensionMeter({
  currentEval,
  threshold,
  timeline,
  deliveries,
  currentIndex,
  alertIndices,
  isAlertActive,
}: TensionMeterProps) {
  const tension = currentEval?.tension ?? 0;
  const components = currentEval?.components ?? { swing: 0, closeness: 0, stake: 0 };

  // Semi-circle gauge geometry
  const radius = 58;
  const cx = 76;
  const cy = 70;
  const startAngle = -180;
  const endAngle = 0;

  const polarToCartesian = (angleDeg: number) => {
    const rad = (angleDeg * Math.PI) / 180;
    return {
      x: cx + radius * Math.cos(rad),
      y: cy + radius * Math.sin(rad),
    };
  };

  const arcPath = (fromDeg: number, toDeg: number) => {
    const start = polarToCartesian(fromDeg);
    const end = polarToCartesian(toDeg);
    const largeArc = Math.abs(toDeg - fromDeg) > 180 ? 1 : 0;
    return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x} ${end.y}`;
  };

  const valueAngle = startAngle + (Math.min(100, Math.max(0, tension)) / 100) * 180;
  const thrAngle = startAngle + (threshold / 100) * 180;
  const thrInner = {
    x: cx + (radius - 9) * Math.cos((thrAngle * Math.PI) / 180),
    y: cy + (radius - 9) * Math.sin((thrAngle * Math.PI) / 180),
  };
  const thrOuter = {
    x: cx + (radius + 8) * Math.cos((thrAngle * Math.PI) / 180),
    y: cy + (radius + 8) * Math.sin((thrAngle * Math.PI) / 180),
  };

  const gaugeColor = isAlertActive || tension >= threshold
    ? '#C8FF00'
    : tension >= threshold * 0.72
      ? '#FBBF24'
      : '#5EEAD4';

  // Sparkline geometry
  const sparkW = 320;
  const sparkH = 68;
  const padX = 6;
  const padY = 8;
  const totalBalls = Math.max(1, deliveries.length - 1);
  const seenCount = currentIndex >= 0 ? currentIndex + 1 : 0;

  const toX = (i: number) => padX + (i / totalBalls) * (sparkW - padX * 2);
  const toY = (val: number) => sparkH - padY - (val / 100) * (sparkH - padY * 2);

  const points: string[] = [];
  for (let i = 0; i < seenCount; i++) {
    const tVal = timeline[i]?.tension ?? 0;
    points.push(`${toX(i).toFixed(1)},${toY(tVal).toFixed(1)}`);
  }

  const areaPath =
    points.length > 1
      ? `M ${toX(0).toFixed(1)},${sparkH - padY} L ${points.join(' L ')} L ${toX(seenCount - 1).toFixed(1)},${sparkH - padY} Z`
      : '';

  const thrY = toY(threshold);

  return (
    <section
      aria-label="Tension Meter"
      className="rounded-2xl border border-white/10 bg-[#10141E] p-3.5 sm:p-4"
    >
      <div className="flex items-center justify-between gap-3">
        {/* Gauge */}
        <div className="relative flex flex-col items-center shrink-0">
          <svg
            viewBox="0 0 152 84"
            className="w-[144px] h-[80px] overflow-visible"
            role="img"
            aria-label={`Tension score ${Math.round(tension)} out of 100, alert threshold ${threshold}`}
          >
            {/* Background track */}
            <path
              d={arcPath(startAngle, endAngle)}
              fill="none"
              stroke="rgba(255,255,255,0.09)"
              strokeWidth="10"
              strokeLinecap="round"
            />
            {/* Active value arc */}
            {tension > 0.5 && (
              <motion.path
                d={arcPath(startAngle, valueAngle)}
                fill="none"
                stroke={gaugeColor}
                strokeWidth="10"
                strokeLinecap="round"
                initial={false}
                animate={{ stroke: gaugeColor }}
                transition={{ duration: 0.25 }}
              />
            )}
            {/* Threshold tick */}
            <line
              x1={thrInner.x}
              y1={thrInner.y}
              x2={thrOuter.x}
              y2={thrOuter.y}
              stroke="#FFFFFF"
              strokeWidth="2"
              strokeLinecap="round"
              opacity={0.7}
            />
          </svg>
          <div className="-mt-11 text-center">
            <div
              className="font-display text-4xl font-extrabold leading-none tracking-tight transition-colors"
              style={{ color: gaugeColor }}
            >
              {Math.round(tension)}
            </div>
            <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-400 mt-0.5">
              Tension / {threshold}
            </div>
          </div>
        </div>

        {/* Deterministic Breakdown */}
        <div className="flex-1 min-w-0 space-y-2">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
            <span>Signal Breakdown</span>
            <span className="font-mono-num text-slate-300">0–100</span>
          </div>
          {[
            { label: 'Swing', val: components.swing, max: 55, color: '#C8FF00' },
            { label: 'Closeness', val: components.closeness, max: 44, color: '#38BDF8' },
            { label: 'Stake', val: components.stake, max: 35, color: '#F59E0B' },
          ].map((item) => (
            <div key={item.label} className="space-y-0.5">
              <div className="flex justify-between text-[11px]">
                <span className="text-slate-400">{item.label}</span>
                <span className="font-mono-num text-slate-200">{item.val.toFixed(0)}</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/8 overflow-hidden">
                <motion.div
                  className="h-full rounded-full"
                  style={{ backgroundColor: item.color }}
                  animate={{ width: `${Math.min(100, (item.val / item.max) * 100)}%` }}
                  transition={{ duration: 0.2 }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Sparkline over innings */}
      <div className="mt-3 pt-2.5 border-t border-white/8">
        <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
          <span>Innings Tension Timeline</span>
          <span className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-[#C8FF00]" /> LookUp tap
            </span>
            <span className="font-mono-num">Thr {threshold}</span>
          </span>
        </div>

        <svg
          viewBox={`0 0 ${sparkW} ${sparkH}`}
          className="w-full h-[64px] block"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="tensionGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#C8FF00" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#5EEAD4" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Threshold dashed line */}
          <line
            x1={padX}
            y1={thrY}
            x2={sparkW - padX}
            y2={thrY}
            stroke="rgba(255,255,255,0.22)"
            strokeDasharray="3 3"
            strokeWidth="1"
          />

          {/* Area & Line */}
          {areaPath && <path d={areaPath} fill="url(#tensionGrad)" />}
          {points.length > 1 && (
            <polyline
              fill="none"
              stroke="#5EEAD4"
              strokeWidth="1.75"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={points.join(' ')}
            />
          )}

          {/* Alert pins */}
          {Array.from(alertIndices).map((idx) => {
            if (idx > currentIndex) return null;
            const tVal = timeline[idx]?.tension ?? 0;
            return (
              <circle
                key={idx}
                cx={toX(idx)}
                cy={toY(tVal)}
                r="3.4"
                fill="#C8FF00"
                stroke="#07090E"
                strokeWidth="1.2"
              />
            );
          })}

          {/* Current head */}
          {currentIndex >= 0 && (
            <circle
              cx={toX(currentIndex)}
              cy={toY(tension)}
              r="3.5"
              fill={gaugeColor}
            />
          )}
        </svg>
      </div>
    </section>
  );
}
