import Header from '../components/layout/Header';
import { LayoutDashboard } from 'lucide-react';

export default function Dashboard() {
  return (
    <div className="flex flex-col h-screen">
      <Header breadcrumb={[]} showActions={false} />
      <div className="flex-1 flex items-center justify-center ml-[200px]">
        <div className="text-center">
          <LayoutDashboard size={48} className="text-text-muted mx-auto mb-4" />
          <h2 className="text-text-primary text-xl font-semibold mb-2">Dashboard</h2>
          <p className="text-text-secondary text-sm">Overview coming soon. Start with Budget Pacer or Strategist.</p>
        </div>
      </div>
    </div>
  );
}
