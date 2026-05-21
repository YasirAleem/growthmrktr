import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { RefreshCw, ChevronRight, ChevronUp, ChevronDown as ChevronDownIcon, TrendingUp, Eye, Sparkles } from 'lucide-react';
import Header from '../components/layout/Header';
import SyncModal from '../components/ui/SyncModal';
import { get } from '../api/client';
import type { Integration } from '../types';

// ---- Types ----

interface AdRow {
  ad_name: string;
  campaign_name: string;
  spend: number;
  impressions: number;
  link_clicks: number;
  reach: number;
  video_views: number;
  ctr: number;
  cpc: number;
  conversions: number;
  cpa: number | null;
  roas: number | null;
  hook_rate: number;
}

interface CampaignRow {
  campaign_id: string;
  campaign_name: string;
  spend: number;
  impressions: number;
  link_clicks: number;
  reach: number;
  ctr: number;
  cpc: number;
  cpm: number;
  conversions: number;
  cpa: number | null;
  roas: number | null;
  hook_rate: number;
  frequency: number;
}

interface InsightsData {
  ads: AdRow[];
  campaigns: CampaignRow[];
  since: string;
  until: string;
  hasData: boolean;
}

interface PeriodMetrics {
  spend: number;
  conversions: number;
  cpl: number | null;
  link_clicks: number;
  cpc: number;
  ctr: number;
  impressions: number;
  cpm: number;
}

interface TrendData {
  periods: { label: string; since: string; until: string }[];
  campaign_names: string[];
  data: Record<string, (PeriodMetrics | null)[]>;
  totals: PeriodMetrics[];
}

// ---- Formatters ----

