import { useState, useEffect, useCallback, useMemo, Fragment } from 'react';
import { RefreshCw, Download, ToggleLeft, ToggleRight, Trash2, ChevronDown, ChevronRight, Calendar, Clock, Link2 } from 'lucide-react';
import Header from '../components/layout/Header';
import { get, post, del } from '../api/client';

// ---- Types ----
interface FunnelSource {
  source: string;
  count: number;
  won: number;
  revenue: number;
}

interface FunnelDailyItem {
  date: string;
  count: number;
}

interface FunnelData {
  client_id: string;
  since: string;
  until: string;
  synced_at: string;
  date_property: string;
  pipeline_id: string | null;
  cumulative_counts: number[];
  current_counts: number[];
  won_count: number;
  total_revenue: number;
  abandoned_count: number;
  unknown_count: number;
  sources: FunnelSource[];
  daily_new_leads: FunnelDailyItem[];
}

// ---- Stage config ----
const STAGES = [
  { name: 'New Lead',     color: '#4ade80' },
  { name: 'Engaged',      color: '#22d3ee' },
  { name: 'Intake Sent',  color: '#a78bfa' },
  { name: 'Consult Sent', color: '#fb923c' },
  { name: 'Deposit Paid', color: '#f472b6' },
  { name: 'Scheduled',    color: '#facc15' },
  { name: 'Won',          color: '#4ade80' },
];

// Default next-step targets (stage i → stage i+1)
const DEFAULT_TARGETS = [0.75, 0.80, 0.80, 0.93, 0.75, 0.97];

// ---- Helpers ----
const clientId = 'cheeky-denver';

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}
function firstOfMonthISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}
function fmtDateLabel(iso: string) {
  const d = new Date(iso + 'T00:00:00Z');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}
function fmtDateTime(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) +
    ' at ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}
function fmt$(n: number) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);
}
function pct(n: number) {
  return (n * 100).toFixed(2) + '%';
}

// ---- Funnel KPI types ----

interface KpiPeriodResult {
  since: string | null;
  until: string | null;
  data: { rates: (number | null)[]; counts: [number, number][] } | null;
}

interface KpiTrendResult {
  baselines: number[];
  targets: number[];
  synced_at: string | null;
  periods: KpiPeriodResult[];
}

interface PeriodState {
  since: string;
  until: string;
}

const STEP_LABELS = [
  { from: 'New Lead',      to: 'Engaged',      color: '#22d3ee' },
  { from: 'Engaged',       to: 'Intake Sent',  color: '#a78bfa' },
  { from: 'Intake Sent',   to: 'Consult Sent', color: '#fb923c' },
  { from: 'Consult Sent',  to: 'Deposit Paid', color: '#f472b6' },
  { from: 'Deposit Paid',  to: 'Scheduled',    color: '#facc15' },
  { from: 'Scheduled',     to: 'Won',          color: '#4ade80' },
];

function periodLabel(since: string | null, until: string | null, fallback: string): string {
  if (!since || !until) return fallback;
  const fmt = (iso: string) =>
    new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  return `${fmt(since)} – ${fmt(until)}`;
}

function defaultThreePeriods(): [PeriodState, PeriodState, PeriodState] {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  function mRange(offset: number): PeriodState {
    const d = new Date(y, m + offset, 1);
    const yr = d.getFullYear();
    const mo = d.getMonth();
    const since = `${yr}-${String(mo + 1).padStart(2, '0')}-01`;
    const lastDay = new Date(yr, mo + 1, 0).getDate();
    const until = `${yr}-${String(mo + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    return { since, until };
  }
  return [mRange(-2), mRange(-1), { since: '', until: '' }];
}

// ---- Subcomponents ----

function TabBar({ tabs, active, onSelect }: { tabs: string[]; active: string; onSelect: (t: string) => void }) {
  return (
    <div className="flex gap-1 bg-dark-card border border-dark-border rounded-lg p-1 w-fit">
      {tabs.map(tab => (
        <button
          key={tab}
          onClick={() => onSelect(tab)}
          className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${
            active === tab
              ? 'bg-dark-hover text-text-primary'
              : 'text-text-secondary hover:text-text-primary'
          }`}
        >
          {tab}
        </button>
      ))}
    </div>
  );
}

