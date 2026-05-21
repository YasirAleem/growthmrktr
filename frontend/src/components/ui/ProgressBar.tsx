interface ProgressBarProps {
  value: number; // 0-100
  max?: number;
  idealMarker?: number; // 0-100 position for ideal marker
  color?: 'green' | 'red' | 'yellow';
}

export default function ProgressBar({ value, idealMarker, color = 'green' }: ProgressBarProps) {
  const pct = Math.min(100, Math.max(0, value));
  const colorClass = color === 'green' ? 'bg-brand-green' : color === 'red' ? 'bg-brand-red' : 'bg-brand-yellow';

  return (
    <div className="relative w-full h-2 bg-dark-bg rounded-full overflow-visible">
      <div
        className={`h-full rounded-full transition-all duration-500 ${colorClass}`}
        style={{ width: `${pct}%` }}
      />
      {idealMarker !== undefined && (
        <div
          className="absolute top-1/2 -translate-y-1/2 w-0.5 h-4 bg-text-secondary opacity-60"
          style={{ left: `${idealMarker}%` }}
        />
      )}
    </div>
  );
}
