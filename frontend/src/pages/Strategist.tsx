import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Sparkles, ChevronRight, AlertTriangle, Info, TrendingUp } from 'lucide-react';
import Header from '../components/layout/Header';
import type { Recommendation } from '../types';

const PRIORITY_CONFIG = {
  high:   { color: 'text-brand-red',    bg: 'bg-brand-red/10 border-brand-red/20',       icon: AlertTriangle, label: 'High Priority' },
  medium: { color: 'text-brand-yellow', bg: 'bg-brand-yellow/10 border-brand-yellow/20', icon: Info,          label: 'Medium Priority' },
  low:    { color: 'text-brand-blue',   bg: 'bg-brand-blue/10 border-brand-blue/20',      icon: TrendingUp,    label: 'Low Priority' },
};

const AGENT_COLORS: Record<string, string> = {
  'Bidding & Budget': 'bg-brand-orange/20 text-brand-orange',
  'Creative Analyst': 'bg-brand-green/20 text-brand-green',
  'Audience Analyst': 'bg-brand-purple/20 text-brand-purple',
};

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function firstOfMonthISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}
function fmtDateLabel(iso: string) {
  return new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function Strategist() {
  const location = useLocation();
  const [since, setSince] = useState<string>((location.state as any)?.since || firstOfMonthISO());
  const [until, setUntil] = useState<string>((location.state as any)?.until || todayISO());
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [status, setStatus] = useState<string>('');
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);

  const runAnalysis = async () => {
    setRecommendations([]);
    setDone(false);
    setRunning(true);
    setStatus('Connecting…');

    try {
      const res = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId: 'cheeky-denver', since, until }),
      });

      if (!res.body) throw new Error('No response body');

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done: streamDone, value } = await reader.read();
        if (streamDone) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.startsWith('event: ')) continue;
          if (!line.startsWith('data: ')) continue;
          const raw = line.slice(6).trim();
          if (!raw) continue;

          try {
            const payload = JSON.parse(raw);
            if (payload.message) setStatus(payload.message);
            if (payload.id) setRecommendations(prev => [...prev, payload as Recommendation]);
            if (payload.total !== undefined) {
              setDone(true);
              setStatus(`Analysis complete — ${payload.total} recommendations`);
            }
            if (payload.error) setStatus(`Error: ${payload.message}`);
          } catch {}
        }
      }
    } catch (err) {
      setStatus('Connection error. Is the backend running?');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="flex flex-col h-screen">
      <Header breadcrumb={['Cheeky Denver']} />
      <div className="flex-1 overflow-y-auto p-8 ml-[200px]">
        <div className="flex items-start justify-between mb-6">
          <div>
            <h1 className="text-2xl font-semibold text-text-primary">Strategist</h1>
            <p className="text-text-secondary text-sm mt-0.5">AI-powered recommendations from your ad data</p>
          </div>
        </div>

        {/* Toolbar */}
        <div className="flex items-center gap-3 mb-6 flex-wrap">
          {/* Date range */}
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={since}
              max={until}
              onChange={e => setSince(e.target.value)}
              disabled={running}
              style={{ colorScheme: 'dark' }}
              className="bg-dark-card border border-dark-border rounded-md px-3 py-1.5 text-text-primary text-sm outline-none focus:border-brand-green transition-colors disabled:opacity-50"
            />
            <ChevronRight size={13} className="text-text-muted" />
            <input
              type="date"
              value={until}
              min={since}
              onChange={e => setUntil(e.target.value)}
              disabled={running}
              style={{ colorScheme: 'dark' }}
              className="bg-dark-card border border-dark-border rounded-md px-3 py-1.5 text-text-primary text-sm outline-none focus:border-brand-green transition-colors disabled:opacity-50"
            />
          </div>

          <div className="w-px h-5 bg-dark-border" />

          <button
            onClick={runAnalysis}
            disabled={running}
            className="flex items-center gap-2 px-5 py-2 bg-brand-green text-dark-bg rounded-md text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            <Sparkles size={15} />
            {running ? 'Analyzing…' : 'Run Analysis'}
          </button>

          {done && (
            <span className="text-text-muted text-xs">
              {fmtDateLabel(since)} – {fmtDateLabel(until)}
            </span>
          )}
        </div>

        {/* Status */}
        {(running || done) && (
          <div className="mb-4 flex items-center gap-2 text-text-secondary text-sm">
            {running && <div className="w-2 h-2 rounded-full bg-brand-green animate-pulse" />}
            {done && <div className="w-2 h-2 rounded-full bg-brand-green" />}
            {status}
          </div>
        )}

        {/* Agent pills while loading */}
        {running && recommendations.length === 0 && (
          <div className="flex items-center gap-3 mb-6">
            {['Creative Analyst', 'Bidding & Budget', 'Audience Analyst'].map(agent => (
              <div key={agent} className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-dark-card border border-dark-border text-text-secondary text-xs animate-pulse">
                <div className="w-1.5 h-1.5 rounded-full bg-brand-green" />
                {agent}
              </div>
            ))}
          </div>
        )}

        {/* Recommendations */}
        {recommendations.length > 0 && (
          <div className="max-w-3xl space-y-3">
            {recommendations.map((rec) => {
              const cfg = PRIORITY_CONFIG[rec.priority];
              const Icon = cfg.icon;
              return (
                <div key={rec.id} className={`border rounded-lg p-5 ${cfg.bg}`}>
                  <div className="flex items-start gap-3">
                    <Icon size={16} className={`${cfg.color} mt-0.5 shrink-0`} />
                    <div className="flex-1">
                      <div className="flex items-center gap-2 flex-wrap mb-1.5">
                        <h3 className="text-text-primary font-medium text-sm">{rec.title}</h3>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${AGENT_COLORS[rec.agent] || 'bg-dark-hover text-text-secondary'}`}>
                          {rec.agent}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${cfg.color} bg-current/10`}>
                          {cfg.label}
                        </span>
                      </div>
                      <p className="text-text-secondary text-sm leading-relaxed mb-3">{rec.rationale}</p>
                      <div className="space-y-1.5">
                        <div className="flex items-start gap-2">
                          <ChevronRight size={13} className="text-text-muted mt-0.5 shrink-0" />
                          <p className="text-text-secondary text-xs"><span className="text-text-primary font-medium">Action:</span> {rec.action}</p>
                        </div>
                        <div className="flex items-start gap-2">
                          <ChevronRight size={13} className="text-brand-green mt-0.5 shrink-0" />
                          <p className="text-text-secondary text-xs"><span className="text-brand-green font-medium">Impact:</span> {rec.impact}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Empty state */}
        {!running && !done && (
          <div className="max-w-3xl mt-12 text-center">
            <Sparkles size={40} className="text-text-muted mx-auto mb-4" />
            <p className="text-text-secondary text-sm">
              Select a date range and click <strong className="text-text-primary">Run Analysis</strong> to get AI-powered recommendations from your Meta Ads data.
            </p>
            <p className="text-text-muted text-xs mt-2">
              Powered by Claude — Creative, Bidding & Budget, and Audience analysts run in parallel using your real ad data.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
