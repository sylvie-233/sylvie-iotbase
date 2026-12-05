'use client';

import { useId } from 'react';
import { motion } from 'motion/react';
import { Minus, Plus } from 'lucide-react';
import clsx from 'clsx';

export function Switch({
  checked,
  onChange,
  disabled,
  size = 'md',
  ariaLabel,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  size?: 'sm' | 'md';
  ariaLabel?: string;
}) {
  const width = size === 'sm' ? 34 : 44;
  const height = size === 'sm' ? 20 : 26;
  const knob = height - 6;
  const offset = width - knob - 3;

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation();
        onChange(!checked);
      }}
      className={clsx(
        'relative shrink-0 rounded-full transition-colors duration-300',
        checked ? 'bg-lamp/90' : 'bg-white/12',
        disabled && 'cursor-not-allowed opacity-40',
      )}
      style={{
        width,
        height,
        boxShadow: checked ? '0 0 16px rgba(242,180,85,0.35)' : undefined,
      }}
    >
      <motion.span
        animate={{ x: checked ? offset : 3 }}
        transition={{ type: 'spring', stiffness: 520, damping: 34 }}
        className={clsx(
          'absolute left-0 top-1/2 block -translate-y-1/2 rounded-full',
          checked ? 'bg-[#221604]' : 'bg-[#d3dee7]',
        )}
        style={{ width: knob, height: knob }}
      />
    </button>
  );
}

export function Slider({
  value,
  min,
  max,
  step = 1,
  onChange,
  accent = '#f2b455',
  disabled,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  accent?: string;
  disabled?: boolean;
}) {
  const pct = max === min ? 0 : Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));

  return (
    <div className={clsx('relative h-8 select-none', disabled && 'opacity-40')}>
      <div className="absolute inset-x-0 top-1/2 h-[5px] -translate-y-1/2 rounded-full bg-white/8">
        <div
          className="h-full rounded-full transition-[width] duration-150"
          style={{
            width: `${pct}%`,
            background: accent,
            boxShadow: `0 0 14px ${accent}55`,
          }}
        />
      </div>
      <div
        className="pointer-events-none absolute top-1/2 h-[18px] w-[18px] -translate-y-1/2 rounded-full border-[3px] border-[#0a111b] bg-white transition-[left] duration-150"
        style={{ left: `calc(${pct}% - 9px)`, boxShadow: `0 2px 10px rgba(0,0,0,0.5)` }}
      />
      <input
        type="range"
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
        aria-label="数值调节"
      />
    </div>
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  className,
  accent = 'rgba(255,255,255,0.10)',
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
  accent?: string;
}) {
  const groupId = useId();
  return (
    <div
      className={clsx(
        'inline-flex items-center gap-0.5 rounded-xl border border-white/8 bg-black/25 p-1',
        className,
      )}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={String(option.value)}
            type="button"
            onClick={() => onChange(option.value)}
            className={clsx(
              'relative h-7 rounded-lg px-3 text-[12px] font-medium transition-colors',
              active ? 'text-mist' : 'text-fog hover:text-mist',
            )}
          >
            {active && (
              <motion.span
                layoutId={`segmented-${groupId}`}
                transition={{ type: 'spring', stiffness: 480, damping: 36 }}
                className="absolute inset-0 rounded-lg border border-white/10"
                style={{ background: accent }}
              />
            )}
            <span className="relative">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Stepper({
  value,
  min,
  max,
  step = 1,
  onChange,
  format,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
}) {
  const clamp = (input: number) => Math.min(max, Math.max(min, Math.round(input * 10) / 10));
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/5 text-fog transition-colors hover:bg-white/10 hover:text-mist disabled:opacity-30"
        disabled={value <= min}
        onClick={() => onChange(clamp(value - step))}
        aria-label="减小"
      >
        <Minus size={15} />
      </button>
      <div className="mono min-w-[72px] text-center text-[24px] font-semibold text-mist">
        {format ? format(value) : value}
      </div>
      <button
        type="button"
        className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/5 text-fog transition-colors hover:bg-white/10 hover:text-mist disabled:opacity-30"
        disabled={value >= max}
        onClick={() => onChange(clamp(value + step))}
        aria-label="增大"
      >
        <Plus size={15} />
      </button>
    </div>
  );
}