// ---- Pipeline Overview ----
function PipelineOverview({ data, includeLost, onToggleLost }: {
  data: FunnelData;
  includeLost: boolean;
  onToggleLost: () => void;
}) {
  const counts = data.cumulative_counts;
  const max = counts[0] || 1;

  const handleExport = () => {
    const lines = ['Stage,Count,Cumulative %,Next Step %'];
    STAGES.forEach((s, i) => {
      const cum = counts[0] > 0 ? ((counts[i] / counts[0]) * 100).toFixed(1) + '%' : '—';
      const next = i === 0 ? '100%' : counts[i - 1] > 0 ? ((counts[i] / counts[i - 1]) * 100).toFixed(1) + '%' : '—';
      lines.push(`"${s.name}",${counts[i]},${cum},${next}`);
    });
    lines.push(`"Total Revenue",${data.total_revenue},,`);
    const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `funnel-${data.since}-${data.until}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="bg-dark-card border border-dark-border rounded-lg">
      {/* Section header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-dark-border">
        <span className="text-text-secondary text-xs font-semibold tracking-widest uppercase">Pipeline Overview</span>
        <div className="flex items-center gap-4">
          <button
            onClick={onToggleLost}
            className="flex items-center gap-2 text-sm text-text-secondary hover:text-text-primary transition-colors"
          >
            {includeLost
              ? <ToggleRight size={20} className="text-brand-green" />
              : <ToggleLeft size={20} className="text-text-muted" />
            }
            Include lost
          </button>
          <button
            onClick={handleExport}
            className="flex items-center gap-2 px-3 py-1.5 bg-dark-bg border border-dark-border text-text-secondary hover:text-text-primary text-xs rounded-md transition-colors"
          >
            <Download size={12} />
            Export CSV
          </button>
        </div>
      </div>

      <div className="p-6 space-y-6">
        {STAGES.map((stage, i) => {
          const count = counts[i] ?? 0;
          const barWidth = max > 0 ? (count / max) * 100 : 0;
          const cumulativePct = counts[0] > 0 ? counts[i] / counts[0] : 0;
          const nextStepPct = i === 0 ? 1 : (counts[i - 1] > 0 ? counts[i] / counts[i - 1] : 0);
          const targetPct = DEFAULT_TARGETS[i - 1] ?? null;
          const meetsTarget = targetPct !== null && nextStepPct >= targetPct;

          return (
            <div key={stage.name}>
              {/* Stage label + count */}
              <div className="flex items-center justify-between mb-2">
                <span className="text-text-primary font-medium text-sm">{stage.name}</span>
                <span className="text-text-secondary text-sm tabular-nums">{count.toLocaleString()}</span>
              </div>

              {/* Bar */}
              <div className="relative h-9 bg-dark-bg rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full flex items-center justify-end pr-3 transition-all duration-500"
                  style={{
                    width: `${Math.max(barWidth, count > 0 ? 3 : 0)}%`,
                    background: stage.color,
                    minWidth: count > 0 ? '48px' : '0px',
                  }}
                >
                  {count > 0 && (
                    <span className="text-dark-bg text-xs font-bold">{count.toLocaleString()}</span>
                  )}
                </div>
              </div>

              {/* Conversion stats below bar */}
              {i < STAGES.length - 1 && (
                <div className="flex items-center gap-4 mt-1.5 pl-1">
                  <span className="flex items-center gap-1 text-text-muted text-xs">
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                      <path d="M5 1v8M5 9l-3-3M5 9l3-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                    </svg>
                    <span className="text-text-secondary">Cumulative:</span>
                    <span className="text-text-primary font-medium">{pct(cumulativePct)}</span>
                  </span>
                  <span className="text-text-muted text-xs">
                    <span className="text-text-secondary">Next Step:</span>{' '}
                    <span className="text-text-primary font-medium">{pct(nextStepPct)}</span>
                  </span>
                  {targetPct !== null && (
                    <span className="flex items-center gap-1 text-xs">
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ background: meetsTarget ? '#4ade80' : '#fb923c' }}
                      />
                      <span className="text-text-secondary">Target:</span>{' '}
                      <span style={{ color: meetsTarget ? '#4ade80' : '#fb923c' }} className="font-medium">
                        {pct(targetPct)}
                      </span>
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {/* Total Revenue */}
        <div className="flex items-center justify-between pt-4 border-t border-dark-border">
          <span className="text-text-secondary font-medium">Total Revenue</span>
          <span className="text-brand-green text-xl font-semibold tabular-nums">{fmt$(data.total_revenue)}</span>
        </div>

        {/* Footer stats */}
        {(data.abandoned_count > 0 || data.unknown_count > 0) && (
          <div className="flex gap-4 text-xs text-text-muted">
            {data.abandoned_count > 0 && <span>Abandoned (excluded): {data.abandoned_count}</span>}
            {data.unknown_count > 0 && <span>Unknown stage (excluded): {data.unknown_count}</span>}
          </div>
        )}
      </div>
    </div>
  );
}

// ---- Source Attribution ----
function SourceAttribution({ data }: { data: FunnelData }) {
  const total = data.cumulative_counts[0] || 1;
  return (
    <div className="bg-dark-card border border-dark-border rounded-lg overflow-hidden">
      <div className="px-6 py-4 border-b border-dark-border">
        <span className="text-text-secondary text-xs font-semibold tracking-widest uppercase">Source Attribution</span>
      </div>
      {data.sources.length === 0 ? (
        <div className="p-8 text-center text-text-muted text-sm">No source data available.</div>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-dark-border">
              {['Source', 'Leads', '% of Total', 'Won', 'Win Rate', 'Revenue'].map(h => (
                <th key={h} className="px-6 py-3 text-left text-text-muted text-xs font-medium">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.sources.map((s, i) => (
              <tr key={s.source} className={`border-b border-dark-border/50 ${i % 2 === 0 ? '' : 'bg-dark-bg/30'}`}>
                <td className="px-6 py-3 text-text-primary font-medium">{s.source}</td>
                <td className="px-6 py-3 text-text-primary tabular-nums">{s.count.toLocaleString()}</td>
                <td className="px-6 py-3">
                  <div className="flex items-center gap-2">
                    <div className="w-16 h-1.5 bg-dark-border rounded-full overflow-hidden">
                      <div className="h-full bg-brand-green rounded-full" style={{ width: `${(s.count / total) * 100}%` }} />
                    </div>
                    <span className="text-text-secondary tabular-nums text-xs">{pct(s.count / total)}</span>
                  </div>
                </td>
                <td className="px-6 py-3 text-text-primary tabular-nums">{s.won}</td>
                <td className="px-6 py-3 text-text-secondary tabular-nums">
                  {s.count > 0 ? pct(s.won / s.count) : '—'}
                </td>
                <td className="px-6 py-3 text-brand-green tabular-nums font-medium">{fmt$(s.revenue)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

// ---- Trend Analysis ----
function TrendAnalysis({ data }: { data: FunnelData }) {
  const daily = data.daily_new_leads;
  if (daily.length === 0) return (
    <div className="bg-dark-card border border-dark-border rounded-lg p-8 text-center text-text-muted text-sm">
      No trend data available.
    </div>
  );

  const maxCount = Math.max(...daily.map(d => d.count), 1);

  return (
    <div className="bg-dark-card border border-dark-border rounded-lg overflow-hidden">
      <div className="px-6 py-4 border-b border-dark-border">
        <span className="text-text-secondary text-xs font-semibold tracking-widest uppercase">New Leads by Day</span>
      </div>
      <div className="p-6">
        <div className="flex items-end gap-1 h-40">
          {daily.map(d => {
            const h = (d.count / maxCount) * 100;
            return (
              <div
                key={d.date}
                className="flex-1 flex flex-col items-center gap-1 group relative"
                title={`${d.date}: ${d.count} leads`}
              >
                <div
                  className="w-full rounded-t-sm bg-brand-green/60 group-hover:bg-brand-green transition-colors"
                  style={{ height: `${Math.max(h, 4)}%` }}
                />
                {/* Tooltip */}
                <div className="absolute bottom-full mb-2 hidden group-hover:flex flex-col items-center">
                  <div className="bg-dark-card border border-dark-border text-xs text-text-primary rounded px-2 py-1 whitespace-nowrap shadow-lg">
                    {d.date}: <strong>{d.count}</strong> leads
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <div className="flex justify-between mt-2 text-xs text-text-muted">
          <span>{daily[0]?.date}</span>
          <span>{daily[daily.length - 1]?.date}</span>
        </div>
      </div>
    </div>
  );
}

// ---- Funnel KPIs Tab ----

function FunnelKPIsTab({ clientId }: { clientId: string }) {
  const defaults = useMemo(() => defaultThreePeriods(), []);
  const [periods, setPeriods] = useState<PeriodState[]>([defaults[0], defaults[1], defaults[2]]);
  const [result, setResult] = useState<KpiTrendResult | null>(null);
  const [fetching, setFetching] = useState(false);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  const load = useCallback(async () => {
    setFetching(true);
    try {
      const params: Record<string, string> = { clientId };
      periods.forEach((p, i) => {
        if (p.since && p.until) {
          params[`p${i + 1}_since`] = p.since;
          params[`p${i + 1}_until`] = p.until;
        }
      });
      const qs = new URLSearchParams(params).toString();
      const data = await get<KpiTrendResult>(`/funnel/kpi-trend?${qs}`);
      setResult(data);
    } finally {
      setFetching(false);
    }
  }, [clientId, periods]);

  // Load on mount with defaults
  useEffect(() => {
    const params: Record<string, string> = { clientId };
    defaults.forEach((p, i) => {
      if (p.since && p.until) {
        params[`p${i + 1}_since`] = p.since;
        params[`p${i + 1}_until`] = p.until;
      }
    });
    const qs = new URLSearchParams(params).toString();
    get<KpiTrendResult>(`/funnel/kpi-trend?${qs}`)
      .then(setResult)
      .catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleExpand = (i: number) => {
    setExpanded(prev => {
      const next = new Set(prev);
      next.has(i) ? next.delete(i) : next.add(i);
      return next;
    });
  };

  const setPeriod = (idx: number, field: 'since' | 'until', val: string) => {
    setPeriods(prev => prev.map((p, i) => i === idx ? { ...p, [field]: val } : p));
  };

  const activePeriodCount = result?.periods.filter(p => p.data !== null).length ?? 0;

  return (
    <div className="space-y-4">
      {/* Sync banner */}
      {result?.synced_at ? (
        <div className="flex items-start gap-3 px-4 py-3 bg-dark-card border border-dark-border border-l-2 border-l-brand-green rounded-md">
          <Link2 size={14} className="text-brand-green mt-0.5 shrink-0" />
          <div>
            <p className="text-text-primary text-sm">Funnel data is synced with Funnel Tracker. Select date ranges to auto-fetch conversion rates.</p>
            <p className="text-text-muted text-xs mt-0.5 flex items-center gap-1">
              <Clock size={11} />
              Last updated from Funnel Tracker: {fmtDateTime(result.synced_at)}
            </p>
          </div>
        </div>
      ) : (
        <div className="flex items-start gap-3 px-4 py-3 bg-dark-card border border-dark-border rounded-md">
          <Link2 size={14} className="text-text-muted mt-0.5 shrink-0" />
          <p className="text-text-secondary text-sm">No funnel data synced yet. Sync from GHL in the Pipeline Overview tab, then return here.</p>
        </div>
      )}

      {/* Period controls */}
      <div className="bg-dark-card border border-dark-border rounded-lg p-4">
        <div className="flex items-end gap-5 flex-wrap">
          {[0, 1, 2].map(i => (
            <div key={i} className="flex flex-col gap-1.5">
              <span className="text-text-muted text-xs font-medium uppercase tracking-wide">Period {i + 1}</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={periods[i].since}
                  onChange={e => setPeriod(i, 'since', e.target.value)}
                  className="bg-dark-bg border border-dark-border text-text-primary text-sm px-2 py-1.5 rounded-md outline-none focus:border-brand-green/50 transition-colors"
                />
                <span className="text-text-muted text-xs">→</span>
                <input
                  type="date"
                  value={periods[i].until}
                  onChange={e => setPeriod(i, 'until', e.target.value)}
                  className="bg-dark-bg border border-dark-border text-text-primary text-sm px-2 py-1.5 rounded-md outline-none focus:border-brand-green/50 transition-colors"
                />
              </div>
            </div>
          ))}
          <button
            onClick={load}
            disabled={fetching}
            className="flex items-center gap-2 px-4 py-2 bg-brand-green text-dark-bg rounded-md text-sm font-medium hover:opacity-90 disabled:opacity-70 transition-opacity"
          >
            <RefreshCw size={13} className={fetching ? 'animate-spin' : ''} />
            {fetching ? 'Loading...' : 'Load'}
          </button>
        </div>
      </div>

      {/* Table */}
      {result && (
        <div className="bg-dark-card border border-dark-border rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-dark-border">
            <span className="text-text-secondary text-xs font-semibold tracking-widest uppercase">Funnel KPI Tracker</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-dark-border">
                  <th className="w-8 px-2 py-3" />
                  <th className="px-4 py-3 text-left text-text-muted text-xs font-medium min-w-[200px]">Funnel Stage</th>
                  <th className="px-4 py-3 text-center text-text-muted text-xs font-medium w-[120px]">Baseline %</th>
                  <th className="px-4 py-3 text-center text-text-muted text-xs font-medium w-[100px]">Target %</th>
                  {result.periods.map((p, i) => (
                    <th key={i} className="px-4 py-3 text-center min-w-[130px]">
                      <div className="flex items-center justify-center gap-1.5 text-text-muted text-xs font-medium">
                        <Calendar size={11} />
                        <span>{periodLabel(p.since, p.until, `Period ${i + 1}`)}</span>
                      </div>
                    </th>
                  ))}
                  {activePeriodCount > 1 && (
                    <th className="px-4 py-3 text-center text-text-muted text-xs font-medium w-[70px]">Avg</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {STEP_LABELS.map((step, i) => {
                  const baseline = result.baselines[i] ?? 0;
                  const target = result.targets[i] ?? 0;
                  const isExpanded = expanded.has(i);

                  const validRates = result.periods
                    .map(p => p.data?.rates[i] ?? null)
                    .filter((r): r is number => r !== null);
                  const avg = validRates.length > 0
                    ? validRates.reduce((a, b) => a + b, 0) / validRates.length
                    : null;

                  return (
                    <Fragment key={i}>
                      <tr className={`border-b border-dark-border/50 ${i % 2 !== 0 ? 'bg-dark-bg/20' : ''}`}>
                        <td className="px-2 py-3 text-center">
                          <button
                            onClick={() => toggleExpand(i)}
                            className="text-text-muted hover:text-text-secondary transition-colors"
                          >
                            <ChevronRight
                              size={14}
                              className={`transition-transform ${isExpanded ? 'rotate-90' : ''}`}
                            />
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          <span className="text-text-primary font-medium text-sm">
                            <span style={{ color: step.color }}>{step.from}</span>
                            <span className="text-text-muted mx-1">→</span>
                            <span>{step.to}</span>
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className="text-text-secondary tabular-nums text-sm">
                            {baseline > 0 ? `${baseline.toFixed(2)}` : '—'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className="text-text-secondary tabular-nums text-sm">
                            {target > 0 ? `${target}` : '—'}
                          </span>
                        </td>
                        {result.periods.map((p, pi) => {
                          const rate = p.data?.rates[i] ?? null;
                          const meetsTarget = rate !== null && target > 0 && rate >= target;
                          const belowTarget = rate !== null && target > 0 && rate < target;
                          return (
                            <td key={pi} className="px-4 py-3 text-center">
                              {rate !== null ? (
                                <span
                                  className={`tabular-nums font-semibold text-sm ${
                                    meetsTarget ? 'text-brand-green' :
                                    belowTarget  ? 'text-red-400'    :
                                                   'text-text-primary'
                                  }`}
                                >
                                  {rate.toFixed(1)}%
                                </span>
                              ) : (
                                <span className="text-text-muted">—</span>
                              )}
                            </td>
                          );
                        })}
                        {activePeriodCount > 1 && (
                          <td className="px-4 py-3 text-center">
                            {avg !== null ? (
                              <span className="text-text-secondary tabular-nums text-sm font-medium">
                                {avg.toFixed(1)}%
                              </span>
                            ) : (
                              <span className="text-text-muted">—</span>
                            )}
                          </td>
                        )}
                      </tr>

                      {isExpanded && (
                        <tr className={`border-b border-dark-border/30 ${i % 2 !== 0 ? 'bg-dark-bg/20' : 'bg-dark-bg/10'}`}>
                          <td />
                          <td colSpan={3} className="px-4 py-2 text-text-muted text-xs italic pl-8">
                            Counts (leads from → to stage):
                          </td>
                          {result.periods.map((p, pi) => {
                            const c = p.data?.counts[i];
                            return (
                              <td key={pi} className="px-4 py-2 text-center text-text-muted text-xs tabular-nums">
                                {c ? `${c[0].toLocaleString()} → ${c[1].toLocaleString()}` : '—'}
                              </td>
                            );
                          })}
                          {activePeriodCount > 1 && <td />}
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="px-6 py-3 border-t border-dark-border">
            <p className="text-text-muted text-xs">
              Baseline % and Target % are sourced from the Media Planner. Conversion rates are computed from synced Funnel Tracker lead data.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

// ---- Main Component ----
export default function FunnelTracker() {
  const [data, setData] = useState<FunnelData | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('Pipeline Overview');
  const [since, setSince] = useState(firstOfMonthISO());
  const [until, setUntil] = useState(todayISO());
  const [dateProperty, setDateProperty] = useState<'createdAt' | 'updatedAt'>('createdAt');
  const [dateDropOpen, setDateDropOpen] = useState(false);
  const [includeLost, setIncludeLost] = useState(false);
  const [pipelines, setPipelines] = useState<{ id: string; name: string }[]>([]);
  const [pipelineId, setPipelineId] = useState<string>('');
  const [pipelineDropOpen, setPipelineDropOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  const loadData = useCallback(async (filterSince?: string, filterUntil?: string) => {
    setLoading(true);
    try {
      let url = `/funnel?clientId=${clientId}`;
      if (filterSince && filterUntil) url += `&since=${filterSince}&until=${filterUntil}`;
      const row = await get<FunnelData | null>(url);
      setData(row);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  // Load pipelines once GHL is connected (silent fail if not connected)
  useEffect(() => {
    get<{ id: string; name: string }[]>(`/funnel/pipelines?clientId=${clientId}`)
      .then(list => setPipelines(list || []))
      .catch(() => {});
  }, []);

  const handleSync = async () => {
    setSyncing(true);
    setSyncError(null);
    try {
      await post('/funnel/sync', {
        clientId, since, until,
        pipelineId: pipelineId || undefined,
        dateProperty,
      });
      await loadData();
    } catch (err: any) {
      setSyncError(err.message || 'Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  const handleClear = async () => {
    if (!window.confirm('Clear all funnel data for this client?')) return;
    setClearing(true);
    try {
      await del(`/funnel?clientId=${clientId}`);
      setData(null);
    } finally {
      setClearing(false);
    }
  };

  const handleExportLeads = () => {
    // Direct browser download — backend streams the CSV file
    window.open(`/api/funnel/leads.csv?clientId=${clientId}`, '_blank');
  };

  return (
    <div className="flex flex-col h-screen">
      <Header breadcrumb={[]} showActions={false} />
      <div className="flex-1 overflow-y-auto p-8 ml-[200px]">

        {/* Page header */}
        <div className="flex items-start justify-between mb-6">
          <div>
            <h1 className="text-2xl font-semibold text-text-primary">Funnel Tracker</h1>
            <p className="text-text-secondary text-sm mt-1">
              Lead conversion funnel analysis
              {data && (
                <>
                  {' · '}Last synced: {fmtDateTime(data.synced_at)}
                  {' · '}Data: {fmtDateLabel(data.since)} – {fmtDateLabel(data.until)}
                </>
              )}
            </p>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2">
            {data && (
              <>
                <button
                  onClick={handleExportLeads}
                  className="flex items-center gap-1.5 px-3 py-2 bg-dark-card border border-dark-border text-text-secondary hover:text-text-primary text-sm rounded-md transition-colors"
                >
                  <Download size={13} />
                  Export Leads
                </button>
                <button
                  onClick={handleClear}
                  disabled={clearing}
                  className="flex items-center gap-1.5 px-3 py-2 bg-brand-red/10 border border-brand-red/30 text-brand-red text-sm rounded-md hover:bg-brand-red/20 transition-colors disabled:opacity-50"
                >
                  <Trash2 size={13} />
                  {clearing ? 'Clearing...' : 'Clear Data'}
                </button>
              </>
            )}
            <button
              onClick={handleSync}
              disabled={syncing}
              className="flex items-center gap-2 px-4 py-2 bg-brand-green text-dark-bg rounded-md text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-70"
            >
              <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
              {syncing ? 'Syncing...' : 'Sync from GHL'}
            </button>
          </div>
        </div>

        {syncError && (
          <div className="mb-4 px-4 py-3 bg-brand-red/10 border border-brand-red/30 text-brand-red text-sm rounded-md">
            {syncError}
          </div>
        )}

        {/* Tab bar + filter row */}
        <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
          <TabBar
            tabs={['Pipeline Overview', 'Source Attribution', 'Trend Analysis', 'Funnel KPIs']}
            active={activeTab}
            onSelect={setActiveTab}
          />

          <div className="flex items-center gap-2 flex-wrap">
            {/* Date property picker */}
            <div className="relative">
              <button
                onClick={() => setDateDropOpen(o => !o)}
                className="flex items-center gap-1.5 px-3 py-2 bg-dark-card border border-dark-border text-text-secondary hover:text-text-primary text-sm rounded-md transition-colors"
              >
                By: {dateProperty === 'createdAt' ? 'Created On' : 'Updated On'}
                <ChevronDown size={13} className={dateDropOpen ? 'rotate-180 transition-transform' : 'transition-transform'} />
              </button>
              {dateDropOpen && (
                <div className="absolute left-0 mt-1 w-40 bg-dark-card border border-dark-border rounded-md shadow-xl z-10 overflow-hidden">
                  {(['createdAt', 'updatedAt'] as const).map(dp => (
                    <button
                      key={dp}
                      onClick={() => { setDateProperty(dp); setDateDropOpen(false); }}
                      className={`w-full text-left px-4 py-2.5 text-sm transition-colors ${
                        dateProperty === dp ? 'text-text-primary bg-dark-hover' : 'text-text-secondary hover:bg-dark-hover'
                      }`}
                    >
                      {dp === 'createdAt' ? 'Created On' : 'Updated On'}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Pipeline picker */}
            {pipelines.length > 0 && (
              <div className="relative">
                <button
                  onClick={() => setPipelineDropOpen(o => !o)}
                  className="flex items-center gap-1.5 px-3 py-2 bg-dark-card border border-dark-border text-text-secondary hover:text-text-primary text-sm rounded-md transition-colors"
                >
                  {pipelineId ? pipelines.find(p => p.id === pipelineId)?.name || 'Pipeline' : 'All Pipelines'}
                  <ChevronDown size={13} />
                </button>
                {pipelineDropOpen && (
                  <div className="absolute left-0 mt-1 min-w-[180px] bg-dark-card border border-dark-border rounded-md shadow-xl z-10 overflow-hidden">
                    <button
                      onClick={() => { setPipelineId(''); setPipelineDropOpen(false); }}
                      className="w-full text-left px-4 py-2.5 text-sm text-text-secondary hover:bg-dark-hover"
                    >
                      All Pipelines
                    </button>
                    {pipelines.map(p => (
                      <button
                        key={p.id}
                        onClick={() => { setPipelineId(p.id); setPipelineDropOpen(false); }}
                        className="w-full text-left px-4 py-2.5 text-sm text-text-secondary hover:bg-dark-hover"
                      >
                        {p.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Date range */}
            <div className="flex items-center gap-2">
              <div className="flex items-center bg-dark-card border border-dark-border rounded-md overflow-hidden">
                <span className="px-2 text-text-muted text-xs">From</span>
                <input
                  type="date"
                  value={since}
                  onChange={e => setSince(e.target.value)}
                  className="bg-transparent text-text-primary text-sm px-2 py-2 outline-none"
                />
              </div>
              <span className="text-text-muted text-sm">→</span>
              <div className="flex items-center bg-dark-card border border-dark-border rounded-md overflow-hidden">
                <span className="px-2 text-text-muted text-xs">To</span>
                <input
                  type="date"
                  value={until}
                  onChange={e => setUntil(e.target.value)}
                  className="bg-transparent text-text-primary text-sm px-2 py-2 outline-none"
                />
              </div>
              <button
                onClick={() => loadData(since, until)}
                disabled={loading}
                title="Apply date filter"
                className="flex items-center gap-1.5 px-3 py-2 bg-dark-card border border-dark-border text-text-secondary hover:text-text-primary hover:border-brand-green/40 text-xs rounded-md transition-colors disabled:opacity-50"
              >
                <ChevronRight size={13} />
                Apply
              </button>
            </div>
          </div>
        </div>

        {/* Content */}
        {activeTab === 'Funnel KPIs' ? (
          <FunnelKPIsTab clientId={clientId} />
        ) : loading ? (
          <div className="flex items-center justify-center py-24 text-text-muted text-sm">Loading...</div>
        ) : !data ? (
          <div className="bg-dark-card border border-dark-border rounded-lg p-16 text-center">
            <div className="text-text-muted mb-4">
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="mx-auto mb-3">
                <path d="M3 3v18h18" strokeLinecap="round" strokeLinejoin="round"/>
                <path d="M7 16l4-4 4 4 5-5" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </div>
            <p className="text-text-primary font-medium mb-1">No funnel data yet</p>
            <p className="text-text-secondary text-sm mb-5">
              Connect GoHighLevel in Integrations, set your date range, then click Sync from GHL.
            </p>
            <button
              onClick={handleSync}
              disabled={syncing}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-brand-green text-dark-bg rounded-md text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-70"
            >
              <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
              {syncing ? 'Syncing...' : 'Sync from GHL'}
            </button>
          </div>
        ) : (
          <>
            {activeTab === 'Pipeline Overview' && (
              <PipelineOverview
                data={data}
                includeLost={includeLost}
                onToggleLost={() => setIncludeLost(v => !v)}
              />
            )}
            {activeTab === 'Source Attribution' && <SourceAttribution data={data} />}
            {activeTab === 'Trend Analysis' && <TrendAnalysis data={data} />}
          </>
        )}
      </div>
    </div>
  );
}
