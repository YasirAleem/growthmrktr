import { getCampaignMetrics, getAdMetrics, getBudget } from '../db/connection';
import { fetchAdData } from './metaApi';

// ---- Types ----

export interface DailyTrend {
  date: string;
  spend: number;
  impressions: number;
  link_clicks: number;
  ctr: number;
  cpm: number;
  video_views: number;
}

export interface AdSummary {
  ad_name: string;
  campaign_name: string;
  spend: number;
  impressions: number;
  link_clicks: number;
  ctr: number;
  cpc: number;
  hook_rate: number;
  conversions: number;
  cpa: number | null;
}

export interface CampaignSummary {
  campaign_name: string;
  spend: number;
  impressions: number;
  link_clicks: number;
  ctr: number;
  cpc: number;
  cpm: number;
  frequency: number;
  hook_rate: number;
  conversions: number;
  roas: number | null;
}

export interface TrendPeriod {
  label: string;
  since: string;
  until: string;
}

export interface TrendPeriodMetrics {
  spend: number;
  conversions: number;
  cpl: number | null;
  link_clicks: number;
  cpc: number;
  ctr: number;
  impressions: number;
  cpm: number;
}

export interface AnalysisContext {
  client_id: string;
  since: string;
  until: string;
  monthly_budget: number;
  spent_to_date: number;
  day_of_month: number;
  days_in_month: number;
  // Aggregate KPIs
  total_spend: number;
  total_impressions: number;
  total_link_clicks: number;
  overall_ctr: number;
  overall_cpc: number;
  overall_cpm: number;
  overall_hook_rate: number;
  total_conversions: number;
  // Campaign breakdown sorted by spend desc
  campaigns: CampaignSummary[];
  // Daily aggregate trends sorted by date asc
  daily_trends: DailyTrend[];
  // Ad-level performance
  top_ads_by_ctr: AdSummary[];
  top_ads_by_hook_rate: AdSummary[];
  low_performers: AdSummary[];
  // WoW trend (last 4 complete Mon–Sun weeks)
  wow_periods: TrendPeriod[];
  wow_totals: (TrendPeriodMetrics | null)[];
  wow_by_campaign: Record<string, (TrendPeriodMetrics | null)[]>;
  // MoM trend (last 3 complete calendar months + current partial)
  mom_periods: TrendPeriod[];
  mom_totals: (TrendPeriodMetrics | null)[];
  mom_by_campaign: Record<string, (TrendPeriodMetrics | null)[]>;
}

// ---- Trend helpers ----

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

const MONTH_LABELS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

function aggregatePeriodMetrics(clientId: string, since: string, until: string): TrendPeriodMetrics | null {
  const rows = getCampaignMetrics(clientId, since, until);
  if (rows.length === 0) return null;
  const spend = rows.reduce((s, r) => s + r.spend, 0);
  const impressions = rows.reduce((s, r) => s + r.impressions, 0);
  const link_clicks = rows.reduce((s, r) => s + r.link_clicks, 0);
  const conversions = rows.reduce((s, r) => s + r.conversions, 0);
  return {
    spend, conversions,
    cpl: conversions > 0 ? spend / conversions : null,
    link_clicks,
    cpc: link_clicks > 0 ? spend / link_clicks : 0,
    ctr: impressions > 0 ? (link_clicks / impressions) * 100 : 0,
    impressions,
    cpm: impressions > 0 ? (spend / impressions) * 1000 : 0,
  };
}

function aggregatePeriodByCampaign(clientId: string, since: string, until: string): Record<string, TrendPeriodMetrics> {
  const rows = getCampaignMetrics(clientId, since, until);
  const byCamp: Record<string, { spend: number; impressions: number; link_clicks: number; conversions: number }> = {};
  for (const row of rows) {
    if (!byCamp[row.campaign_name]) byCamp[row.campaign_name] = { spend: 0, impressions: 0, link_clicks: 0, conversions: 0 };
    byCamp[row.campaign_name].spend += row.spend;
    byCamp[row.campaign_name].impressions += row.impressions;
    byCamp[row.campaign_name].link_clicks += row.link_clicks;
    byCamp[row.campaign_name].conversions += row.conversions;
  }
  const result: Record<string, TrendPeriodMetrics> = {};
  for (const [name, v] of Object.entries(byCamp)) {
    result[name] = {
      spend: v.spend, conversions: v.conversions,
      cpl: v.conversions > 0 ? v.spend / v.conversions : null,
      link_clicks: v.link_clicks,
      cpc: v.link_clicks > 0 ? v.spend / v.link_clicks : 0,
      ctr: v.impressions > 0 ? (v.link_clicks / v.impressions) * 100 : 0,
      impressions: v.impressions,
      cpm: v.impressions > 0 ? (v.spend / v.impressions) * 1000 : 0,
    };
  }
  return result;
}

