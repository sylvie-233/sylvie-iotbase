'use client';

import { useId } from 'react';
import type { DeviceType } from '@/lib/types';

export const typeAccent: Record<
  DeviceType,
  { color: string; soft: string; label: string; english: string }
> = {
  light: { color: '#f2b455', soft: 'rgba(242,180,85,0.16)', label: '智能电灯', english: 'LIGHT' },
  fan: { color: '#5fd0c3', soft: 'rgba(95,208,195,0.16)', label: '智能风扇', english: 'FAN' },
  ac: { color: '#63b3ff', soft: 'rgba(99,179,255,0.16)', label: '智能空调', english: 'AC' },
  sensor: { color: '#a48cff', soft: 'rgba(164,140,255,0.16)', label: '温湿度传感器', english: 'SENSOR' },
  meter: { color: '#e8b86b', soft: 'rgba(232,184,107,0.16)', label: '智能插座', english: 'METER' },
  smoke: { color: '#ff8f6b', soft: 'rgba(255,143,107,0.16)', label: '烟雾报警器', english: 'SMOKE' },
  door: { color: '#7fd0a8', soft: 'rgba(127,208,168,0.16)', label: '门窗传感器', english: 'DOOR' },
  curtain: { color: '#9aa7ff', soft: 'rgba(154,167,255,0.16)', label: '智能窗帘', english: 'CURTAIN' },
  purifier: { color: '#6fd6e8', soft: 'rgba(111,214,232,0.16)', label: '空气净化器', english: 'PURIFIER' },
  lock: { color: '#d0a8ff', soft: 'rgba(208,168,255,0.16)', label: '智能门锁', english: 'LOCK' },
  generic: { color: '#9fb2c2', soft: 'rgba(159,178,194,0.14)', label: '通用设备', english: 'DEVICE' },
};

export function BrandMark({ size = 30 }: { size?: number }) {
  const cell = Math.round(size * 0.36);
  return (
    <span
      className="relative inline-flex items-center justify-center rounded-[7px] bg-[#101c2b] ring-1 ring-inset ring-white/10"
      style={{ width: size, height: size }}
    >
      <span
        className="grid"
        style={{ gridTemplateColumns: `repeat(2, ${cell}px)`, gap: Math.round(cell * 0.22) }}
      >
        <span
          className="rounded-[2px] bg-white/25"
          style={{ width: cell, height: cell }}
        />
        <span
          className="rounded-[2px] bg-lamp"
          style={{ width: cell, height: cell, boxShadow: '0 0 8px rgba(242,180,85,0.7)' }}
        />
        <span className="rounded-[2px] bg-white/25" style={{ width: cell, height: cell }} />
        <span
          className="rounded-[2px] bg-white/10"
          style={{ width: cell, height: cell }}
        />
      </span>
    </span>
  );
}

function BulbArt({ state }: { state: Record<string, unknown> }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const power = Boolean(state.power);
  const brightness = Number(state.brightness ?? 0);
  const intensity = power ? Math.max(0.2, brightness / 100) : 0;

  return (
    <svg viewBox="0 0 120 120" className="h-full w-full" aria-hidden>
      <defs>
        <radialGradient id={`${uid}-glow`}>
          <stop offset="0%" stopColor="#ffd79a" stopOpacity={0.85} />
          <stop offset="45%" stopColor="#f2b455" stopOpacity={0.32} />
          <stop offset="100%" stopColor="#f2b455" stopOpacity={0} />
        </radialGradient>
        <filter id={`${uid}-blur`} x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
      </defs>

      <circle
        cx="60"
        cy="48"
        r="46"
        fill={`url(#${uid}-glow)`}
        filter={`url(#${uid}-blur)`}
        className={`bulb-glow ${power ? 'is-on' : ''}`}
        style={{ opacity: intensity }}
      />

      <path
        d="M60 22c-12.7 0-23 10.1-23 22.6 0 8.2 4 13.8 8.4 18.2 3 3 4.6 6.4 5.1 10.2h19c.5-3.8 2.1-7.2 5.1-10.2C79 58.4 83 52.8 83 44.6 83 32.1 72.7 22 60 22Z"
        fill={`rgba(242,180,85,${0.05 + intensity * 0.13})`}
        stroke={power ? 'rgba(255,214,154,0.95)' : 'rgba(159,178,194,0.45)'}
        strokeWidth="2.4"
        style={{ transition: 'stroke 600ms ease, fill 600ms ease' }}
      />
      <path
        d="M54 48c0-3.3 2.7-6 6-6s6 2.7 6 6v10c0 3.3-2.7 6-6 6s-6-2.7-6-6V48Z"
        fill="none"
        stroke={power ? '#ffd79a' : 'rgba(159,178,194,0.35)'}
        strokeWidth="2"
        style={{ transition: 'stroke 600ms ease' }}
      />
      <path
        d="M55 73h10M56 79h8M57.5 85h5"
        stroke={power ? 'rgba(242,180,85,0.9)' : 'rgba(159,178,194,0.35)'}
        strokeWidth="3"
        strokeLinecap="round"
        style={{ transition: 'stroke 600ms ease' }}
      />
    </svg>
  );
}

