import { Bell, LogOut, Download, Share2, ChevronRight } from 'lucide-react';

interface HeaderProps {
  breadcrumb?: string[];
  showActions?: boolean;
}

export default function Header({ breadcrumb = [], showActions = true }: HeaderProps) {
  return (
    <header className="h-12 border-b border-dark-border flex items-center justify-between px-6 bg-dark-bg">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-sm">
        <span className="font-semibold text-text-primary">
          Growth<span className="text-brand-green">MRKTR</span>
        </span>
        {breadcrumb.map((crumb, i) => (
          <span key={i} className="flex items-center gap-2 text-text-secondary">
            <ChevronRight size={14} />
            <span>{crumb}</span>
          </span>
        ))}
      </div>

      {/* Actions */}
      {showActions && (
        <div className="flex items-center gap-2">
          <button className="flex items-center gap-2 px-3 py-1.5 rounded-md border border-dark-border text-text-secondary hover:text-text-primary hover:border-text-secondary transition-colors text-sm">
            <Download size={14} />
            Export
            <ChevronRight size={12} className="rotate-90" />
          </button>
          <button className="flex items-center gap-2 px-3 py-1.5 rounded-md border border-dark-border text-text-secondary hover:text-text-primary hover:border-text-secondary transition-colors text-sm">
            <Share2 size={14} />
            Share
          </button>
          <button className="p-1.5 rounded-md text-text-secondary hover:text-text-primary hover:bg-dark-hover transition-colors">
            <Bell size={16} />
          </button>
          <button className="p-1.5 rounded-md text-text-secondary hover:text-text-primary hover:bg-dark-hover transition-colors">
            <LogOut size={16} />
          </button>
        </div>
      )}
    </header>
  );
}
