import { useState, useEffect, useCallback } from 'react';
import { Plus, Trash2, ChevronDown, ChevronRight, Save, Link2, RefreshCw } from 'lucide-react';
import Header from '../components/layout/Header';
import { get, put } from '../api/client';

// ---- Types ----

interface ObjectiveItem {
  id: string;
  name: string;
  pct: number;
}

interface ChannelItem {
  id: string;
  name: string;
  color: string;
  pct: number;
  expanded: boolean;
  objectives: ObjectiveItem[];
}

interface MediaPlanData {
  client: string;
  campaign_name: string;
  primary_channel: string;
  primary_kpi: string;
  start_date: string;
  end_date: string;
  creative_refresh_cadence: string;
  reporting_cadence: string;
  account_manager: string;
  client_contact: string;
  objective: string;
  secondary_channels: string;
  target_audience: string;
  secondary_kpis: string;
  optimization_event: string;
  total_monthly_budget: number;
  funnel_kpi_baselines: number[]; // 6 baseline %s for each conversion step
  funnel_kpi_targets: number[];   // 6 target %s for each conversion step
  channels: ChannelItem[];
}

// ---- Defaults ----

const CHANNEL_COLORS = ['#f97316', '#60a5fa', '#a78bfa', '#f472b6', '#34d399', '#facc15'];

const DEFAULT_PLAN: MediaPlanData = {
  client: 'Cheeky',
  campaign_name: '',
  primary_channel: 'Meta (FB/IG)',
  primary_kpi: '',
  start_date: '',
  end_date: '',
  creative_refresh_cadence: '',
  reporting_cadence: '',
  account_manager: '',
  client_contact: '',
  objective: '',
  secondary_channels: '',
  target_audience: '',
  secondary_kpis: '',
  optimization_event: '',
  total_monthly_budget: 5000,
  funnel_kpi_baselines: [0, 0, 0, 0, 0, 0],
  funnel_kpi_targets: [75, 80, 80, 93, 75, 97],
  channels: [
    { id: 'meta', name: 'Meta', color: '#f97316', pct: 100, expanded: false, objectives: [] },
    { id: 'google', name: 'Google', color: '#60a5fa', pct: 0, expanded: false, objectives: [] },
  ],
};

// ---- Helpers ----

function uid() {
  return Math.random().toString(36).slice(2, 9);
}

function fmt$(n: number) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);
}

// ---- Slider component ----

let _sliderCounter = 0;

function BudgetSlider({ value, onChange, color }: { value: number; onChange: (v: number) => void; color: string }) {
  const [id] = useState(() => `slider-${++_sliderCounter}`);
  return (
    <>
      <style>{`
        #${id} {
          -webkit-appearance: none;
          width: 100%;
          height: 6px;
          border-radius: 9999px;
          outline: none;
          cursor: pointer;
          background: linear-gradient(to right, ${color} 0%, ${color} ${value}%, #1e2a3a ${value}%, #1e2a3a 100%);
        }
        #${id}::-webkit-slider-thumb {
          -webkit-appearance: none;
          width: 18px;
          height: 18px;
          border-radius: 50%;
          background: #0d1520;
          border: 2.5px solid ${color};
          cursor: pointer;
          box-shadow: 0 0 0 2px rgba(0,0,0,0.4);
        }
        #${id}::-moz-range-thumb {
          width: 18px;
          height: 18px;
          border-radius: 50%;
          background: #0d1520;
          border: 2.5px solid ${color};
          cursor: pointer;
          box-shadow: 0 0 0 2px rgba(0,0,0,0.4);
        }
      `}</style>
      <input
        id={id}
        type="range"
        min={0}
        max={100}
        step={1}
        value={value}
        onChange={e => onChange(Number(e.target.value))}
      />
    </>
  );
}

// ---- Field components ----