function FanArt({ state }: { state: Record<string, unknown> }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const power = Boolean(state.power);
  const speed = Math.min(3, Math.max(1, Number(state.speed ?? 1)));
  const duration = [1.5, 0.95, 0.55][speed - 1];

  return (
    <svg viewBox="0 0 120 120" className="h-full w-full" aria-hidden>
      <defs>
        <linearGradient id={`${uid}-blade`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="rgba(95,208,195,0.85)" />
          <stop offset="100%" stopColor="rgba(95,208,195,0.25)" />
        </linearGradient>
      </defs>
      <circle cx="60" cy="60" r="43" fill="rgba(95,208,195,0.04)" stroke="rgba(159,178,194,0.25)" strokeWidth="2" />
      <circle cx="60" cy="60" r="34" fill="none" stroke="rgba(159,178,194,0.14)" strokeWidth="1.4" />

      <g
        className={power ? 'fan-blades' : 'fan-blades'}
        style={{
          animationDuration: `${duration}s`,
          animationPlayState: power ? 'running' : 'paused',
          transformOrigin: '60px 60px',
          opacity: power ? 1 : 0.38,
          transition: 'opacity 500ms ease',
        }}
      >
        {[0, 120, 240].map((angle) => (
          <path
            key={angle}
            d="M60 58c-9-6-15-19-6-28 11 4 13 17 8 27Z"
            fill={`url(#${uid}-blade)`}
            transform={`rotate(${angle} 60 60)`}
          />
        ))}
      </g>
      <circle cx="60" cy="60" r="7.5" fill="#0e1a26" stroke="rgba(95,208,195,0.8)" strokeWidth="2.2" />
      <circle cx="60" cy="60" r="2.4" fill="rgba(95,208,195,0.9)" />
      {Boolean(state.oscillate) && power && (
        <path
          d="M38 96c8 5 36 5 44 0"
          fill="none"
          stroke="rgba(95,208,195,0.5)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray="3 5"
        />
      )}
    </svg>
  );
}

function AcArt({ state }: { state: Record<string, unknown> }) {
  const power = Boolean(state.power);
  return (
    <svg viewBox="0 0 120 120" className="h-full w-full" aria-hidden>
      <rect x="18" y="34" width="84" height="30" rx="10" fill="rgba(99,179,255,0.07)" stroke={power ? 'rgba(99,179,255,0.85)' : 'rgba(159,178,194,0.35)'} strokeWidth="2.2" style={{ transition: 'stroke 500ms ease' }} />
      <path d="M28 54h64" stroke="rgba(159,178,194,0.3)" strokeWidth="1.6" />
      <path d="M28 59h64" stroke="rgba(159,178,194,0.18)" strokeWidth="1.4" />
      <circle cx="88" cy="44" r="3" fill={power ? '#63b3ff' : 'rgba(159,178,194,0.35)'} style={{ transition: 'fill 500ms ease' }} />
      <path d="M32 44h26" stroke="rgba(99,179,255,0.55)" strokeWidth="2" strokeLinecap="round" />

      <g style={{ opacity: power ? 1 : 0, transition: 'opacity 500ms ease' }}>
        {[0, 1, 2].map((index) => (
          <path
            key={index}
            d={`M${42 + index * 14} 74q -5 9 0 18`}
            fill="none"
            stroke="rgba(99,179,255,0.65)"
            strokeWidth="2.4"
            strokeLinecap="round"
            className="airflow-line"
            style={{ animationDelay: `${index * 0.55}s` }}
          />
        ))}
      </g>
      <path d="M30 96c10 6 50 6 60 0" fill="none" stroke="rgba(159,178,194,0.14)" strokeWidth="1.6" />
    </svg>
  );
}

function SensorArt({ state }: { state: Record<string, unknown> }) {
  const temperature = Number(state.temperature ?? 0);
  const humidity = Number(state.humidity ?? 0);
  const tempRatio = Math.min(1, Math.max(0, (temperature + 10) / 70));
  const humidityRatio = Math.min(1, Math.max(0, humidity / 100));
  const radius = 38;
  const circumference = 2 * Math.PI * radius;

  return (
    <svg viewBox="0 0 120 120" className="h-full w-full" aria-hidden>
      <circle cx="60" cy="60" r={radius} fill="rgba(164,140,255,0.05)" stroke="rgba(159,178,194,0.18)" strokeWidth="5" />
      <circle
        cx="60"
        cy="60"
        r={radius}
        fill="none"
        stroke="rgba(164,140,255,0.85)"
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray={`${circumference * tempRatio} ${circumference}`}
        transform="rotate(-90 60 60)"
        style={{ transition: 'stroke-dasharray 900ms ease' }}
      />
      <circle cx="60" cy="60" r="29" fill="none" stroke="rgba(159,178,194,0.16)" strokeWidth="3" />
      <circle
        cx="60"
        cy="60"
        r="29"
        fill="none"
        stroke="rgba(95,208,195,0.8)"
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray={`${2 * Math.PI * 29 * humidityRatio} ${2 * Math.PI * 29}`}
        transform="rotate(-90 60 60)"
        style={{ transition: 'stroke-dasharray 900ms ease' }}
      />
      <text
        x="60"
        y="58"
        textAnchor="middle"
        fill="#e8eef4"
        style={{ fontFamily: 'var(--font-mono)', fontSize: 17, fontWeight: 600 }}
      >
        {temperature.toFixed(1)}
      </text>
      <text
        x="60"
        y="73"
        textAnchor="middle"
        fill="rgba(159,178,194,0.85)"
        style={{ fontFamily: 'var(--font-mono)', fontSize: 9 }}
      >
        {Math.round(humidity)}%RH
      </text>
    </svg>
  );
}

function GenericArt({ state }: { state: Record<string, unknown> }) {
  const online = Object.keys(state).length > 0;
  return (
    <svg viewBox="0 0 120 120" className="h-full w-full" aria-hidden>
      <rect x="30" y="30" width="60" height="60" rx="14" fill="rgba(159,178,194,0.06)" stroke="rgba(159,178,194,0.4)" strokeWidth="2" />
      <rect x="44" y="44" width="32" height="32" rx="8" fill="rgba(159,178,194,0.1)" stroke="rgba(159,178,194,0.3)" strokeWidth="1.6" />
      {[0, 1, 2].map((index) => (
        <g key={index}>
          <path d={`M${40 + index * 16} 30v-7M${40 + index * 16} 97v-7`} stroke="rgba(159,178,194,0.35)" strokeWidth="2" strokeLinecap="round" />
          <path d={`M30 40h-7M30 56h-7M30 72h-7M97 40h-7M97 56h-7M97 72h-7`} stroke="rgba(159,178,194,0.35)" strokeWidth="2" strokeLinecap="round" />
        </g>
      ))}
      <circle cx="60" cy="60" r="4" fill={online ? '#5fd0c3' : 'rgba(159,178,194,0.4)'} className={online ? 'breath' : ''} />
    </svg>
  );
}

export function DeviceArt({
  type,
  state,
  className,
}: {
  type: DeviceType;
  state: Record<string, unknown>;
  className?: string;
}) {
  return (
    <div className={className}>
      {type === 'light' && <BulbArt state={state} />}
      {type === 'fan' && <FanArt state={state} />}
      {type === 'ac' && <AcArt state={state} />}
      {type === 'sensor' && <SensorArt state={state} />}
      {!['light', 'fan', 'ac', 'sensor'].includes(type) && <GenericArt state={state} />}
    </div>
  );
}
