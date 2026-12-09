import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard, BookOpen, Plug, ChevronDown,
  Target, BarChart2, Calendar, FileText, TrendingUp,
  Link2, Lightbulb, TestTube, FileBarChart, ClipboardList, Receipt,
} from 'lucide-react';

const NAV_ITEMS = [
  { to: '/', icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/learnings', icon: BookOpen, label: 'Learnings' },
  { to: '/integrations', icon: Plug, label: 'Integrations' },
];

const TOOLS = [
  { to: '/budget-pacer', icon: Target, label: 'Budget Pacer' },
  { to: '/billing', icon: Receipt, label: 'Billing' },
  { to: '/ad-insights', icon: BarChart2, label: 'Ad Performance' },
  { to: '/media-planner', icon: Calendar, label: 'Media Planner' },
  { to: '/note-taker', icon: FileText, label: 'Note Taker' },
  { to: '/funnel-tracker', icon: TrendingUp, label: 'Funnel Tracker' },
  { to: '/shared-links', icon: Link2, label: 'Shared Links' },
  { to: '/strategist', icon: Lightbulb, label: 'Strategist' },
  { to: '/testing', icon: TestTube, label: 'Testing' },
  { to: '/reports', icon: FileBarChart, label: 'Reports' },
  { to: '/audit-log', icon: ClipboardList, label: 'Audit Log' },
];

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors ${
    isActive
      ? 'bg-dark-hover text-text-primary'
      : 'text-text-secondary hover:text-text-primary hover:bg-dark-hover'
  }`;

export default function Sidebar() {
  return (
    <aside className="fixed left-0 top-0 h-screen w-[200px] bg-dark-sidebar border-r border-dark-border flex flex-col z-10">
      {/* Logo */}
      <div className="px-4 py-4 border-b border-dark-border">
        <span className="text-base font-semibold text-text-primary">
          Growth<span className="text-brand-green">MRKTR</span>
        </span>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-0.5">
        {NAV_ITEMS.map(({ to, icon: Icon, label }) => (
          <NavLink key={to} to={to} end className={navLinkClass}>
            <Icon size={15} />
            <span>{label}</span>
          </NavLink>
        ))}

        {/* Client */}
        <div className="pt-4 pb-1 px-3">
          <p className="text-[10px] font-semibold text-text-muted uppercase tracking-widest">Client</p>
        </div>
        <button className="flex items-center gap-2 w-full px-3 py-2 rounded-md text-sm text-text-primary hover:bg-dark-hover transition-colors">
          <span className="w-5 h-5 rounded bg-brand-green/20 flex items-center justify-center text-brand-green text-[10px] font-bold">C</span>
          <span className="flex-1 text-left">Cheeky Denver</span>
          <ChevronDown size={13} className="text-text-secondary" />
        </button>

        {/* Tools */}
        <div className="pt-4 pb-1 px-3">
          <p className="text-[10px] font-semibold text-text-muted uppercase tracking-widest">Tools</p>
        </div>
        {TOOLS.map(({ to, icon: Icon, label }) => (
          <NavLink key={to} to={to} className={navLinkClass}>
            <Icon size={15} />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}