function TextField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div>
      <label className="block text-text-secondary text-xs mb-1.5 uppercase tracking-wider">{label}</label>
      <input
        type="text"
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full bg-dark-bg border border-dark-border rounded-md px-3 py-2.5 text-text-primary text-sm outline-none focus:border-brand-green transition-colors"
      />
    </div>
  );
}

function TextArea({ label, value, onChange, placeholder, rows = 2 }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; rows?: number }) {
  return (
    <div>
      <label className="block text-text-secondary text-xs mb-1.5 uppercase tracking-wider">{label}</label>
      <textarea
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        rows={rows}
        className="w-full bg-dark-bg border border-dark-border rounded-md px-3 py-2.5 text-text-primary text-sm outline-none focus:border-brand-green transition-colors resize-none"
      />
    </div>
  );
}

function DateField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label className="block text-text-secondary text-xs mb-1.5 uppercase tracking-wider">{label}</label>
      <input
        type="date"
        value={value}
        onChange={e => onChange(e.target.value)}
        style={{ colorScheme: 'dark' }}
        className="w-full bg-dark-bg border border-dark-border rounded-md px-3 py-2.5 text-text-primary text-sm outline-none focus:border-brand-green transition-colors"
      />
    </div>
  );
}

// ---- Channel Budget Allocation ----

