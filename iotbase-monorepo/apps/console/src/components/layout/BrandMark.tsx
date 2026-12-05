export function BrandMark({ size = 28 }: { size?: number }) {
  const cell = size / 4;
  const dots = [0, 1, 2].flatMap((row) => [0, 1, 2].map((col) => ({ row, col })));
  return (
    <span
      aria-hidden
      className="relative inline-flex shrink-0 items-center justify-center rounded-[4px] bg-ink-800 ring-1 ring-inset ring-white/10"
      style={{ width: size, height: size }}
    >
      <span
        className="grid"
        style={{
          gridTemplateColumns: `repeat(3, ${cell}px)`,
          gap: `${cell * 0.42}px`,
        }}
      >
        {dots.map(({ row, col }) => {
          const active = row === 1 && col === 2;
          return (
            <span
              key={`${row}-${col}`}
              style={{ width: cell, height: cell }}
              className={active ? 'rounded-[1px] bg-teal-500' : 'rounded-[1px] bg-white/25'}
            />
          );
        })}
      </span>
    </span>
  );
}