function buildWoWData(clientId: string, numWeeks = 4): {
  periods: TrendPeriod[];
  totals: (TrendPeriodMetrics | null)[];
  by_campaign: Record<string, (TrendPeriodMetrics | null)[]>;
} {
  const today = new Date();
  const dow = today.getDay() === 0 ? 7 : today.getDay(); // Mon=1…Sun=7
  const lastSunday = new Date(today);
  lastSunday.setDate(today.getDate() - dow);

  const periods: TrendPeriod[] = [];
  for (let i = numWeeks - 1; i >= 0; i--) {
    const until = new Date(lastSunday);
    until.setDate(lastSunday.getDate() - i * 7);
    const since = new Date(until);
    since.setDate(until.getDate() - 6);
    const sm = since.getMonth(); const um = until.getMonth();
    const label = sm === um
      ? `${MONTH_LABELS[sm]} ${since.getDate()}–${until.getDate()}`
      : `${MONTH_LABELS[sm]} ${since.getDate()} – ${MONTH_LABELS[um]} ${until.getDate()}`;
    periods.push({ label, since: isoDate(since), until: isoDate(until) });
  }

  const totals = periods.map(p => aggregatePeriodMetrics(clientId, p.since, p.until));
  const allCampData = periods.map(p => aggregatePeriodByCampaign(clientId, p.since, p.until));
  const allCamps = new Set<string>();
  for (const d of allCampData) for (const n of Object.keys(d)) allCamps.add(n);
  const by_campaign: Record<string, (TrendPeriodMetrics | null)[]> = {};
  for (const name of allCamps) by_campaign[name] = allCampData.map(d => d[name] || null);

  return { periods, totals, by_campaign };
}