function ChannelAllocationSection({ channels, totalBudget, onChange }: {
  channels: ChannelItem[];
  totalBudget: number;
  onChange: (channels: ChannelItem[]) => void;
}) {
  const [newObjName, setNewObjName] = useState<Record<string, string>>({});

  const update = (id: string, patch: Partial<ChannelItem>) => {
    onChange(channels.map(c => c.id === id ? { ...c, ...patch } : c));
  };

  const updateObj = (channelId: string, objId: string, pct: number) => {
    onChange(channels.map(c => {
      if (c.id !== channelId) return c;
      return { ...c, objectives: c.objectives.map(o => o.id === objId ? { ...o, pct } : o) };
    }));
  };

  const addObjective = (channelId: string) => {
    const name = (newObjName[channelId] || '').trim();
    if (!name) return;
    onChange(channels.map(c => {
      if (c.id !== channelId) return c;
      // Auto-distribute: new objective gets 10%, others shrink proportionally
      const remaining = Math.max(0, 100 - 10);
      const scale = c.objectives.length > 0 ? remaining / Math.max(c.objectives.reduce((s, o) => s + o.pct, 0), 1) : 1;
      return {
        ...c,
        objectives: [
          ...c.objectives.map(o => ({ ...o, pct: Math.round(o.pct * scale) })),
          { id: uid(), name, pct: 10 },
        ],
      };
    }));
    setNewObjName(prev => ({ ...prev, [channelId]: '' }));
  };

  const removeObjective = (channelId: string, objId: string) => {
    onChange(channels.map(c => {
      if (c.id !== channelId) return c;
      return { ...c, objectives: c.objectives.filter(o => o.id !== objId) };
    }));
  };

  const removeChannel = (id: string) => {
    onChange(channels.filter(c => c.id !== id));
  };

  const addChannel = () => {
    const name = prompt('Channel name:');
    if (!name?.trim()) return;
    const color = CHANNEL_COLORS[channels.length % CHANNEL_COLORS.length];
    onChange([...channels, { id: uid(), name: name.trim(), color, pct: 0, expanded: false, objectives: [] }]);
  };

  // Composite bar segments
  const totalPct = channels.reduce((s, c) => s + c.pct, 0);

  return (
    <div className="bg-dark-bg border border-dark-border rounded-lg p-5 space-y-4">
      <p className="text-[10px] font-bold uppercase tracking-widest text-text-secondary">Channel Budget Allocation</p>

      {/* Combined progress bar */}
      <div className="w-full h-2 rounded-full overflow-hidden flex bg-dark-hover">
        {channels.filter(c => c.pct > 0).map(c => (
          <div
            key={c.id}
            style={{ width: `${(c.pct / Math.max(totalPct, 100)) * 100}%`, backgroundColor: c.color }}
            className="h-full transition-all"
          />
        ))}
      </div>

      {/* Channel rows */}
      <div className="space-y-3">
        {channels.map(ch => {
          const budget = (ch.pct / 100) * totalBudget;
          return (
            <div key={ch.id} className="border border-dark-border rounded-lg overflow-hidden">
              {/* Channel header */}
              <div className="flex items-center gap-2 px-3 py-2.5">
                <button
                  onClick={() => update(ch.id, { expanded: !ch.expanded })}
                  className="text-text-muted hover:text-text-secondary transition-colors"
                >
                  {ch.expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </button>
                <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: ch.color }} />
                <span className="text-text-primary text-sm font-medium flex-1">{ch.name}</span>
                <span className="text-text-secondary text-xs whitespace-nowrap">
                  {ch.pct}% — {fmt$(budget)}
                </span>
                <button onClick={() => removeChannel(ch.id)} className="text-text-muted hover:text-brand-red transition-colors ml-1">
                  <Trash2 size={13} />
                </button>
              </div>

              {/* Channel slider */}
              <div className="px-3 pb-2.5">
                <BudgetSlider
                  value={ch.pct}
                  color={ch.color}
                  onChange={v => update(ch.id, { pct: v })}
                />
              </div>

              {/* Objective split (expanded) */}
              {ch.expanded && (
                <div className="border-t border-dark-border bg-dark-card/50 px-3 py-3 space-y-3">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted">Objective Split</p>

                  {/* Objectives composite bar */}
                  {ch.objectives.length > 0 && (
                    <div className="w-full h-1.5 rounded-full overflow-hidden flex bg-dark-hover">
                      {ch.objectives.map(o => (
                        <div
                          key={o.id}
                          style={{ width: `${o.pct}%`, backgroundColor: ch.color, opacity: 0.7 }}
                          className="h-full transition-all"
                        />
                      ))}
                    </div>
                  )}

                  {ch.objectives.map(obj => {
                    const objBudget = (obj.pct / 100) * budget;
                    return (
                      <div key={obj.id} className="space-y-1.5">
                        <div className="flex items-center gap-2">
                          <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: ch.color }} />
                          <span className="text-text-secondary text-xs flex-1">{obj.name}</span>
                          <span className="text-text-muted text-xs whitespace-nowrap">
                            {obj.pct}% — {fmt$(objBudget)}
                          </span>
                          <button onClick={() => removeObjective(ch.id, obj.id)} className="text-text-muted hover:text-brand-red transition-colors ml-1">
                            <Trash2 size={12} />
                          </button>
                        </div>
                        <BudgetSlider
                          value={obj.pct}
                          color={ch.color}
                          onChange={v => updateObj(ch.id, obj.id, v)}
                        />
                      </div>
                    );
                  })}

                  {/* Add objective */}
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={newObjName[ch.id] || ''}
                      onChange={e => setNewObjName(prev => ({ ...prev, [ch.id]: e.target.value }))}
                      onKeyDown={e => e.key === 'Enter' && addObjective(ch.id)}
                      placeholder="New objective name"
                      className="flex-1 bg-dark-bg border border-dark-border rounded-md px-3 py-1.5 text-text-primary text-xs outline-none focus:border-brand-green transition-colors"
                    />
                    <button
                      onClick={() => addObjective(ch.id)}
                      className="flex items-center gap-1 px-3 py-1.5 bg-dark-hover border border-dark-border rounded-md text-text-secondary hover:text-text-primary text-xs transition-colors whitespace-nowrap"
                    >
                      <Plus size={12} />
                      Add
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Add channel */}
      <button
        onClick={addChannel}
        className="flex items-center gap-2 text-text-muted hover:text-text-secondary text-xs transition-colors"
      >
        <Plus size={13} />
        Add channel
      </button>
    </div>
  );
}

// ---- Budget Allocation Tab ----

function BudgetAllocationTab({ plan }: { plan: MediaPlanData }) {
  const months = 3; // placeholder: derive from start/end date
  return (
    <div className="space-y-4 max-w-3xl">
      <div className="bg-dark-card border border-dark-border rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-dark-border">
              {['Channel', 'Objective', 'Allocation %', 'Monthly Budget', 'Weekly Budget', 'Daily Budget'].map(h => (
                <th key={h} className="text-left text-text-muted text-xs font-medium px-4 py-3">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {plan.channels.map(ch => {
              const chBudget = (ch.pct / 100) * plan.total_monthly_budget;
              if (ch.objectives.length === 0) {
                return (
                  <tr key={ch.id} className="border-b border-dark-border last:border-0 hover:bg-dark-hover transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="w-2 h-2 rounded-full" style={{ backgroundColor: ch.color }} />
                        <span className="text-text-primary font-medium">{ch.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-text-muted text-xs">—</td>
                    <td className="px-4 py-3 text-text-secondary">{ch.pct}%</td>
                    <td className="px-4 py-3 text-text-secondary">{fmt$(chBudget)}</td>
                    <td className="px-4 py-3 text-text-secondary">{fmt$(chBudget / 4.33)}</td>
                    <td className="px-4 py-3 text-text-secondary">{fmt$(chBudget / 30)}</td>
                  </tr>
                );
              }
              return ch.objectives.map((obj, i) => {
                const objBudget = (obj.pct / 100) * chBudget;
                return (
                  <tr key={obj.id} className="border-b border-dark-border last:border-0 hover:bg-dark-hover transition-colors">
                    {i === 0 ? (
                      <td className="px-4 py-3" rowSpan={ch.objectives.length}>
                        <div className="flex items-center gap-2">
                          <div className="w-2 h-2 rounded-full" style={{ backgroundColor: ch.color }} />
                          <span className="text-text-primary font-medium">{ch.name}</span>
                        </div>
                      </td>
                    ) : null}
                    <td className="px-4 py-3 text-text-secondary text-xs">{obj.name}</td>
                    <td className="px-4 py-3 text-text-secondary">{obj.pct}%</td>
                    <td className="px-4 py-3 text-text-secondary">{fmt$(objBudget)}</td>
                    <td className="px-4 py-3 text-text-secondary">{fmt$(objBudget / 4.33)}</td>
                    <td className="px-4 py-3 text-text-secondary">{fmt$(objBudget / 30)}</td>
                  </tr>
                );
              });
            })}
            {/* Totals */}
            <tr className="bg-dark-hover border-t-2 border-dark-border">
              <td className="px-4 py-3 text-text-primary font-semibold text-xs uppercase" colSpan={2}>Total</td>
              <td className="px-4 py-3 text-text-primary font-semibold">
                {plan.channels.reduce((s, c) => s + c.pct, 0)}%
              </td>
              <td className="px-4 py-3 text-text-primary font-semibold">{fmt$(plan.total_monthly_budget)}</td>
              <td className="px-4 py-3 text-text-primary font-semibold">{fmt$(plan.total_monthly_budget / 4.33)}</td>
              <td className="px-4 py-3 text-text-primary font-semibold">{fmt$(plan.total_monthly_budget / 30)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---- Funnel KPIs Tab ----

interface FunnelSyncData {
  cumulative_counts: number[];
  synced_at: string;
  since: string;
  until: string;
}

const FUNNEL_STAGES = [
  { name: 'New Lead',     color: '#4ade80' },
  { name: 'Engaged',      color: '#22d3ee' },
  { name: 'Intake Sent',  color: '#a78bfa' },
  { name: 'Consult Sent', color: '#fb923c' },
  { name: 'Deposit Paid', color: '#f472b6' },
  { name: 'Scheduled',    color: '#facc15' },
  { name: 'Won',          color: '#4ade80' },
];

// 6 conversion steps between 7 stages
const STEP_LABELS = FUNNEL_STAGES.slice(0, -1).map((s, i) => ({
  from: s.name,
  fromColor: s.color,
  to: FUNNEL_STAGES[i + 1].name,
  toColor: FUNNEL_STAGES[i + 1].color,
}));

function fmtSyncDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function FunnelKPIsTab({ plan, onChange }: { plan: MediaPlanData; onChange: (p: MediaPlanData) => void }) {
  const [funnelData, setFunnelData] = useState<FunnelSyncData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    get<FunnelSyncData | null>('/funnel?clientId=cheeky-denver')
      .then(data => setFunnelData(data || null))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const baselines: number[] = plan.funnel_kpi_baselines?.length === 6
    ? plan.funnel_kpi_baselines
    : [0, 0, 0, 0, 0, 0];

  const targets: number[] = plan.funnel_kpi_targets?.length === 6
    ? plan.funnel_kpi_targets
    : [75, 80, 80, 93, 75, 97];

  const setBaseline = (idx: number, val: string) => {
    const num = parseFloat(val);
    const next = [...baselines];
    next[idx] = isNaN(num) ? 0 : Math.min(100, Math.max(0, num));
    onChange({ ...plan, funnel_kpi_baselines: next });
  };

  const setTarget = (idx: number, val: string) => {
    const num = parseFloat(val);
    const next = [...targets];
    next[idx] = isNaN(num) ? 0 : Math.min(100, Math.max(0, num));
    onChange({ ...plan, funnel_kpi_targets: next });
  };

  return (
    <div className="max-w-3xl space-y-5">
      {/* Funnel Tracker reference banner */}
      <div className={`flex items-start gap-3 px-4 py-3 rounded-lg border ${
        funnelData
          ? 'bg-brand-green/5 border-l-4 border-l-brand-green/60 border-dark-border'
          : 'bg-dark-card border-dark-border'
      }`}>
        <div className="mt-0.5 shrink-0">
          {loading
            ? <RefreshCw size={15} className="animate-spin text-text-muted" />
            : <Link2 size={15} className={funnelData ? 'text-brand-green/70' : 'text-text-muted'} />
          }
        </div>
        <div>
          <p className="text-sm text-text-primary font-medium">
            {funnelData ? 'Funnel Tracker data available for reference' : 'No funnel data synced yet'}
          </p>
          <p className="text-xs text-text-muted mt-0.5">
            {loading
              ? 'Loading…'
              : funnelData
                ? `Last synced: ${fmtSyncDate(funnelData.synced_at)} · Range: ${funnelData.since} – ${funnelData.until}. Enter baseline values manually below.`
                : 'Run a sync in Funnel Tracker first, then enter your baseline values below.'
            }
          </p>
        </div>
      </div>

      {/* Table */}
      <div className="bg-dark-card border border-dark-border rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-dark-border">
          <p className="text-xs font-bold uppercase tracking-widest text-text-secondary">Funnel KPI Tracker</p>
        </div>

        <table className="w-full">
          <thead>
            <tr className="border-b border-dark-border bg-dark-bg/40">
              <th className="text-left text-text-muted text-xs font-semibold px-6 py-3 w-[45%]">Funnel Stage</th>
              <th className="text-center text-text-muted text-xs font-semibold px-6 py-3 w-[27.5%]">Baseline %</th>
              <th className="text-center text-text-muted text-xs font-semibold px-6 py-3 w-[27.5%]">Target %</th>
            </tr>
          </thead>
          <tbody>
            {STEP_LABELS.map((step, i) => {
              const baseline = baselines[i];
              const target = targets[i] ?? 0;
              const meetsTarget = baseline > 0 && baseline >= target;
              const belowTarget = baseline > 0 && baseline < target;

              return (
                <tr key={i} className="border-b border-dark-border last:border-0 hover:bg-dark-hover/50 transition-colors">
                  {/* Stage label */}
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-2">
                      <ChevronRight size={14} className="text-text-muted/40 shrink-0" />
                      <span className="text-sm font-medium" style={{ color: step.fromColor }}>{step.from}</span>
                      <span className="text-text-muted text-sm">→</span>
                      <span className="text-sm font-medium" style={{ color: step.toColor }}>{step.to}</span>
                    </div>
                  </td>

                  {/* Baseline — manually editable, color-coded vs target */}
                  <td className="px-6 py-4">
                    <div className="flex items-center justify-center">
                      <input
                        type="number"
                        value={baseline || ''}
                        onChange={e => setBaseline(i, e.target.value)}
                        placeholder="0.00"
                        min={0}
                        max={100}
                        step={0.01}
                        className={`w-full max-w-[160px] border rounded-md px-3 py-2.5 text-center text-sm font-semibold outline-none transition-colors ${
                          meetsTarget
                            ? 'bg-brand-green/10 border-brand-green/40 text-brand-green focus:border-brand-green'
                            : belowTarget
                              ? 'bg-red-500/8 border-red-500/30 text-red-400 focus:border-red-400'
                              : 'bg-dark-bg border-dark-border text-text-primary focus:border-brand-green'
                        }`}
                      />
                    </div>
                  </td>

                  {/* Target — manually editable */}
                  <td className="px-6 py-4">
                    <div className="flex items-center justify-center">
                      <input
                        type="number"
                        value={target || ''}
                        onChange={e => setTarget(i, e.target.value)}
                        placeholder="0.00"
                        min={0}
                        max={100}
                        step={0.01}
                        className="w-full max-w-[160px] bg-dark-bg border border-dark-border rounded-md px-3 py-2.5 text-center text-sm text-text-primary font-semibold outline-none focus:border-brand-green transition-colors"
                      />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="px-6 py-3 border-t border-dark-border bg-dark-bg/30">
          <p className="text-xs text-text-muted">
            Both Baseline % and Target % are manually entered. Baseline turns green when it meets or exceeds target. Save the plan to persist values.
          </p>
        </div>
      </div>
    </div>
  );
}

// ---- Main page ----

const clientId = 'cheeky-denver';

export default function MediaPlanner() {
  const [activeTab, setActiveTab] = useState<'overview' | 'budget' | 'funnel'>('overview');
  const [plan, setPlan] = useState<MediaPlanData>(DEFAULT_PLAN);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    get<MediaPlanData | null>(`/media-plan?clientId=${clientId}`)
      .then(data => {
        if (data) setPlan(data);
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await put(`/media-plan?clientId=${clientId}`, plan);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  const update = useCallback((patch: Partial<MediaPlanData>) => {
    setPlan(prev => ({ ...prev, ...patch }));
  }, []);

  if (!loaded) return (
    <div className="flex flex-col h-screen">
      <Header breadcrumb={['Cheeky Denver']} />
      <div className="flex-1 flex items-center justify-center ml-[200px]">
        <p className="text-text-muted text-sm">Loading…</p>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col h-screen">
      <Header breadcrumb={['Cheeky Denver']} />
      <div className="flex-1 overflow-y-auto p-8 ml-[200px]">
        {/* Page header */}
        <div className="flex items-start justify-between mb-6">
          <div>
            <h1 className="text-2xl font-semibold text-text-primary">Media Planner</h1>
            <p className="text-text-secondary text-sm mt-0.5">Campaign planning, budget allocation &amp; creative scheduling</p>
          </div>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-2 px-4 py-2 bg-brand-green text-dark-bg rounded-md text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            <Save size={14} />
            {saving ? 'Saving…' : saved ? 'Saved!' : 'Save Plan'}
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 mb-6 bg-dark-card border border-dark-border rounded-lg p-1 w-fit">
          {([
            { key: 'overview', label: 'Campaign Overview' },
            { key: 'budget',   label: 'Budget Allocation' },
            { key: 'funnel',   label: 'Funnel KPIs' },
          ] as const).map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${
                activeTab === tab.key
                  ? 'bg-dark-hover text-text-primary'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── Campaign Overview Tab ── */}
        {activeTab === 'overview' && (
          <div className="max-w-4xl space-y-6">
            <div className="bg-dark-card border border-dark-border rounded-lg p-6">
              <h2 className="text-[10px] font-bold uppercase tracking-widest text-text-secondary mb-5">Campaign Overview</h2>

              <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                <TextField label="Client" value={plan.client} onChange={v => update({ client: v })} placeholder="Client name" />
                <TextArea label="Campaign Name" value={plan.campaign_name} onChange={v => update({ campaign_name: v })} rows={1} placeholder="e.g. Cheeky Denver — Meta Conversion Optimization (Mar–May 2026)" />
                <TextArea label="Primary Channel" value={plan.primary_channel} onChange={v => update({ primary_channel: v })} rows={1} placeholder="Meta (FB/IG)" />
                <TextArea label="Primary KPI" value={plan.primary_kpi} onChange={v => update({ primary_kpi: v })} rows={1} placeholder="e.g. Cost per Consult Fee Paid" />
                <DateField label="Start Date" value={plan.start_date} onChange={v => update({ start_date: v })} />
                <DateField label="End Date" value={plan.end_date} onChange={v => update({ end_date: v })} />
                <TextArea label="Creative Refresh Cadence" value={plan.creative_refresh_cadence} onChange={v => update({ creative_refresh_cadence: v })} rows={1} placeholder="e.g. Every 2–3 weeks" />
                <TextArea label="Reporting Cadence" value={plan.reporting_cadence} onChange={v => update({ reporting_cadence: v })} rows={1} placeholder="e.g. Bi-weekly calls + monthly report" />
                <TextArea label="Account Manager" value={plan.account_manager} onChange={v => update({ account_manager: v })} rows={1} placeholder="Name (Agency)" />
                <TextArea label="Client Contact" value={plan.client_contact} onChange={v => update({ client_contact: v })} rows={1} placeholder="Name (Role)" />
              </div>

              <div className="mt-4 space-y-4">
                <TextArea label="Objective" value={plan.objective} onChange={v => update({ objective: v })} rows={2} placeholder="Campaign objective…" />
                <TextArea label="Secondary Channels" value={plan.secondary_channels} onChange={v => update({ secondary_channels: v })} rows={1} placeholder="e.g. GoHighLevel, Google" />
                <TextArea label="Target Audience" value={plan.target_audience} onChange={v => update({ target_audience: v })} rows={2} placeholder="e.g. Women 25–55 in Denver metro; interests in skincare/aesthetics…" />
                <TextArea label="Secondary KPIs" value={plan.secondary_kpis} onChange={v => update({ secondary_kpis: v })} rows={1} placeholder="e.g. CPL; Consultation rate; Bookings" />
                <TextArea label="Optimization Event" value={plan.optimization_event} onChange={v => update({ optimization_event: v })} rows={1} placeholder="e.g. Consult Fee Payment (Purchase event)" />
              </div>

              <div className="mt-4 max-w-xs">
                <label className="block text-text-secondary text-xs mb-1.5 uppercase tracking-wider">Total Monthly Budget ($)</label>
                <input
                  type="number"
                  value={plan.total_monthly_budget}
                  onChange={e => update({ total_monthly_budget: Number(e.target.value) || 0 })}
                  className="w-full bg-dark-bg border border-dark-border rounded-md px-3 py-2.5 text-text-primary text-sm outline-none focus:border-brand-green transition-colors"
                />
              </div>
            </div>

            {/* Channel Budget Allocation */}
            <ChannelAllocationSection
              channels={plan.channels}
              totalBudget={plan.total_monthly_budget}
              onChange={channels => update({ channels })}
            />
          </div>
        )}

        {/* ── Budget Allocation Tab ── */}
        {activeTab === 'budget' && <BudgetAllocationTab plan={plan} />}

        {/* ── Funnel KPIs Tab ── */}
        {activeTab === 'funnel' && <FunnelKPIsTab plan={plan} onChange={setPlan} />}
      </div>
    </div>
  );
}
