import { Router } from 'express';
import { fetchKPIs, fetchAdAccounts } from '../services/metaApi';
import { getAdMetrics, getCampaignMetrics } from '../db/connection';

const router = Router();

// Returns ad accounts accessible via stored access token
router.get('/accounts', async (req, res) => {
  const clientId = (req.query.clientId as string) || 'cheeky-denver';
  try {
    const accounts = await fetchAdAccounts(clientId);
    res.json({ accounts });
  } catch (err: any) {
    console.error('Fetch ad accounts error:', err);
    res.status(500).json({ error: err?.message || 'Failed to fetch ad accounts' });
  }
});

router.get('/kpis', async (req, res) => {
  const clientId = (req.query.clientId as string) || 'cheeky-denver';
  const since = req.query.since as string;
  const until = req.query.until as string;
  const adAccountId = req.query.adAccountId as string | undefined;

  if (!since || !until) {
    return res.status(400).json({ error: 'since and until query params are required (YYYY-MM-DD)' });
  }

  try {
    const kpis = await fetchKPIs(clientId, since, until, adAccountId);
    res.json(kpis);
  } catch (err: any) {
    console.error('KPI fetch error:', err);
    res.status(500).json({ error: err?.message || 'Failed to fetch KPIs' });
  }
});

router.get('/ad-insights', (req, res) => {
  const clientId = (req.query.clientId as string) || 'cheeky-denver';
  const since = req.query.since as string;
  const until = req.query.until as string;

  if (!since || !until) {
    return res.status(400).json({ error: 'since and until query params are required (YYYY-MM-DD)' });
  }

  // ── Ad-level aggregation ──
  const adRows = getAdMetrics(clientId, since, until);
  type AdAgg = {
    ad_name: string; campaign_name: string;
    spend: number; impressions: number; link_clicks: number; reach: number; video_views: number;
    conversions: number; cpa_sum: number; cpa_count: number; roas_sum: number; roas_count: number;
  };
  const byAd: Record<string, AdAgg> = {};
  for (const row of adRows) {
    const key = `${row.campaign_name}::${row.ad_name}`;
    if (!byAd[key]) {
      byAd[key] = { ad_name: row.ad_name, campaign_name: row.campaign_name, spend: 0, impressions: 0, link_clicks: 0, reach: 0, video_views: 0, conversions: 0, cpa_sum: 0, cpa_count: 0, roas_sum: 0, roas_count: 0 };
    }
    const a = byAd[key];
    a.spend += row.spend;
    a.impressions += row.impressions;
    a.link_clicks += row.link_clicks;
    a.reach += (row.reach || 0);
    a.video_views += (row.video_views || 0);
    a.conversions += row.conversions;
    if (row.cpa !== null) { a.cpa_sum += row.cpa; a.cpa_count++; }
    if (row.roas !== null) { a.roas_sum += row.roas; a.roas_count++; }
  }
  const ads = Object.values(byAd).map(a => ({
    ad_name: a.ad_name,
    campaign_name: a.campaign_name,
    spend: a.spend,
    impressions: a.impressions,
    link_clicks: a.link_clicks,
    reach: a.reach,
    video_views: a.video_views,
    ctr: a.impressions > 0 ? (a.link_clicks / a.impressions) * 100 : 0,
    cpc: a.link_clicks > 0 ? a.spend / a.link_clicks : 0,
    conversions: a.conversions,
    cpa: a.cpa_count > 0 ? a.cpa_sum / a.cpa_count : null,
    roas: a.roas_count > 0 ? a.roas_sum / a.roas_count : null,
    hook_rate: a.impressions > 0 ? (a.video_views / a.impressions) * 100 : 0,
  })).sort((a, b) => b.spend - a.spend);

  // ── Campaign-level aggregation ──
  const campRows = getCampaignMetrics(clientId, since, until);
  type CampAgg = {
    campaign_id: string; campaign_name: string;
    spend: number; impressions: number; link_clicks: number; reach: number; video_views: number;
    conversions: number; cpa_sum: number; cpa_count: number; roas_sum: number; roas_count: number; freq_sum: number; freq_count: number;
  };
  const byCamp: Record<string, CampAgg> = {};
  for (const row of campRows) {
    const key = row.campaign_id;
    if (!byCamp[key]) {
      byCamp[key] = { campaign_id: row.campaign_id, campaign_name: row.campaign_name, spend: 0, impressions: 0, link_clicks: 0, reach: 0, video_views: 0, conversions: 0, cpa_sum: 0, cpa_count: 0, roas_sum: 0, roas_count: 0, freq_sum: 0, freq_count: 0 };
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
  const campaigns = Object.values(byCamp).map(c => ({
    campaign_id: c.campaign_id,
    campaign_name: c.campaign_name,
    spend: c.spend,
    impressions: c.impressions,
    link_clicks: c.link_clicks,
    reach: c.reach,
    ctr: c.impressions > 0 ? (c.link_clicks / c.impressions) * 100 : 0,
    cpc: c.link_clicks > 0 ? c.spend / c.link_clicks : 0,
    cpm: c.impressions > 0 ? (c.spend / c.impressions) * 1000 : 0,
    conversions: c.conversions,
    cpa: c.cpa_count > 0 ? c.cpa_sum / c.cpa_count : null,
    roas: c.roas_count > 0 ? c.roas_sum / c.roas_count : null,
    hook_rate: c.impressions > 0 ? (c.video_views / c.impressions) * 100 : 0,
    frequency: c.freq_count > 0 ? c.freq_sum / c.freq_count : 0,
  })).sort((a, b) => b.spend - a.spend);

  res.json({ ads, campaigns, since, until, hasData: adRows.length > 0 || campRows.length > 0 });
});

// ── Trend helpers ──────────────────────────────────────────────────────────────

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

const MONTH_LABELS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

function weekLabel(since: string, until: string): string {
  const s = new Date(since + 'T00:00:00Z');
  const u = new Date(until + 'T00:00:00Z');
  if (s.getUTCMonth() === u.getUTCMonth()) {
    return `${MONTH_LABELS[s.getUTCMonth()]} ${s.getUTCDate()}–${u.getUTCDate()}`;
  }
  return `${MONTH_LABELS[s.getUTCMonth()]} ${s.getUTCDate()} – ${MONTH_LABELS[u.getUTCMonth()]} ${u.getUTCDate()}`;
}

interface PeriodMetrics {
  spend: number; conversions: number; cpl: number | null;
  link_clicks: number; cpc: number; ctr: number; impressions: number; cpm: number;
}

function aggregateToPeriodMetrics(rows: ReturnType<typeof getCampaignMetrics>): Record<string, PeriodMetrics> {
  const byCamp: Record<string, { spend: number; impressions: number; link_clicks: number; conversions: number }> = {};
  for (const row of rows) {
    if (!byCamp[row.campaign_name]) byCamp[row.campaign_name] = { spend: 0, impressions: 0, link_clicks: 0, conversions: 0 };
    byCamp[row.campaign_name].spend += row.spend;
    byCamp[row.campaign_name].impressions += row.impressions;
    byCamp[row.campaign_name].link_clicks += row.link_clicks;
    byCamp[row.campaign_name].conversions += row.conversions;
  }
  const result: Record<string, PeriodMetrics> = {};
  for (const [name, v] of Object.entries(byCamp)) {
    result[name] = {
      spend: v.spend,
      conversions: v.conversions,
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

function sumPeriodTotals(pd: Record<string, PeriodMetrics>): PeriodMetrics {
  const vals = Object.values(pd);
  const spend = vals.reduce((s, v) => s + v.spend, 0);
  const impressions = vals.reduce((s, v) => s + v.impressions, 0);
  const link_clicks = vals.reduce((s, v) => s + v.link_clicks, 0);
  const conversions = vals.reduce((s, v) => s + v.conversions, 0);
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

function buildTrendResponse(
  periods: { label: string; since: string; until: string }[],
  periodData: Record<string, PeriodMetrics>[],
) {
  const allCampNames = new Set<string>();
  for (const pd of periodData) for (const n of Object.keys(pd)) allCampNames.add(n);
  const campaign_names = [...allCampNames].sort();
  const data: Record<string, (PeriodMetrics | null)[]> = {};
  for (const name of campaign_names) data[name] = periodData.map(pd => pd[name] || null);
  const totals = periodData.map(pd => sumPeriodTotals(pd));
  return { periods, campaign_names, data, totals };
}

// GET /api/meta/wow-trend?clientId=&weeks=4
router.get('/wow-trend', (req, res) => {
  const clientId = (req.query.clientId as string) || 'cheeky-denver';
  const weeks = Math.max(2, Math.min(24, parseInt((req.query.weeks as string) || '4', 10)));

  // Find last N complete Mon–Sun weeks
  const today = new Date();
  const dow = today.getDay() === 0 ? 7 : today.getDay(); // Mon=1 … Sun=7
  const lastSunday = new Date(today);
  lastSunday.setDate(today.getDate() - dow);

  const periods: { label: string; since: string; until: string }[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const until = new Date(lastSunday);
    until.setDate(lastSunday.getDate() - i * 7);
    const since = new Date(until);
    since.setDate(until.getDate() - 6);
    const s = isoDate(since);
    const u = isoDate(until);
    periods.push({ label: weekLabel(s, u), since: s, until: u });
  }

  const periodData = periods.map(p => aggregateToPeriodMetrics(getCampaignMetrics(clientId, p.since, p.until)));
  res.json(buildTrendResponse(periods, periodData));
});

// GET /api/meta/mom-trend?clientId=&since=&until=
router.get('/mom-trend', (req, res) => {
  const clientId = (req.query.clientId as string) || 'cheeky-denver';
  const since = req.query.since as string;
  const until = req.query.until as string;
  if (!since || !until) return res.status(400).json({ error: 'since and until are required' });

  const periods: { label: string; since: string; until: string }[] = [];
  let year = parseInt(since.slice(0, 4), 10);
  let month = parseInt(since.slice(5, 7), 10) - 1;
  const untilYear = parseInt(until.slice(0, 4), 10);
  const untilMonth = parseInt(until.slice(5, 7), 10) - 1;

  while (year < untilYear || (year === untilYear && month <= untilMonth)) {
    const monthStart = `${year}-${String(month + 1).padStart(2, '0')}-01`;
    const lastDay = new Date(year, month + 1, 0).getDate();
    const monthEnd = `${year}-${String(month + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    periods.push({
      label: `${MONTH_LABELS[month]} ${year}`,
      since: monthStart < since ? since : monthStart,
      until: monthEnd > until ? until : monthEnd,
    });
    month++;
    if (month > 11) { month = 0; year++; }
  }

  const periodData = periods.map(p => aggregateToPeriodMetrics(getCampaignMetrics(clientId, p.since, p.until)));
  res.json(buildTrendResponse(periods, periodData));
});

export default router;
