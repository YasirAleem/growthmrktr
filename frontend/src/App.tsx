import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Sidebar from './components/layout/Sidebar';
import Dashboard from './pages/Dashboard';
import BudgetPacer from './pages/BudgetPacer';
import AdInsights from './pages/AdInsights';
import Integrations from './pages/Integrations';
import Strategist from './pages/Strategist';
import MediaPlanner from './pages/MediaPlanner';
import NoteTaker from './pages/NoteTaker';
import FunnelTracker from './pages/FunnelTracker';
import Placeholder from './pages/Placeholder';

export default function App() {
  return (
    <BrowserRouter>
      <div className="min-h-screen bg-dark-bg text-text-primary">
        <Sidebar />
        <main className="ml-[200px]">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/integrations" element={<Integrations />} />
            <Route path="/budget-pacer" element={<BudgetPacer />} />
            <Route path="/strategist" element={<Strategist />} />
            <Route path="/ad-insights" element={<AdInsights />} />
            <Route path="/media-planner" element={<MediaPlanner />} />
            <Route path="/note-taker" element={<NoteTaker />} />
            <Route path="/funnel-tracker" element={<FunnelTracker />} />
            <Route path="/billing" element={<Placeholder title="Billing" />} />
            <Route path="/shared-links" element={<Placeholder title="Shared Links" />} />
            <Route path="/testing" element={<Placeholder title="Testing" />} />
            <Route path="/reports" element={<Placeholder title="Reports" />} />
            <Route path="/audit-log" element={<Placeholder title="Audit Log" />} />
            <Route path="/learnings" element={<Placeholder title="Learnings" />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}
