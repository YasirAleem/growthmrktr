interface BadgeProps {
  status: 'Overpacing' | 'Underpacing' | 'On Track' | 'Connected' | 'Disconnected';
  className?: string;
}

const STYLES: Record<string, string> = {
  Overpacing: 'bg-brand-red/20 text-brand-red border-brand-red/30',
  Underpacing: 'bg-brand-yellow/20 text-brand-yellow border-brand-yellow/30',
  'On Track': 'bg-brand-green/20 text-brand-green border-brand-green/30',
  Connected: 'bg-brand-green/20 text-brand-green border-brand-green/30',
  Disconnected: 'bg-text-muted/20 text-text-secondary border-dark-border',
};

const DOTS: Record<string, string> = {
  Overpacing: 'bg-brand-red',
  Underpacing: 'bg-brand-yellow',
  'On Track': 'bg-brand-green',
  Connected: 'bg-brand-green',
  Disconnected: 'bg-text-muted',
};

export default function Badge({ status, className = '' }: BadgeProps) {
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${STYLES[status]} ${className}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${DOTS[status]}`} />
      {status}
    </span>
  );
}