const fmt$ = (n: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(n);
const fmtInt = (n: number) => new Intl.NumberFormat('en-US').format(Math.round(n));
const fmtPct = (n: number) => `${n.toFixed(2)}%`;
const fmtX = (n: number) => `${n.toFixed(2)}x`;

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function firstOfMonthISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

// ---- Sortable table header ----

type SortDir = 'asc' | 'desc';
function useSortable<T>(rows: T[], defaultKey: keyof T) {
  const [sortKey, setSortKey] = useState<keyof T>(defaultKey);
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  const toggle = (key: keyof T) => {
    if (key === sortKey) setSortDir(d => d === 'desc' ? 'asc' : 'desc');
    else { setSortKey(key); setSortDir('desc'); }
  };

  const sorted = [...rows].sort((a, b) => {
    const av = a[sortKey] as any;
    const bv = b[sortKey] as any;
    if (av === null || av === undefined) return 1;
    if (bv === null || bv === undefined) return -1;
    return sortDir === 'desc' ? (bv > av ? 1 : -1) : (av > bv ? 1 : -1);
  });

  return { sorted, sortKey, sortDir, toggle };
}

function SortIcon({ active, dir }: { active: boolean; dir: SortDir }) {
  if (!active) return <span className="text-text-muted opacity-30 ml-1">↕</span>;
  return dir === 'desc'
    ? <ChevronDownIcon size={11} className="inline ml-1 text-brand-green" />
    : <ChevronUp size={11} className="inline ml-1 text-brand-green" />;
}

// ---- Component ----

const clientId = 'cheeky-denver';
const CACHE_KEY = `ad_insights_cache_${clientId}`;

export default function AdInsights() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<'campaigns' | 'ads' | 'wow' | 'mom'>('campaigns');
  const [since, setSince] = useState(firstOfMonthISO());
  const [until, setUntil] = useState(todayISO());
  const [data, setData] = useState<InsightsData | null>(null);
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState('');
  const [showSyncModal, setShowSyncModal] = useState(false);
  const [adAccountId, setAdAccountId] = useState('');
  // WoW trend state
  const [wowWeeks, setWowWeeks] = useState(4);
  const [wowData, setWowData] = useState<TrendData | null>(null);
  const [wowFetching, setWowFetching] = useState(false);
  const [wowError, setWowError] = useState('');
  // MoM trend state
  const [momSince, setMomSince] = useState(() => {
    const d = new Date(); d.setMonth(d.getMonth() - 5); d.setDate(1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [momUntil, setMomUntil] = useState(todayISO());
  const [momData, setMomData] = useState<TrendData | null>(null);
  const [momFetching, setMomFetching] = useState(false);
  const [momError, setMomError] = useState('');
  // Restore cache + load account id on mount
  useEffect(() => {
    try {
      const cached = localStorage.getItem(CACHE_KEY);
      if (cached) {
        const { data: cachedData, since: s, until: u } = JSON.parse(cached);
        setData(cachedData);
        setSince(s);
        setUntil(u);
      }
    } catch {}
    get<Integration>(`/integrations/meta?clientId=${clientId}`)
      .then(d => { if (d.ad_account_id) setAdAccountId(d.ad_account_id); })
      .catch(() => {});
  }, []);

  const loadInsights = useCallback(async (s: string, u: string) => {
    setFetching(true);
    setFetchError('');
    try {
      const params = new URLSearchParams({ clientId, since: s, until: u });
      const result = await get<InsightsData>(`/meta/ad-insights?${params}`);
      setData(result);
      try { localStorage.setItem(CACHE_KEY, JSON.stringify({ data: result, since: s, until: u })); } catch {}
    } catch (err: any) {
      setFetchError(err?.message || 'Failed to load insights');
    } finally {
      setFetching(false);
    }
  }, []);

  const loadWow = useCallback(async (weeks: number) => {
    setWowFetching(true); setWowError('');
    try {
      const params = new URLSearchParams({ clientId, weeks: String(weeks) });
      const result = await get<TrendData>(`/meta/wow-trend?${params}`);
      setWowData(result);
    } catch (err: any) { setWowError(err?.message || 'Failed to load WoW trend'); }
    finally { setWowFetching(false); }
  }, []);

  const loadMom = useCallback(async (s: string, u: string) => {
    setMomFetching(true); setMomError('');
    try {
      const params = new URLSearchParams({ clientId, since: s, until: u });
      const result = await get<TrendData>(`/meta/mom-trend?${params}`);
      setMomData(result);
    } catch (err: any) { setMomError(err?.message || 'Failed to load MoM trend'); }
    finally { setMomFetching(false); }
  }, []);

  const handleApply = () => loadInsights(since, until);

  const handleSync = async (syncAccountId: string, syncSince: string, syncUntil: string) => {
    setAdAccountId(syncAccountId);
    setSince(syncSince);
    setUntil(syncUntil);
    // First sync KPIs (which stores ad-level data), then load insights
    setFetching(true);
    setFetchError('');
    try {
      const kpiParams = new URLSearchParams({ clientId, since: syncSince, until: syncUntil, adAccountId: syncAccountId });
      await get(`/meta/kpis?${kpiParams}`);
      await loadInsights(syncSince, syncUntil);
    } catch (err: any) {
      setFetchError(err?.message || 'Sync failed');
      setFetching(false);
    }
  };

  // Campaign sort
  const campSort = useSortable<CampaignRow>(data?.campaigns || [], 'spend');
  // Ad sort
  const adSort = useSortable<AdRow>(data?.ads || [], 'spend');

  const isEmpty = data && !data.hasData;

  return (
    <div className="flex flex-col h-screen">
      <Header breadcrumb={['Cheeky Denver']} />
      <div className="flex-1 overflow-y-auto p-8 ml-[200px]">
        {/* Title */}
        <div className="mb-6">
          <h1 className="text-2xl font-semibold text-text-primary">Ad Performance</h1>
          <p className="text-text-secondary text-sm mt-0.5">Campaign performance, ad-level insights &amp; trend analysis</p>
        </div>

        {/* Toolbar */}
        <div className="flex items-center gap-3 mb-6 flex-wrap">
          <button
            onClick={() => setShowSyncModal(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-md border border-dark-border text-text-secondary hover:text-text-primary hover:bg-dark-hover text-sm transition-colors whitespace-nowrap"
          >
            <RefreshCw size={14} />
            Sync from Meta
          </button>

          <div className="w-px h-5 bg-dark-border" />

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
              onClick={handleApply}
              disabled={fetching}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-dark-card border border-dark-border text-text-secondary hover:text-text-primary hover:bg-dark-hover text-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <RefreshCw size={13} className={fetching ? 'animate-spin' : ''} />
              Apply
            </button>
          </div>

          {fetchError && <span className="text-red-400 text-xs">{fetchError}</span>}

          {/* Analyze with AI — only show when data is loaded */}
          {data && data.hasData && (
            <>
              <div className="w-px h-5 bg-dark-border" />
              <button
                onClick={() => navigate('/strategist', { state: { since, until } })}
                className="flex items-center gap-2 px-4 py-1.5 rounded-md border border-brand-green/40 bg-brand-green/10 text-brand-green hover:bg-brand-green/20 text-sm font-medium transition-colors whitespace-nowrap"
              >
                <Sparkles size={13} />
                Analyze with AI
              </button>
            </>
          )}
        </div>

        {showSyncModal && (
          <SyncModal
            clientId={clientId}
            onClose={() => setShowSyncModal(false)}
            onSync={handleSync}
          />
        )}

        {/* Tabs */}
        <div className="flex gap-2 mb-6">
          {([
            { key: 'campaigns' as const, label: 'Campaign View' },
            { key: 'ads' as const, label: 'Ad View' },
            { key: 'wow' as const, label: 'WoW Trend' },
            { key: 'mom' as const, label: 'MoM Trend' },
          ]).map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                activeTab === tab.key
                  ? 'bg-brand-green text-dark-bg'
                  : 'bg-dark-card border border-dark-border text-text-secondary hover:text-text-primary'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Campaign / Ad view */}
        {(activeTab === 'campaigns' || activeTab === 'ads') && (
          <>
            {!data && !fetching && (
              <div className="bg-dark-card border border-dark-border rounded-lg p-10 text-center max-w-2xl">
                <p className="text-text-muted text-sm">
                  Select a date range and click <strong className="text-text-secondary">Apply</strong>, or{' '}
                  <strong className="text-text-secondary">Sync from Meta</strong> to fetch the latest data.
                </p>
              </div>
            )}
            {fetching && !data && (
              <div className="bg-dark-card border border-dark-border rounded-lg p-10 text-center max-w-2xl">
                <RefreshCw size={20} className="animate-spin text-brand-green mx-auto mb-3" />
                <p className="text-text-muted text-sm">Loading insights…</p>
              </div>
            )}
            {isEmpty && (
              <div className="bg-dark-card border border-dark-border rounded-lg p-10 text-center max-w-2xl">
                <p className="text-text-muted text-sm">
                  No data stored for this date range. Use <strong className="text-text-secondary">Sync from Meta</strong> to fetch it.
                </p>
              </div>
            )}
            {data && data.hasData && (
              <div className="space-y-5 max-w-full">
                <SummaryBar data={data} />
                {activeTab === 'campaigns' && (
                  <div className="bg-dark-card border border-dark-border rounded-lg p-6">
                    <h2 className="text-xs font-semibold text-text-secondary uppercase tracking-widest mb-4">
                      Campaign Breakdown
                      <span className="ml-2 text-text-muted font-normal normal-case">{data.since} – {data.until}</span>
                    </h2>
                    {campSort.sorted.length === 0
                      ? <p className="text-text-muted text-sm">No campaign data for this range.</p>
                      : <CampaignTable rows={campSort.sorted} sortKey={campSort.sortKey} sortDir={campSort.sortDir} onSort={campSort.toggle} />
                    }
                  </div>
                )}
                {activeTab === 'ads' && (
                  <>
                    {data.ads.length > 0 && <AdLevelInsights ads={data.ads} />}
                    <div className="bg-dark-card border border-dark-border rounded-lg p-6">
                      <h2 className="text-xs font-semibold text-text-secondary uppercase tracking-widest mb-4">
                        Ad Breakdown
                        <span className="ml-2 text-text-muted font-normal normal-case">{data.since} – {data.until}</span>
                      </h2>
                      {adSort.sorted.length === 0
                        ? <p className="text-text-muted text-sm">No ad-level data for this range. Try syncing from Meta.</p>
                        : <AdTable rows={adSort.sorted} sortKey={adSort.sortKey} sortDir={adSort.sortDir} onSort={adSort.toggle} />
                      }
                    </div>
                  </>
                )}
              </div>
            )}
          </>
        )}

        {/* WoW Trend */}
        {activeTab === 'wow' && (
          <WowTrendTab
            weeks={wowWeeks}
            onWeeksChange={setWowWeeks}
            data={wowData}
            fetching={wowFetching}
            error={wowError}
            onLoad={() => loadWow(wowWeeks)}
          />
        )}

        {/* MoM Trend */}
        {activeTab === 'mom' && (
          <MomTrendTab
            since={momSince}
            until={momUntil}
            onSinceChange={setMomSince}
            onUntilChange={setMomUntil}
            data={momData}
            fetching={momFetching}
            error={momError}
            onLoad={() => loadMom(momSince, momUntil)}
          />
        )}
      </div>
    </div>
  );
}

// ---- Summary bar component ----

function SummaryBar({ data }: { data: InsightsData }) {
  const camps = data.campaigns;
  const totalSpend = camps.reduce((s, c) => s + c.spend, 0);
  const totalImpr = camps.reduce((s, c) => s + c.impressions, 0);
  const totalClicks = camps.reduce((s, c) => s + c.link_clicks, 0);
  const totalConv = camps.reduce((s, c) => s + c.conversions, 0);
  const ctr = totalImpr > 0 ? (totalClicks / totalImpr) * 100 : 0;
  const cpc = totalClicks > 0 ? totalSpend / totalClicks : 0;
  const cpl = totalConv > 0 ? totalSpend / totalConv : 0;

  const tiles = [
    { label: 'Spend', value: fmt$(totalSpend) },
    { label: 'Impressions', value: fmtInt(totalImpr) },
    { label: 'Link Clicks', value: fmtInt(totalClicks) },
    { label: 'CTR', value: fmtPct(ctr) },
    { label: 'CPC', value: cpc > 0 ? fmt$(cpc) : '—' },
    { label: 'Conversions', value: fmtInt(totalConv) },
    { label: 'CPL', value: cpl > 0 ? fmt$(cpl) : '—' },
  ];

  return (
    <div className="grid grid-cols-7 gap-3">
      {tiles.map(t => (
        <div key={t.label} className="bg-dark-card border border-dark-border rounded-lg p-4">
          <p className="text-text-muted text-xs mb-1.5">{t.label}</p>
          <p className="text-text-primary text-lg font-semibold leading-none">{t.value}</p>
        </div>
      ))}
    </div>
  );
}

// ---- Campaign table ----

type CampSortKey = keyof CampaignRow;

function CampaignTable({ rows, sortKey, sortDir, onSort }: {
  rows: CampaignRow[];
  sortKey: CampSortKey;
  sortDir: SortDir;
  onSort: (k: CampSortKey) => void;
}) {
  const cols: { key: CampSortKey; label: string }[] = [
    { key: 'spend',        label: 'Spend' },
    { key: 'impressions',  label: 'Impr.' },
    { key: 'reach',        label: 'Reach' },
    { key: 'link_clicks',  label: 'Link Clicks' },
    { key: 'ctr',          label: 'CTR' },
    { key: 'cpc',          label: 'CPC' },
    { key: 'cpm',          label: 'CPM' },
    { key: 'frequency',    label: 'Freq.' },
    { key: 'hook_rate',    label: 'Hook Rate' },
    { key: 'conversions',  label: 'Conv.' },
    { key: 'cpa',          label: 'CPA' },
    { key: 'roas',         label: 'ROAS' },
  ];

  const totSpend   = rows.reduce((s, r) => s + r.spend, 0);
  const totImpr    = rows.reduce((s, r) => s + r.impressions, 0);
  const totReach   = rows.reduce((s, r) => s + r.reach, 0);
  const totClicks  = rows.reduce((s, r) => s + r.link_clicks, 0);
  const totConv    = rows.reduce((s, r) => s + r.conversions, 0);

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-dark-border">
            <th className="text-left text-text-muted text-xs font-medium pb-3 pr-4 whitespace-nowrap">Campaign</th>
            {cols.map(c => (
              <th
                key={c.key}
                className="text-left text-text-muted text-xs font-medium pb-3 pr-4 whitespace-nowrap cursor-pointer hover:text-text-secondary select-none"
                onClick={() => onSort(c.key)}
              >
                {c.label}
                <SortIcon active={sortKey === c.key} dir={sortDir} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(c => (
            <tr key={c.campaign_id} className="border-b border-dark-border last:border-0 hover:bg-dark-hover transition-colors">
              <td className="py-3 pr-4 text-text-primary max-w-[220px] truncate" title={c.campaign_name}>{c.campaign_name}</td>
              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{fmt$(c.spend)}</td>
              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{fmtInt(c.impressions)}</td>
              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{fmtInt(c.reach)}</td>
              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{fmtInt(c.link_clicks)}</td>
              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{fmtPct(c.ctr)}</td>
              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{c.cpc > 0 ? fmt$(c.cpc) : '—'}</td>
              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{fmt$(c.cpm)}</td>
              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{c.frequency.toFixed(2)}</td>
              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{fmtPct(c.hook_rate)}</td>
              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{fmtInt(c.conversions)}</td>
              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{c.cpa !== null && c.cpa > 0 ? fmt$(c.cpa) : '—'}</td>
              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{c.roas !== null && c.roas > 0 ? fmtX(c.roas) : '—'}</td>
            </tr>
          ))}
          {/* Totals — 13 cols: Campaign + spend + impr + reach + clicks + 5 empty (ctr..hook) + conv + 2 empty (cpa,roas) */}
          <tr className="bg-dark-hover border-t-2 border-dark-border">
            <td className="py-3 pr-4 text-text-primary font-semibold text-xs uppercase">Totals</td>
            <td className="py-3 pr-4 text-text-primary font-semibold whitespace-nowrap">{fmt$(totSpend)}</td>
            <td className="py-3 pr-4 text-text-primary font-semibold whitespace-nowrap">{fmtInt(totImpr)}</td>
            <td className="py-3 pr-4 text-text-primary font-semibold whitespace-nowrap">{fmtInt(totReach)}</td>
            <td className="py-3 pr-4 text-text-primary font-semibold whitespace-nowrap">{fmtInt(totClicks)}</td>
            <td className="py-3 pr-4 text-text-muted" colSpan={5}></td>
            <td className="py-3 pr-4 text-text-primary font-semibold whitespace-nowrap">{fmtInt(totConv)}</td>
            <td className="py-3 pr-4" colSpan={2}></td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

// ---- Ad table ----

type AdSortKey = keyof AdRow;

function AdTable({ rows, sortKey, sortDir, onSort }: {
  rows: AdRow[];
  sortKey: AdSortKey;
  sortDir: SortDir;
  onSort: (k: AdSortKey) => void;
}) {
  const cols: { key: AdSortKey; label: string }[] = [
    { key: 'spend',       label: 'Spend' },
    { key: 'impressions', label: 'Impr.' },
    { key: 'reach',       label: 'Reach' },
    { key: 'link_clicks', label: 'Link Clicks' },
    { key: 'ctr',         label: 'CTR' },
    { key: 'cpc',         label: 'CPC' },
    { key: 'hook_rate',   label: 'Hook Rate' },
    { key: 'conversions', label: 'Conv.' },
    { key: 'cpa',         label: 'CPA' },
    { key: 'roas',        label: 'ROAS' },
  ];

  const totSpend  = rows.reduce((s, r) => s + r.spend, 0);
  const totImpr   = rows.reduce((s, r) => s + r.impressions, 0);
  const totReach  = rows.reduce((s, r) => s + r.reach, 0);
  const totClicks = rows.reduce((s, r) => s + r.link_clicks, 0);
  const totConv   = rows.reduce((s, r) => s + r.conversions, 0);

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-dark-border">
            <th className="text-left text-text-muted text-xs font-medium pb-3 pr-4 whitespace-nowrap">Ad</th>
            <th className="text-left text-text-muted text-xs font-medium pb-3 pr-4 whitespace-nowrap">Campaign</th>
            {cols.map(c => (
              <th
                key={c.key}
                className="text-left text-text-muted text-xs font-medium pb-3 pr-4 whitespace-nowrap cursor-pointer hover:text-text-secondary select-none"
                onClick={() => onSort(c.key)}
              >
                {c.label}
                <SortIcon active={sortKey === c.key} dir={sortDir} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-b border-dark-border last:border-0 hover:bg-dark-hover transition-colors">
              <td className="py-3 pr-4 text-text-primary max-w-[200px] truncate" title={row.ad_name}>{row.ad_name}</td>
              <td className="py-3 pr-4 text-text-muted max-w-[180px] truncate text-xs" title={row.campaign_name}>{row.campaign_name}</td>
              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{fmt$(row.spend)}</td>
              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{fmtInt(row.impressions)}</td>
              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{fmtInt(row.reach)}</td>
              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{fmtInt(row.link_clicks)}</td>
              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{fmtPct(row.ctr)}</td>
              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{row.cpc > 0 ? fmt$(row.cpc) : '—'}</td>
              <td className="py-3 pr-4 whitespace-nowrap">
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                  row.hook_rate >= 20 ? 'bg-brand-green/20 text-brand-green' :
                  row.hook_rate >= 10 ? 'bg-brand-yellow/20 text-brand-yellow' :
                  'bg-dark-bg text-text-secondary'
                }`}>
                  {fmtPct(row.hook_rate)}
                </span>
              </td>
              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{fmtInt(row.conversions)}</td>
              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{row.cpa !== null && row.cpa > 0 ? fmt$(row.cpa) : '—'}</td>
              <td className="py-3 pr-4 text-text-secondary whitespace-nowrap">{row.roas !== null && row.roas > 0 ? fmtX(row.roas) : '—'}</td>
            </tr>
          ))}
          {/* Totals — 12 cols: Ad+Camp(2) + spend + impr + reach + clicks + 3 empty (ctr,cpc,hook) + conv + 2 empty (cpa,roas) */}
          <tr className="bg-dark-hover border-t-2 border-dark-border">
            <td className="py-3 pr-4 text-text-primary font-semibold text-xs uppercase" colSpan={2}>Totals</td>
            <td className="py-3 pr-4 text-text-primary font-semibold whitespace-nowrap">{fmt$(totSpend)}</td>
            <td className="py-3 pr-4 text-text-primary font-semibold whitespace-nowrap">{fmtInt(totImpr)}</td>
            <td className="py-3 pr-4 text-text-primary font-semibold whitespace-nowrap">{fmtInt(totReach)}</td>
            <td className="py-3 pr-4 text-text-primary font-semibold whitespace-nowrap">{fmtInt(totClicks)}</td>
            <td className="py-3 pr-4 text-text-muted" colSpan={3}></td>
            <td className="py-3 pr-4 text-text-primary font-semibold whitespace-nowrap">{fmtInt(totConv)}</td>
            <td className="py-3 pr-4" colSpan={2}></td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

// ---- Ad-Level Insights (charts section) ----

const BAR_COLORS = [
  '#4ade80', '#60a5fa', '#fb923c', '#a78bfa', '#f87171',
  '#2dd4bf', '#facc15', '#f472b6', '#818cf8', '#34d399',
  '#f97316', '#06b6d4', '#84cc16', '#ec4899', '#8b5cf6',
];

function HorizontalBarChart({ items }: { items: { label: string; value: number; color: string }[] }) {
  const max = Math.max(...items.map(d => d.value), 0.001);

  return (
    <div className="space-y-2 mt-3">
      {items.map((item, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="text-text-muted text-[11px] text-right w-32 flex-shrink-0 truncate leading-tight" title={item.label}>
            {item.label}
          </span>
          <div className="flex-1 h-4 bg-dark-bg rounded-sm overflow-hidden">
            <div
              className="h-full rounded-sm"
              style={{ width: `${Math.max((item.value / max) * 100, 1)}%`, backgroundColor: item.color, transition: 'width 0.4s ease' }}
            />
          </div>
        </div>
      ))}
      {/* X-axis ticks */}
      <div className="flex ml-[8.5rem] text-[10px] text-text-muted mt-1">
        <span>0%</span>
        <span className="flex-1 text-center">{(max / 2).toFixed(1)}%</span>
        <span>{max.toFixed(1)}%</span>
      </div>
    </div>
  );
}

function TopPerformerCard({
  label, icon, ad, metricLabel, metricValue, secondaryLabel, secondaryValue,
}: {
  label: string;
  icon: React.ReactNode;
  ad: AdRow;
  metricLabel: string;
  metricValue: string;
  secondaryLabel: string;
  secondaryValue: string;
}) {
  return (
    <div className="bg-dark-card border border-dark-border rounded-lg p-5 flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <span className="text-brand-green">{icon}</span>
        <span className="text-[10px] font-bold uppercase tracking-widest text-brand-green">{label}</span>
      </div>
      <p className="text-text-primary font-semibold text-base leading-snug">{ad.ad_name}</p>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3">
        <div>
          <p className="text-text-muted text-[10px] uppercase tracking-wider mb-0.5">{metricLabel}</p>
          <p className="text-brand-green text-xl font-bold">{metricValue}</p>
        </div>
        <div>
          <p className="text-text-muted text-[10px] uppercase tracking-wider mb-0.5">{secondaryLabel}</p>
          <p className="text-text-primary text-xl font-bold">{secondaryValue}</p>
        </div>
        <div>
          <p className="text-text-muted text-[10px] uppercase tracking-wider mb-0.5">Spend</p>
          <p className="text-text-secondary text-sm font-medium">{fmt$(ad.spend)}</p>
        </div>
        <div>
          <p className="text-text-muted text-[10px] uppercase tracking-wider mb-0.5">Impressions</p>
          <p className="text-text-secondary text-sm font-medium">{fmtInt(ad.impressions)}</p>
        </div>
      </div>
    </div>
  );
}

// ── Trend Pivot Table ──────────────────────────────────────────────────────────

const TREND_METRICS: {
  key: keyof PeriodMetrics;
  label: string;
  lowerIsBetter: boolean;
  fmt: (v: number | null) => string;
}[] = [
  { key: 'spend',       label: 'Spend',       lowerIsBetter: false, fmt: v => v !== null ? fmt$(v) : '—' },
  { key: 'conversions', label: 'Leads',        lowerIsBetter: false, fmt: v => v !== null ? fmtInt(v) : '—' },
  { key: 'cpl',         label: 'CPL',          lowerIsBetter: true,  fmt: v => v !== null && v > 0 ? fmt$(v) : '—' },
  { key: 'link_clicks', label: 'Clicks',       lowerIsBetter: false, fmt: v => v !== null ? fmtInt(v) : '—' },
  { key: 'cpc',         label: 'CPC',          lowerIsBetter: true,  fmt: v => v !== null && v > 0 ? fmt$(v) : '—' },
  { key: 'ctr',         label: 'CTR',          lowerIsBetter: false, fmt: v => v !== null ? fmtPct(v) : '—' },
  { key: 'impressions', label: 'Impressions',  lowerIsBetter: false, fmt: v => v !== null ? fmtInt(v) : '—' },
  { key: 'cpm',         label: 'CPM',          lowerIsBetter: true,  fmt: v => v !== null && v > 0 ? fmt$(v) : '—' },
];

// Distinct colors for each period column header
const PERIOD_COLORS = ['#60a5fa','#a78bfa','#34d399','#fb923c','#f472b6','#facc15','#2dd4bf','#f87171','#818cf8','#4ade80','#f97316','#06b6d4'];

function getDelta(cur: number | null, prev: number | null): number | null {
  if (cur === null || prev === null || prev === 0) return null;
  return ((cur - prev) / Math.abs(prev)) * 100;
}

// Each data cell: value on top, delta badge below
function TrendCell({
  value, prevValue, metric, showDelta,
}: {
  value: number | null;
  prevValue: number | null;
  metric: typeof TREND_METRICS[0];
  showDelta: boolean;
}) {
  const delta = showDelta ? getDelta(value, prevValue) : null;
  const show = delta !== null && Math.abs(delta) >= 0.5;
  const isIncrease = delta !== null && delta > 0;
  const isGood = delta !== null && (metric.lowerIsBetter ? !isIncrease : isIncrease);

  return (
    <td className="py-3 px-5 text-right align-middle whitespace-nowrap">
      <div className="text-sm font-semibold text-text-primary leading-tight">{metric.fmt(value)}</div>
      {show && (
        <div className={`text-xs font-bold mt-1 ${isGood ? 'text-brand-green' : 'text-red-400'}`}>
          {isIncrease ? '↑' : '↓'}{Math.abs(delta!).toFixed(0)}%
        </div>
      )}
    </td>
  );
}

function TrendPivotTable({ trendData }: { trendData: TrendData }) {
  const [expandNames, setExpandNames] = useState(false);
  const { periods, campaign_names, data, totals } = trendData;
  const nameWidth = expandNames ? 260 : 180;

  return (
    <div>
      {/* Expand campaign name toggle */}
      <div className="flex items-center gap-2 mb-4">
        <button
          onClick={() => setExpandNames(v => !v)}
          className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md bg-dark-bg border border-dark-border text-text-secondary hover:text-text-primary transition-colors"
        >
          <ChevronDownIcon size={11} className={`transition-transform duration-200 ${expandNames ? 'rotate-180' : ''}`} />
          {expandNames ? 'Collapse' : 'Expand'} campaign names
        </button>
        <span className="text-text-muted text-xs">Hover any name to see full text</span>
      </div>

      <div className="overflow-x-auto">
        <table className="border-collapse" style={{ width: '100%', minWidth: 500 }}>
          <thead>
            <tr className="border-b-2 border-dark-border">
              <th
                className="text-left text-xs font-semibold text-text-muted pb-4 pr-4 align-bottom"
                style={{ width: nameWidth, minWidth: nameWidth }}
              >
                Campaign
              </th>
              <th className="text-left text-xs font-semibold text-text-muted pb-4 pr-6 align-bottom whitespace-nowrap" style={{ width: 110 }}>
                Metric
              </th>
              {periods.map((p, i) => (
                <th key={i} className="text-right pb-4 px-5 align-bottom whitespace-nowrap">
                  <span className="text-sm font-bold" style={{ color: PERIOD_COLORS[i % PERIOD_COLORS.length] }}>{p.label}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {/* ── TOTAL block ── */}
            {TREND_METRICS.map((metric, mIdx) => (
              <tr
                key={`total-${metric.key}`}
                className={`bg-dark-hover ${mIdx < TREND_METRICS.length - 1 ? 'border-b border-dark-border/25' : 'border-b-2 border-dark-border'}`}
              >
                {mIdx === 0 && (
                  <td
                    className="pr-4 align-top pt-4 font-bold text-xs uppercase tracking-widest text-brand-green"
                    rowSpan={TREND_METRICS.length}
                    style={{ width: nameWidth }}
                  >
                    All Campaigns
                  </td>
                )}
                <td className="py-3 pr-6 align-middle whitespace-nowrap">
                  <span className="text-xs font-semibold text-text-secondary tracking-wide">{metric.label}</span>
                </td>
                {periods.map((_, pIdx) => (
                  <TrendCell
                    key={pIdx}
                    value={totals[pIdx]?.[metric.key] as number | null ?? null}
                    prevValue={pIdx > 0 ? (totals[pIdx - 1]?.[metric.key] as number | null ?? null) : null}
                    metric={metric}
                    showDelta={pIdx > 0}
                  />
                ))}
              </tr>
            ))}

            {/* ── Campaign blocks ── */}
            {campaign_names.flatMap((campName, cIdx) =>
              TREND_METRICS.map((metric, mIdx) => (
                <tr
                  key={`${campName}-${metric.key}`}
                  className={`transition-colors hover:bg-dark-hover/70 ${
                    mIdx === 0 ? 'border-t border-dark-border' : 'border-b border-dark-border/15'
                  } ${cIdx % 2 !== 0 ? 'bg-dark-bg/30' : ''}`}
                >
                  {mIdx === 0 && (
                    <td
                      className="pr-4 align-top pt-3.5 text-sm text-text-primary font-medium"
                      rowSpan={TREND_METRICS.length}
                      style={{ width: nameWidth }}
                    >
                      <span
                        className={`block ${expandNames ? 'whitespace-normal break-words' : 'truncate'}`}
                        style={{ maxWidth: nameWidth - 16 }}
                        title={campName}
                      >
                        {campName}
                      </span>
                    </td>
                  )}
                  <td className="py-3 pr-6 align-middle whitespace-nowrap">
                    <span className="text-xs font-semibold text-text-muted tracking-wide">{metric.label}</span>
                  </td>
                  {periods.map((_, pIdx) => {
                    const pd = data[campName]?.[pIdx];
                    const prevPd = pIdx > 0 ? data[campName]?.[pIdx - 1] : null;
                    return (
                      <TrendCell
                        key={pIdx}
                        value={pd ? (pd[metric.key] as number | null) : null}
                        prevValue={prevPd ? (prevPd[metric.key] as number | null) : null}
                        metric={metric}
                        showDelta={pIdx > 0}
                      />
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── WoW Trend Tab ──────────────────────────────────────────────────────────────

function WowTrendTab({
  weeks, onWeeksChange, data, fetching, error, onLoad,
}: {
  weeks: number;
  onWeeksChange: (n: number) => void;
  data: TrendData | null;
  fetching: boolean;
  error: string;
  onLoad: () => void;
}) {
  return (
    <div className="space-y-5">
      {/* Controls */}
      <div className="flex items-center gap-3 flex-wrap">
        <span className="text-text-secondary text-sm">Weeks to show:</span>
        <div className="flex gap-1.5">
          {[2, 4, 6, 8, 12].map(n => (
            <button
              key={n}
              onClick={() => onWeeksChange(n)}
              className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                weeks === n
                  ? 'bg-brand-green/20 border border-brand-green/50 text-brand-green'
                  : 'bg-dark-card border border-dark-border text-text-secondary hover:text-text-primary'
              }`}
            >
              {n}W
            </button>
          ))}
        </div>
        <button
          onClick={onLoad}
          disabled={fetching}
          className="flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-dark-card border border-dark-border text-text-secondary hover:text-text-primary text-sm transition-colors disabled:opacity-40"
        >
          <RefreshCw size={13} className={fetching ? 'animate-spin' : ''} />
          Load
        </button>
        {error && <span className="text-red-400 text-xs">{error}</span>}
      </div>

      {/* Table */}
      {!data && !fetching && (
        <div className="bg-dark-card border border-dark-border rounded-lg p-10 text-center max-w-2xl">
          <p className="text-text-muted text-sm">Select weeks and click <strong className="text-text-secondary">Load</strong> to see week-over-week trends.</p>
        </div>
      )}
      {fetching && (
        <div className="bg-dark-card border border-dark-border rounded-lg p-10 text-center max-w-2xl">
          <RefreshCw size={20} className="animate-spin text-brand-green mx-auto mb-3" />
          <p className="text-text-muted text-sm">Loading trend data…</p>
        </div>
      )}
      {data && !fetching && (
        <div className="bg-dark-card border border-dark-border rounded-lg p-6">
          <h2 className="text-xs font-semibold text-text-secondary uppercase tracking-widest mb-4">
            Week-over-Week Performance
            <span className="ml-2 text-text-muted font-normal normal-case">
              {data.periods[0]?.since} – {data.periods[data.periods.length - 1]?.until}
            </span>
          </h2>
          {data.campaign_names.length === 0
            ? <p className="text-text-muted text-sm">No data found for these weeks. Sync from Meta first.</p>
            : <TrendPivotTable trendData={data} />
          }
        </div>
      )}
    </div>
  );
}

// ── MoM Trend Tab ──────────────────────────────────────────────────────────────

function MomTrendTab({
  since, until, onSinceChange, onUntilChange, data, fetching, error, onLoad,
}: {
  since: string; until: string;
  onSinceChange: (s: string) => void;
  onUntilChange: (s: string) => void;
  data: TrendData | null;
  fetching: boolean;
  error: string;
  onLoad: () => void;
}) {
  return (
    <div className="space-y-5">
      {/* Controls */}
      <div className="flex items-center gap-3 flex-wrap">
        <span className="text-text-secondary text-sm">Date range:</span>
        <input
          type="date" value={since} max={until} onChange={e => onSinceChange(e.target.value)}
          style={{ colorScheme: 'dark' }}
          className="bg-dark-card border border-dark-border rounded-md px-3 py-1.5 text-text-primary text-sm outline-none focus:border-brand-green transition-colors"
        />
        <ChevronRight size={13} className="text-text-muted" />
        <input
          type="date" value={until} min={since} onChange={e => onUntilChange(e.target.value)}
          style={{ colorScheme: 'dark' }}
          className="bg-dark-card border border-dark-border rounded-md px-3 py-1.5 text-text-primary text-sm outline-none focus:border-brand-green transition-colors"
        />
        <button
          onClick={onLoad}
          disabled={fetching}
          className="flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-dark-card border border-dark-border text-text-secondary hover:text-text-primary text-sm transition-colors disabled:opacity-40"
        >
          <RefreshCw size={13} className={fetching ? 'animate-spin' : ''} />
          Load
        </button>
        {error && <span className="text-red-400 text-xs">{error}</span>}
      </div>

      {/* Table */}
      {!data && !fetching && (
        <div className="bg-dark-card border border-dark-border rounded-lg p-10 text-center max-w-2xl">
          <p className="text-text-muted text-sm">Select a date range and click <strong className="text-text-secondary">Load</strong> to see month-over-month trends.</p>
        </div>
      )}
      {fetching && (
        <div className="bg-dark-card border border-dark-border rounded-lg p-10 text-center max-w-2xl">
          <RefreshCw size={20} className="animate-spin text-brand-green mx-auto mb-3" />
          <p className="text-text-muted text-sm">Loading trend data…</p>
        </div>
      )}
      {data && !fetching && (
        <div className="bg-dark-card border border-dark-border rounded-lg p-6">
          <h2 className="text-xs font-semibold text-text-secondary uppercase tracking-widest mb-4">
            Month-over-Month Performance
            <span className="ml-2 text-text-muted font-normal normal-case">
              {data.periods.map(p => p.label).join(' · ')}
            </span>
          </h2>
          {data.campaign_names.length === 0
            ? <p className="text-text-muted text-sm">No data found for this range. Sync from Meta first.</p>
            : <TrendPivotTable trendData={data} />
          }
        </div>
      )}
    </div>
  );
}

// ── Ad-Level Insights ──────────────────────────────────────────────────────────

function AdLevelInsights({ ads }: { ads: AdRow[] }) {
  const byCtr  = [...ads].sort((a, b) => b.ctr - a.ctr).slice(0, 10);
  const byHook = [...ads].sort((a, b) => b.hook_rate - a.hook_rate).slice(0, 10);

  const topCtr  = byCtr[0];
  const topHook = byHook[0];

  // Assign a stable color per ad name
  const colorMap: Record<string, string> = {};
  let colorIdx = 0;
  for (const ad of [...byCtr, ...byHook]) {
    const key = `${ad.campaign_name}::${ad.ad_name}`;
    if (!colorMap[key]) colorMap[key] = BAR_COLORS[colorIdx++ % BAR_COLORS.length];
  }

  const ctrItems  = byCtr.map(ad => ({ label: ad.ad_name, value: ad.ctr, color: colorMap[`${ad.campaign_name}::${ad.ad_name}`] }));
  const hookItems = byHook.map(ad => ({ label: ad.ad_name, value: ad.hook_rate, color: colorMap[`${ad.campaign_name}::${ad.ad_name}`] }));

  return (
    <div className="space-y-4">
      {/* Row 1: Top CTR card + CTR bar chart */}
      <div className="grid grid-cols-3 gap-4">
        <TopPerformerCard
          label="Top Performer (CTR)"
          icon={<TrendingUp size={13} />}
          ad={topCtr}
          metricLabel="CTR"
          metricValue={fmtPct(topCtr.ctr)}
          secondaryLabel="Link Clicks"
          secondaryValue={fmtInt(topCtr.link_clicks)}
        />
        <div className="col-span-2 bg-dark-card border border-dark-border rounded-lg p-5">
          <p className="text-[10px] font-bold uppercase tracking-widest text-text-secondary">CTR by Ad</p>
          <HorizontalBarChart items={ctrItems} />
        </div>
      </div>

      {/* Row 2: Top Hook Rate card + Hook Rate bar chart */}
      <div className="grid grid-cols-3 gap-4">
        <TopPerformerCard
          label="Top Performer (Hook Rate)"
          icon={<Eye size={13} />}
          ad={topHook}
          metricLabel="Hook Rate"
          metricValue={fmtPct(topHook.hook_rate)}
          secondaryLabel="Video Views"
          secondaryValue={fmtInt(topHook.video_views)}
        />
        <div className="col-span-2 bg-dark-card border border-dark-border rounded-lg p-5">
          <p className="text-[10px] font-bold uppercase tracking-widest text-text-secondary">Hook Rate by Ad</p>
          <HorizontalBarChart items={hookItems} />
        </div>
      </div>
    </div>
  );
}