function buildMoMData(clientId: string, numMonths = 3): {
  periods: TrendPeriod[];
  totals: (TrendPeriodMetrics | null)[];
  by_campaign: Record<string, (TrendPeriodMetrics | null)[]>;
} {
  const today = new Date();
  const periods: TrendPeriod[] = [];

  // Last numMonths complete months + current partial month
  for (let i = numMonths; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
    const year = d.getFullYear();
    const month = d.getMonth();
    const since = `${year}-${String(month + 1).padStart(2, '0')}-01`;
    const lastDay = new Date(year, month + 1, 0).getDate();
    const isCurrentMonth = year === today.getFullYear() && month === today.getMonth();
    const until = isCurrentMonth
      ? isoDate(today)
      : `${year}-${String(month + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    periods.push({ label: `${MONTH_LABELS[month]} ${year}${isCurrentMonth ? ' (partial)' : ''}`, since, until });
  }

  const totals = periods.map(p => aggregatePeriodMetrics(clientId, p.since, p.until));
  const allCampData = periods.map(p => aggregatePeriodByCampaign(clientId, p.since, p.until));
  const allCamps = new Set<string>();
  for (const d of allCampData) for (const n of Object.keys(d)) allCamps.add(n);
  const by_campaign: Record<string, (TrendPeriodMetrics | null)[]> = {};
  for (const name of allCamps) by_campaign[name] = allCampData.map(d => d[name] || null);

  return { periods, totals, by_campaign };
}

// ---- Builder ----

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function firstOfMonthISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

export async function buildAnalysisContext(
  clientId: string,
  since?: string,
  until?: string
): Promise<AnalysisContext> {
  const s = since || firstOfMonthISO();
  const u = until || todayISO();

  const campaignRows = getCampaignMetrics(clientId, s, u);
  const adRows = getAdMetrics(clientId, s, u);

  // Build WoW and MoM regardless of whether main data exists
  const wowData = buildWoWData(clientId, 4);
  const momData = buildMoMData(clientId, 3);

  if (campaignRows.length === 0) {
    return buildFallbackContext(clientId, s, u, wowData, momData);
  }

  // ── Budget info ──
  const budget = getBudget(clientId);
  const endDate = new Date(u + 'T12:00:00');

  // ── Campaign aggregation ──
  type CampAgg = {
    campaign_name: string;
    spend: number; impressions: number; link_clicks: number; reach: number; video_views: number;
    conversions: number; cpa_sum: number; cpa_count: number; roas_sum: number; roas_count: number;
    freq_sum: number; freq_count: number;
  };
  const byCamp: Record<string, CampAgg> = {};
  for (const row of campaignRows) {
    const key = row.campaign_name;
    if (!byCamp[key]) {
      byCamp[key] = { campaign_name: key, spend: 0, impressions: 0, link_clicks: 0, reach: 0, video_views: 0, conversions: 0, cpa_sum: 0, cpa_count: 0, roas_sum: 0, roas_count: 0, freq_sum: 0, freq_count: 0 };
    }
    const c = byCamp[key];
    c.spend += row.spend;
    c.impressions += row.impressions;
    c.link_clicks += row.link_clicks;
    c.reach += row.reach;
    c.video_views += row.video_views;
    c.conversions += row.conversions;
    if (row.cpa !== null) { c.cpa_sum += row.cpa; c.cpa_count++; }
    if (row.roas !== null) { c.roas_sum += row.roas; c.roas_count++; }
    c.freq_sum += row.frequency; c.freq_count++;
  }
  const campaigns: CampaignSummary[] = Object.values(byCamp).map(c => ({
    campaign_name: c.campaign_name,
    spend: c.spend,
    impressions: c.impressions,
    link_clicks: c.link_clicks,
    ctr: c.impressions > 0 ? (c.link_clicks / c.impressions) * 100 : 0,
    cpc: c.link_clicks > 0 ? c.spend / c.link_clicks : 0,
    cpm: c.impressions > 0 ? (c.spend / c.impressions) * 1000 : 0,
    frequency: c.freq_count > 0 ? c.freq_sum / c.freq_count : 0,
    hook_rate: c.impressions > 0 ? (c.video_views / c.impressions) * 100 : 0,
    conversions: c.conversions,
    roas: c.roas_count > 0 ? c.roas_sum / c.roas_count : null,
  })).sort((a, b) => b.spend - a.spend);

  // ── Daily trends ──
  type DayAgg = { spend: number; impressions: number; link_clicks: number; video_views: number; };
  const byDay: Record<string, DayAgg> = {};
  for (const row of campaignRows) {
    if (!byDay[row.date]) byDay[row.date] = { spend: 0, impressions: 0, link_clicks: 0, video_views: 0 };
    byDay[row.date].spend += row.spend;
    byDay[row.date].impressions += row.impressions;
    byDay[row.date].link_clicks += row.link_clicks;
    byDay[row.date].video_views += row.video_views;
  }
  const daily_trends: DailyTrend[] = Object.entries(byDay)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, d]) => ({
      date,
      spend: d.spend,
      impressions: d.impressions,
      link_clicks: d.link_clicks,
      ctr: d.impressions > 0 ? (d.link_clicks / d.impressions) * 100 : 0,
      cpm: d.impressions > 0 ? (d.spend / d.impressions) * 1000 : 0,
      video_views: d.video_views,
    }));

  // ── Ad aggregation ──
  type AdAgg = {
    ad_name: string; campaign_name: string;
    spend: number; impressions: number; link_clicks: number; video_views: number;
    conversions: number; cpa_sum: number; cpa_count: number;
  };
  const byAd: Record<string, AdAgg> = {};
  for (const row of adRows) {
    const key = `${row.campaign_name}::${row.ad_name}`;
    if (!byAd[key]) byAd[key] = { ad_name: row.ad_name, campaign_name: row.campaign_name, spend: 0, impressions: 0, link_clicks: 0, video_views: 0, conversions: 0, cpa_sum: 0, cpa_count: 0 };
    const a = byAd[key];
    a.spend += row.spend;
    a.impressions += row.impressions;
    a.link_clicks += row.link_clicks;
    a.video_views += row.video_views;
    a.conversions += row.conversions;
    if (row.cpa !== null) { a.cpa_sum += row.cpa; a.cpa_count++; }
  }
  const allAds: AdSummary[] = Object.values(byAd).map(a => ({
    ad_name: a.ad_name,
    campaign_name: a.campaign_name,
    spend: a.spend,
    impressions: a.impressions,
    link_clicks: a.link_clicks,
    ctr: a.impressions > 0 ? (a.link_clicks / a.impressions) * 100 : 0,
    cpc: a.link_clicks > 0 ? a.spend / a.link_clicks : 0,
    hook_rate: a.impressions > 0 ? (a.video_views / a.impressions) * 100 : 0,
    conversions: a.conversions,
    cpa: a.cpa_count > 0 ? a.cpa_sum / a.cpa_count : null,
  }));

  const MIN_SPEND = 20;
  const qualified = allAds.filter(a => a.spend >= MIN_SPEND);
  const top_ads_by_ctr = [...qualified].sort((a, b) => b.ctr - a.ctr).slice(0, 8);
  const top_ads_by_hook_rate = [...qualified].sort((a, b) => b.hook_rate - a.hook_rate).slice(0, 8);

  const spends = qualified.map(a => a.spend).sort((a, b) => a - b);
  const medianSpend = spends[Math.floor(spends.length / 2)] || 0;
  const ctrs = qualified.map(a => a.ctr).sort((a, b) => a - b);
  const medianCtr = ctrs[Math.floor(ctrs.length / 2)] || 0;
  const low_performers = qualified
    .filter(a => a.spend >= medianSpend && a.ctr <= medianCtr)
    .sort((a, b) => b.spend - a.spend)
    .slice(0, 5);

  // ── Aggregate KPIs ──
  const total_spend = campaigns.reduce((s, c) => s + c.spend, 0);
  const total_impressions = campaigns.reduce((s, c) => s + c.impressions, 0);
  const total_link_clicks = campaigns.reduce((s, c) => s + c.link_clicks, 0);
  const total_video_views = campaignRows.reduce((s, r) => s + r.video_views, 0);
  const total_conversions = campaigns.reduce((s, c) => s + c.conversions, 0);

  return {
    client_id: clientId,
    since: s,
    until: u,
    monthly_budget: budget?.monthly_budget || 5000,
    spent_to_date: budget?.spent_to_date || total_spend,
    day_of_month: endDate.getDate(),
    days_in_month: new Date(endDate.getFullYear(), endDate.getMonth() + 1, 0).getDate(),
    total_spend,
    total_impressions,
    total_link_clicks,
    overall_ctr: total_impressions > 0 ? (total_link_clicks / total_impressions) * 100 : 0,
    overall_cpc: total_link_clicks > 0 ? total_spend / total_link_clicks : 0,
    overall_cpm: total_impressions > 0 ? (total_spend / total_impressions) * 1000 : 0,
    overall_hook_rate: total_impressions > 0 ? (total_video_views / total_impressions) * 100 : 0,
    total_conversions,
    campaigns,
    daily_trends,
    top_ads_by_ctr,
    top_ads_by_hook_rate,
    low_performers,
    wow_periods: wowData.periods,
    wow_totals: wowData.totals,
    wow_by_campaign: wowData.by_campaign,
    mom_periods: momData.periods,
    mom_totals: momData.totals,
    mom_by_campaign: momData.by_campaign,
  };
}

async function buildFallbackContext(
  clientId: string,
  since: string,
  until: string,
  wowData: ReturnType<typeof buildWoWData>,
  momData: ReturnType<typeof buildMoMData>,
): Promise<AnalysisContext> {
  const data = await fetchAdData(clientId);
  const budget = getBudget(clientId);
  const endDate = new Date(until + 'T12:00:00');

  const campaigns: CampaignSummary[] = data.kpis.campaigns.map(c => ({
    campaign_name: c.name,
    spend: c.spend,
    impressions: c.impressions,
    link_clicks: c.link_clicks,
    ctr: c.ctr,
    cpc: c.cpc,
    cpm: c.cpm,
    frequency: c.frequency,
    hook_rate: 0,
    conversions: c.conversions,
    roas: c.roas > 0 ? c.roas : null,
  }));

  return {
    client_id: clientId,
    since,
    until,
    monthly_budget: data.monthly_budget,
    spent_to_date: data.spent_to_date,
    day_of_month: data.day_of_month,
    days_in_month: data.days_in_month,
    total_spend: data.kpis.spend,
    total_impressions: data.kpis.impressions,
    total_link_clicks: data.kpis.link_clicks,
    overall_ctr: data.kpis.ctr,
    overall_cpc: data.kpis.cpc,
    overall_cpm: data.kpis.cpm,
    overall_hook_rate: data.kpis.hook_rate,
    total_conversions: data.kpis.conversions,
    campaigns,
    daily_trends: [],
    top_ads_by_ctr: [],
    top_ads_by_hook_rate: [],
    low_performers: [],
    wow_periods: wowData.periods,
    wow_totals: wowData.totals,
    wow_by_campaign: wowData.by_campaign,
    mom_periods: momData.periods,
    mom_totals: momData.totals,
    mom_by_campaign: momData.by_campaign,
  };
}
