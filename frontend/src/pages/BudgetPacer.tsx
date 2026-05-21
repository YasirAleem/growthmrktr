import { useState, useEffect, useCallback } from 'react';
import { RefreshCw, ChevronRight } from 'lucide-react';
import Header from '../components/layout/Header';
import Badge from '../components/ui/Badge';
import ProgressBar from '../components/ui/ProgressBar';
import SyncModal from '../components/ui/SyncModal';
import KPISelector, { type KPIDef } from '../components/ui/KPISelector';
import { get, put } from '../api/client';
import type { BudgetData, KPIData, Integration } from '../types';

const fmt$ = (n: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(n);
const fmtInt = (n: number) =>
  new Intl.NumberFormat('en-US').format(Math.round(n));
const fmtPct = (n: number) => `${n.toFixed(2)}%`;
const fmtX = (n: number) => `${n.toFixed(2)}x`;

function kpiValue(key: string, kpis: KPIData): string {
  switch (key) {
    case 'spend':       return fmt$(kpis.spend);
    case 'impressions': return fmtInt(kpis.impressions);
    case 'reach':       return fmtInt(kpis.reach);
    case 'frequency':   return kpis.frequency.toFixed(2);
    case 'link_clicks': return fmtInt(kpis.link_clicks);
    case 'ctr':         return fmtPct(kpis.ctr);
    case 'cpc':         return kpis.cpc > 0 ? fmt$(kpis.cpc) : '—';
    case 'cpm':         return fmt$(kpis.cpm);
    case 'leads':       return fmtInt(kpis.leads);
    case 'cpl':         return kpis.cpl > 0 ? fmt$(kpis.cpl) : '—';
    case 'cpa':         return kpis.cpa > 0 ? fmt$(kpis.cpa) : '—';
    case 'adj_cpa':     return kpis.adj_cpa > 0 ? fmt$(kpis.adj_cpa) : '—';
    case 'roas':        return kpis.roas > 0 ? fmtX(kpis.roas) : '—';
    case 'adj_roas':    return kpis.adj_roas > 0 ? fmtX(kpis.adj_roas) : '—';
    case 'hook_rate':   return fmtPct(kpis.hook_rate);
    default:            return '—';
  }
}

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

export default function BudgetPacer() {
  const [data, setData] = useState<BudgetData | null>(null);
  const [kpis, setKpis] = useState<KPIData | null>(null);
  const [activeTab, setActiveTab] = useState<'meta' | 'manage'>('meta');
  const [monthlyBudget, setMonthlyBudget] = useState('');
  const [spentToDate, setSpentToDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [showSyncModal, setShowSyncModal] = useState(false);
  const [adAccountId, setAdAccountId] = useState('');
  const [since, setSince] = useState(firstOfMonthISO());
  const [until, setUntil] = useState(todayISO());
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState('');
  const [kpiConfig, setKpiConfig] = useState<KPIDef[]>([]);
  const clientId = 'cheeky-denver';
  const KPI_CACHE_KEY = `kpi_cache_${clientId}`;

  const loadBudget = useCallback(async () => {
    const d = await get<BudgetData>(`/budget/${clientId}`);
    setData(d);
    setMonthlyBudget(String(d.monthly_budget));
    setSpentToDate(String(d.spent_to_date));
  }, []);

  useEffect(() => {
    loadBudget();
    // Restore last KPIs from cache
    try {
      const cached = localStorage.getItem(KPI_CACHE_KEY);
      if (cached) {
        const { kpis: cachedKpis, since: cachedSince, until: cachedUntil } = JSON.parse(cached);
        setKpis(cachedKpis);
        setSince(cachedSince);
        setUntil(cachedUntil);
      }
    } catch {}
    // Load saved ad account ID from integration
    get<Integration>(`/integrations/meta?clientId=${clientId}`)
      .then(d => { if (d.ad_account_id) setAdAccountId(d.ad_account_id); })
      .catch(() => {});
  }, [loadBudget, KPI_CACHE_KEY]);

  const fetchKPIs = useCallback(async (accountId: string, s: string, u: string) => {
    if (!accountId) return;
    setFetching(true);
    setFetchError('');
    try {
      const params = new URLSearchParams({ clientId, since: s, until: u, adAccountId: accountId });
      const result = await get<KPIData>(`/meta/kpis?${params}`);
      setKpis(result);
      // Persist so KPIs survive tab navigation
      try {
        localStorage.setItem(KPI_CACHE_KEY, JSON.stringify({ kpis: result, since: s, until: u }));
      } catch {}
      await loadBudget();
    } catch (err: any) {
      setFetchError(err?.message || 'Failed to fetch data');
    } finally {
      setFetching(false);
    }
  }, [clientId, loadBudget]);

  const handleApplyDateRange = () => fetchKPIs(adAccountId, since, until);

  const handleSync = async (syncAccountId: string, syncSince: string, syncUntil: string) => {
    setAdAccountId(syncAccountId);
    setSince(syncSince);
    setUntil(syncUntil);
    await fetchKPIs(syncAccountId, syncSince, syncUntil);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await put(`/budget/${clientId}`, {
        monthly_budget: parseFloat(monthlyBudget),
        spent_to_date: parseFloat(spentToDate),
      });
      await loadBudget();
    } finally {
      setSaving(false);
    }
  };

  const fmt = (n: number) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);

  return (
    <div className="flex flex-col h-screen">
      <Header breadcrumb={['Cheeky Denver']} />
      <div className="flex-1 overflow-y-auto p-8 ml-[200px]">
        {/* Title */}
        <div className="flex items-start justify-between mb-6">
          <div>
            <h1 className="text-2xl font-semibold text-text-primary">Budget Pacer</h1>
            <p className="text-text-secondary text-sm mt-0.5">Paid media pacing &amp; performance tracker</p>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 mb-6">
          <button
            onClick={() => setActiveTab('meta')}
            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-colors ${
              activeTab === 'meta'
                ? 'bg-brand-green text-dark-bg'
                : 'bg-dark-card border border-dark-border text-text-secondary hover:text-text-primary'
            }`}
          >
            <span className="text-xs font-bold">f</span> Meta Ads
          </button>
          <button
            onClick={() => setActiveTab('manage')}
            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-colors ${
              activeTab === 'manage'
                ? 'bg-brand-green text-dark-bg'
                : 'bg-dark-card border border-dark-border text-text-secondary hover:text-text-primary'
            }`}
          >
            ⚙ Manage
          </button>
        </div>

        {/* Toolbar */}
        <div className="flex items-center gap-3 mb-6 flex-wrap">
          {/* Sync from Meta */}
          <button
            onClick={() => setShowSyncModal(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-md border border-dark-border text-text-secondary hover:text-text-primary hover:bg-dark-hover text-sm transition-colors whitespace-nowrap"
          >
            <RefreshCw size={14} />
            Sync from Meta
          </button>

          {/* Divider */}
          <div className="w-px h-5 bg-dark-border" />

          {/* Date range picker */}
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={since}
              max={until}
              onChange={e => setSince(e.target.value)}
              style={{ colorScheme: 'dark' }}
              className="bg-dark-card border border-dark-border rounded-md px-3 py-1.5 text-text-primary text-sm outline-none focus:border-brand-green transition-colors"
            />
            <ChevronRight size={13} className="text-text-muted" />
            <input
              type="date"
              value={until}
              min={since}
              onChange={e => setUntil(e.target.value)}
              style={{ colorScheme: 'dark' }}
              className="bg-dark-card border border-dark-border rounded-md px-3 py-1.5 text-text-primary text-sm outline-none focus:border-brand-green transition-colors"
            />
            <button
              onClick={handleApplyDateRange}
              disabled={fetching || !adAccountId}
              title={!adAccountId ? 'Sync from Meta first to connect an ad account' : ''}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-dark-card border border-dark-border text-text-secondary hover:text-text-primary hover:bg-dark-hover text-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <RefreshCw size={13} className={fetching ? 'animate-spin' : ''} />
              Apply
            </button>
          </div>

          {kpis && (
            <span className="text-text-muted text-xs">
              Showing: {fmtDateLabel(kpis.since)} – {fmtDateLabel(kpis.until)}
            </span>
          )}

          {fetchError && (
            <span className="text-red-400 text-xs">{fetchError}</span>
          )}

          {data?.synced_at && (
            <span className="text-text-muted text-xs ml-auto whitespace-nowrap">
              ↻ Last synced: {new Date(data.synced_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
        </div>

        {/* Sync Modal */}
        {showSyncModal && (
          <SyncModal
            clientId={clientId}
            onClose={() => setShowSyncModal(false)}
            onSync={handleSync}
          />
        )}

        {activeTab === 'meta' && data && (
          <div className="space-y-5 max-w-5xl">
            {/* Budget Configuration */}
            <div className="bg-dark-card border border-dark-border rounded-lg p-6">
              <h2 className="text-xs font-semibold text-text-secondary uppercase tracking-widest mb-4">Budget Configuration</h2>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-text-secondary text-sm mb-2 block">Monthly Budget</label>
                  <div className="flex items-center gap-2 bg-dark-bg border border-dark-border rounded-md px-3 py-2.5">
                    <span className="text-text-muted">$</span>
                    <input
                      type="number"
                      value={monthlyBudget}
                      onChange={e => setMonthlyBudget(e.target.value)}
                      className="bg-transparent text-text-primary flex-1 outline-none text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-text-secondary text-sm mb-2 block">Spent to Date</label>
                  <div className="flex items-center gap-2 bg-dark-bg border border-dark-border rounded-md px-3 py-2.5">
                    <span className="text-text-muted">$</span>
                    <input
                      type="number"
                      value={spentToDate}
                      onChange={e => setSpentToDate(e.target.value)}
                      className="bg-transparent text-text-primary flex-1 outline-none text-sm"
                    />
                  </div>
                </div>
              </div>
              {(monthlyBudget !== String(data.monthly_budget) || spentToDate !== String(data.spent_to_date)) && (
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="mt-4 px-4 py-2 bg-brand-green text-dark-bg rounded-md text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              )}
            </div>

            {/* Budget Pacing */}
            <div className="bg-dark-card border border-dark-border rounded-lg p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xs font-semibold text-text-secondary uppercase tracking-widest">Budget Pacing</h2>
                <Badge status={data.status} />
              </div>

              <div className="grid grid-cols-3 gap-6 mb-6">
                <div>
                  <p className="text-text-secondary text-xs mb-1">Monthly Budget</p>
                  <p className="text-text-primary text-xl font-semibold">{fmt(data.monthly_budget)}</p>
                </div>
                <div>
                  <p className="text-text-secondary text-xs mb-1">Spent to Date</p>
                  <p className="text-text-primary text-xl font-semibold">{fmt(data.spent_to_date)}</p>
                </div>
                <div>
                  <p className="text-text-secondary text-xs mb-1">Remaining</p>
                  <p className="text-text-primary text-xl font-semibold">{fmt(data.remaining)}</p>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-text-secondary">
                  <span>Spend Progress</span>
                  <span>{((data.spent_to_date / data.monthly_budget) * 100).toFixed(1)}%</span>
                </div>
                <ProgressBar
                  value={(data.spent_to_date / data.monthly_budget) * 100}
                  idealMarker={(data.day_of_month / data.days_in_month) * 100}
                  color={data.status === 'Overpacing' ? 'green' : data.status === 'Underpacing' ? 'yellow' : 'green'}
                />
                <div className="flex items-center justify-between text-xs text-text-muted">
                  <span>Day {data.day_of_month} of {data.days_in_month}</span>
                  <span>Ideal: {fmt(data.monthly_budget * (data.day_of_month / data.days_in_month))}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-6 mt-6 pt-6 border-t border-dark-border">
                <div>
                  <p className="text-text-secondary text-xs mb-1">Pace Rate</p>
                  <p className={`text-xl font-semibold ${data.status === 'Overpacing' ? 'text-brand-green' : data.status === 'Underpacing' ? 'text-brand-yellow' : 'text-brand-green'}`}>
                    {(data.pace_rate * 100).toFixed(1)}%
                  </p>
                </div>
                <div>
                  <p className="text-text-secondary text-xs mb-1">Rec. Daily Spend</p>
                  <p className="text-text-primary text-xl font-semibold">{fmt(data.rec_daily_spend)}</p>
                </div>
              </div>
            </div>

            {/* Performance KPIs */}
            {kpis && (
              <>
                {kpis.source === 'mock' && (
                  <div className="flex items-center gap-2 bg-brand-yellow/10 border border-brand-yellow/30 rounded-lg px-4 py-3">
                    <span className="text-brand-yellow text-sm">⚠</span>
                    <p className="text-brand-yellow text-xs">
                      Showing <strong>demo data</strong> — Meta Ads integration not connected or credentials invalid.{' '}
                      <a href="/integrations" className="underline font-medium">Set up in Integrations →</a>
                    </p>
                  </div>
                )}
                <div className="bg-dark-card border border-dark-border rounded-lg p-6">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <h2 className="text-xs font-semibold text-text-secondary uppercase tracking-widest">Performance KPIs</h2>
                      <span className="text-text-muted text-xs">
                        {new Date(kpis.since + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                        {' – '}
                        {new Date(kpis.until + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                      </span>
                    </div>
                    <KPISelector onChange={setKpiConfig} />
                  </div>
                  <div className="grid grid-cols-5 gap-3">
                    {kpiConfig.filter(k => k.visible).map(k => (
                      <div key={k.key} className="bg-dark-bg border border-dark-border rounded-lg p-4">
                        <p className="text-text-muted text-xs mb-1.5">{k.label}</p>
                        <p className="text-text-primary text-lg font-semibold leading-none">{kpiValue(k.key, kpis)}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Campaign Summary */}
                {kpis.campaigns.length > 0 && (
                  <div className="bg-dark-card border border-dark-border rounded-lg p-6">
                    <h2 className="text-xs font-semibold text-text-secondary uppercase tracking-widest mb-4">Campaign Summary</h2>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-dark-border">
                            {['Campaign', 'Spend', 'Impr.', 'Reach', 'Link Clicks', 'CTR', 'CPC', 'Conv.', 'CPL', 'CPM', 'ROAS', 'Freq.'].map(h => (
                              <th key={h} className="text-left text-text-muted text-xs font-medium pb-3 pr-4 whitespace-nowrap">{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {kpis.campaigns.map(c => (
                            <tr key={c.id} className="border-b border-dark-border last:border-0 hover:bg-dark-hover transition-colors">
                              <td className="py-3 pr-4 text-text-primary max-w-[200px] truncate" title={c.name}>{c.name}</td>
                              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{fmt$(c.spend)}</td>
                              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{fmtInt(c.impressions)}</td>
                              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{fmtInt(c.reach)}</td>
                              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{fmtInt(c.link_clicks)}</td>
                              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{fmtPct(c.ctr)}</td>
                              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{c.cpc > 0 ? fmt$(c.cpc) : '—'}</td>
                              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{fmtInt(c.conversions)}</td>
                              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{c.cpl > 0 ? fmt$(c.cpl) : '—'}</td>
                              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{fmt$(c.cpm)}</td>
                              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{c.roas > 0 ? fmtX(c.roas) : '—'}</td>
                              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{c.frequency.toFixed(2)}</td>
                            </tr>
                          ))}
                          {/* Totals row */}
                          <tr className="bg-dark-hover border-t-2 border-dark-border">
                            <td className="py-3 pr-4 text-text-primary font-semibold text-xs uppercase">Totals</td>
                            <td className="py-3 pr-4 text-text-primary font-semibold whitespace-nowrap">{fmt$(kpis.campaigns.reduce((s, c) => s + c.spend, 0))}</td>
                            <td className="py-3 pr-4 text-text-primary font-semibold whitespace-nowrap">{fmtInt(kpis.campaigns.reduce((s, c) => s + c.impressions, 0))}</td>
                            <td className="py-3 pr-4 text-text-primary font-semibold whitespace-nowrap">{fmtInt(kpis.campaigns.reduce((s, c) => s + c.reach, 0))}</td>
                            <td className="py-3 pr-4 text-text-primary font-semibold whitespace-nowrap">{fmtInt(kpis.campaigns.reduce((s, c) => s + c.link_clicks, 0))}</td>
                            <td className="py-3 pr-4 text-text-muted" colSpan={7}></td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </>
            )}

            {!kpis && (
              <div className="bg-dark-card border border-dark-border rounded-lg p-8 text-center">
                <p className="text-text-muted text-sm">Select a date range and click <strong className="text-text-secondary">Sync from Meta</strong> to load performance data.</p>
              </div>
            )}
          </div>
        )}

        {activeTab === 'manage' && (
          <div className="bg-dark-card border border-dark-border rounded-lg p-6 max-w-4xl">
            <p className="text-text-secondary text-sm">Campaign management settings coming soon.</p>
          </div>
        )}
      </div>
    </div>
  );
}
