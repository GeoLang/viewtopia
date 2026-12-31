const WIDTH = 236;
const HEIGHT = 60;

export function Sparkline({ values, color, label, testId }: { values: number[]; color: string; label: string; testId: string }) {
  if (!values.length) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const path = values
    .map((v, i) => {
      const x = (i / Math.max(values.length - 1, 1)) * WIDTH;
      const y = HEIGHT - ((v - min) / range) * (HEIGHT - 8) - 4;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg
      role="img"
      aria-label={label}
      data-testid={testId}
      width={WIDTH}
      height={HEIGHT}
      style={{ border: '1px solid var(--mantine-color-dark-5)', borderRadius: 6, background: 'var(--mantine-color-dark-8)' }}
    >
      <path d={`${path} L${WIDTH},${HEIGHT} L0,${HEIGHT} Z`} fill={color} fillOpacity={0.15} />
      <path d={path} fill="none" stroke={color} strokeWidth={1.5} />
    </svg>
  );
}
