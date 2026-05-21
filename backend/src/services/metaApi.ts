import { getIntegration, getBudget, setBudget, upsertDailyMetrics, upsertAdMetrics, type DailyMetricRow, type DailyAdMetricRow } from '../db/connection';

// ---- Types ----

export interface KPIData {
  spend: number;
  impressions: number;
  reach: number;
  frequency: number;
  link_clicks: number;
  ctr: number;
  cpc: number;          // cost per link click
  cpm: number;
  leads: number;
  cpl: number;
  roas: number;
  adj_roas: number;
  hook_rate: number;    // (3-sec video views / impressions) * 100
  conversions: number;
  cpa: number;
  adj_cpa: number;
  campaigns: CampaignRow[];
  since: string;
  until: string;
  source: 'live' | 'mock';
}

export interface CampaignRow {
  id: string;
  name: string;
  spend: number;
  impressions: number;
  reach: number;
  link_clicks: number;
  ctr: number;
  cpc: number;
  conversions: number;
  cpl: number;
  cpm: number;
  roas: number;
  frequency: number;
}

export interface AdData {
  account_id: string;
  monthly_budget: number;
  spent_to_date: number;
  day_of_month: number;
  days_in_month: number;
  kpis: KPIData;
}

// ---- Helpers ----

// Priority order: specific pixel lead → other leadgen → generic lead → purchases
const LEAD_PRIORITY = ['offsite_conversion.fb_pixel_lead', 'leadgen.other', 'lead'];
const PURCHASE_TYPES = ['offsite_conversion.fb_pixel_purchase', 'purchase'];

function findByPriority(actions: any[], priorityList: string[]): any | null {
  for (const type of priorityList) {
    const found = actions?.find((a: any) => a.action_type === type);
    if (found) return found;
  }
  return null;
}

function parseConversions(row: any): { conversions: number; cpa: number | null; roas: number | null } {
  const actions: any[] = row.actions || [];
  const costActions: any[] = row.cost_per_action_type || [];

  const convAction = findByPriority(actions, LEAD_PRIORITY) || findByPriority(actions, PURCHASE_TYPES);
  const conversions = convAction ? parseInt(convAction.value, 10) : 0;

  const cpaAction = findByPriority(costActions, LEAD_PRIORITY) || findByPriority(costActions, PURCHASE_TYPES);
  const cpa = cpaAction ? parseFloat(cpaAction.value) : null;

  const roasArr: any[] = row.purchase_roas || [];
  const roas = roasArr.length > 0 ? parseFloat(roasArr[0].value) : null;

  return { conversions, cpa, roas };
}

function campaignSlug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

// Fetch all pages of a Meta API paginated response
async function fetchAllPages(startUrl: string): Promise<{ data: any[]; error: string | null }> {
  const allRows: any[] = [];
  let nextUrl: string | null = startUrl;
  while (nextUrl) {
    const resp = await fetch(nextUrl);
    const json = await resp.json() as any;
    if (json.error) return { data: [], error: json.error.message };
    allRows.push(...(json.data || []));
    nextUrl = json.paging?.next || null;
  }
  return { data: allRows, error: null };
}

function buildCampaignRow(rows: any[], campaignName: string): CampaignRow {
  // Aggregate daily rows for one campaign across the period
  let spend = 0, impressions = 0, link_clicks = 0, reach = 0, video_views = 0;
  let conversions = 0;
  let cpaSum = 0, cpaCount = 0, roasSum = 0, roasCount = 0;

  for (const r of rows) {
    spend     += parseFloat(r.spend || '0');
    impressions += parseInt(r.impressions || '0', 10);
    link_clicks += parseInt(r.inline_link_clicks || '0', 10);
    reach     += parseInt(r.reach || '0', 10);
    video_views += parseInt(((r.actions || []).find((a: any) => a.action_type === 'video_view') || {}).value || '0', 10);

    const { conversions: conv, cpa, roas } = parseConversions(r);
    conversions += conv;
    if (cpa !== null) { cpaSum += cpa; cpaCount++; }
    if (roas !== null) { roasSum += roas; roasCount++; }
  }

  const cpc = link_clicks > 0 ? spend / link_clicks : 0;
  const ctr = impressions > 0 ? (link_clicks / impressions) * 100 : 0;
  const cpm = impressions > 0 ? (spend / impressions) * 1000 : 0;
  const cpl = conversions > 0 ? spend / conversions : 0;
  const roas = roasCount > 0 ? roasSum / roasCount : 0;
  const frequency = rows.length > 0 ? rows.reduce((s, r) => s + parseFloat(r.frequency || '0'), 0) / rows.length : 0;

  return {
    id: campaignSlug(campaignName),
    name: campaignName,
    spend, impressions, reach, link_clicks,
    ctr, cpc, cpm, frequency,
    conversions,
    cpl,
    roas,
  };
}

// ---- Mock data ----

function getMockKPIs(since: string, until: string): KPIData {
  return {
    source: 'mock',
    spend: 2575.49,
    impressions: 84557,
    reach: 63706,
    frequency: 1.32,
    link_clicks: 480,
    ctr: 0.71,
    cpc: 5.37,
    cpm: 30.46,
    leads: 48,
    cpl: 53.66,
    conversions: 0,
    cpa: 2575.49,
    adj_cpa: 2575.49,
    roas: 0.39,
    adj_roas: 0.78,
    hook_rate: 13.2,
    since,
    until,
    campaigns: [
      {
        id: 'c1', name: 'ABO | Leadgen | Obj: Con...',
        spend: 774.25, impressions: 34889, reach: 27347, link_clicks: 180,
        ctr: 0.67, cpc: 4.30, cpm: 22.19, conversions: 11, cpl: 70.39, roas: 0, frequency: 1.25,
      },
      {
        id: 'c2', name: 'CBO | Leadgen | Obj: Conv',
        spend: 1801.24, impressions: 49668, reach: 36359, link_clicks: 300,
        ctr: 0.74, cpc: 6.00, cpm: 36.27, conversions: 37, cpl: 48.68, roas: 0, frequency: 1.37,
      },
    ],
  };
}

// ---- Main fetch function ----

const CAMPAIGN_FIELDS = [
  'campaign_name', 'spend', 'impressions', 'inline_link_clicks',
  'cost_per_inline_link_click', 'reach', 'frequency', 'cpm',
  'actions', 'cost_per_action_type', 'purchase_roas',
].join(',');

const AD_FIELDS = [
  'ad_name', 'campaign_name', 'spend', 'impressions', 'inline_link_clicks',
  'cost_per_inline_link_click', 'reach', 'frequency',
  'actions', 'cost_per_action_type', 'purchase_roas',
].join(',');

export async function fetchKPIs(
  clientId: string,
  since: string,
  until: string,
  adAccountIdOverride?: string
): Promise<KPIData> {
  const integration = getIntegration(clientId, 'meta');

  if (!integration?.connected) {
    return getMockKPIs(since, until);
  }

  try {
    const token = decrypt(integration.access_token_enc);
    const accountId = adAccountIdOverride
      ? (adAccountIdOverride.startsWith('act_') ? adAccountIdOverride : `act_${adAccountIdOverride}`)
      : integration.ad_account_id;
    const base = `https://graph.facebook.com/v21.0`;
    const timeRange = encodeURIComponent(JSON.stringify({ since, until }));

    // ── Campaign-level daily data (time_increment=1 for daily storage) ──
    const campaignUrl = `${base}/${accountId}/insights?fields=${CAMPAIGN_FIELDS}&time_range=${timeRange}&time_increment=1&level=campaign&limit=500&access_token=${token}`;
    const { data: campaignRows, error: campaignError } = await fetchAllPages(campaignUrl);

    if (campaignError) {
      throw new Error(`Meta API: ${campaignError}`);
    }

    // Group daily rows by campaign name for aggregation
    const byCampaign: Record<string, any[]> = {};
    for (const row of campaignRows) {
      const name = row.campaign_name || 'Unknown';
      if (!byCampaign[name]) byCampaign[name] = [];
      byCampaign[name].push(row);
    }
    const aggregatedCampaigns: CampaignRow[] = Object.entries(byCampaign).map(([name, rows]) => buildCampaignRow(rows, name));

    // ── Store daily campaign metrics ──
    const dailyMetrics: DailyMetricRow[] = campaignRows.map(row => {
      const spend = parseFloat(row.spend || '0');
      const impressions = parseInt(row.impressions || '0', 10);
      const link_clicks = parseInt(row.inline_link_clicks || '0', 10);
      const cpc = row.cost_per_inline_link_click ? parseFloat(row.cost_per_inline_link_click) : (link_clicks > 0 ? spend / link_clicks : 0);
      const ctr = impressions > 0 ? (link_clicks / impressions) * 100 : 0;
      const cpm = parseFloat(row.cpm || '0');
      const video_views = parseInt(((row.actions || []).find((a: any) => a.action_type === 'video_view') || {}).value || '0', 10);
      const { conversions, cpa, roas } = parseConversions(row);
      const campName = row.campaign_name || 'Unknown';

      return {
        campaign_id: campaignSlug(campName),
        campaign_name: campName,
        client_id: clientId,
        date: row.date_start,
        spend, impressions, link_clicks,
        reach: parseInt(row.reach || '0', 10),
        frequency: parseFloat(row.frequency || '0'),
        ctr, cpc, cpm, conversions, cpa, roas, video_views,
      };
    });
    upsertDailyMetrics(dailyMetrics);

    // ── Ad-level daily data (non-blocking, best-effort) ──
    const adUrl = `${base}/${accountId}/insights?fields=${AD_FIELDS}&time_range=${timeRange}&time_increment=1&level=ad&limit=500&access_token=${token}`;
    fetchAllPages(adUrl).then(({ data: adRows, error: adError }) => {
      if (adError) { console.error('Ad-level API error (non-fatal):', adError); return; }
      const adMetrics: DailyAdMetricRow[] = adRows.map(row => {
        const spend = parseFloat(row.spend || '0');
        const impressions = parseInt(row.impressions || '0', 10);
        const link_clicks = parseInt(row.inline_link_clicks || '0', 10);
        const cpc = row.cost_per_inline_link_click ? parseFloat(row.cost_per_inline_link_click) : (link_clicks > 0 ? spend / link_clicks : 0);
        const ctr = impressions > 0 ? (link_clicks / impressions) * 100 : 0;
        const video_views = parseInt(((row.actions || []).find((a: any) => a.action_type === 'video_view') || {}).value || '0', 10);
        const { conversions, cpa, roas } = parseConversions(row);
        const campName = row.campaign_name || 'Unknown';
        return {
          campaign_id: campaignSlug(campName),
          campaign_name: campName,
          ad_name: row.ad_name || 'Unknown Ad',
          client_id: clientId,
          date: row.date_start,
          spend, impressions, link_clicks,
          reach: parseInt(row.reach || '0', 10),
          frequency: parseFloat(row.frequency || '0'),
          ctr, cpc, conversions, cpa, roas, video_views,
        };
      });
      upsertAdMetrics(adMetrics);
    }).catch(err => console.error('Ad-level fetch error (non-fatal):', err));

    // ── Aggregate KPIs from campaign data ──
    const totalSpend     = aggregatedCampaigns.reduce((s, c) => s + c.spend, 0);
    const totalImpr      = aggregatedCampaigns.reduce((s, c) => s + c.impressions, 0);
    const totalClicks    = aggregatedCampaigns.reduce((s, c) => s + c.link_clicks, 0);
    const totalReach     = aggregatedCampaigns.reduce((s, c) => s + c.reach, 0);
    const totalConv      = aggregatedCampaigns.reduce((s, c) => s + c.conversions, 0);
    const totalVideoViews = dailyMetrics.reduce((s, r) => s + r.video_views, 0);

    const cpc  = totalClicks > 0 ? totalSpend / totalClicks : 0;
    const ctr  = totalImpr > 0 ? (totalClicks / totalImpr) * 100 : 0;
    const cpm  = totalImpr > 0 ? (totalSpend / totalImpr) * 1000 : 0;
    const cpl  = totalConv > 0 ? totalSpend / totalConv : 0;
    const cpa  = totalConv > 0 ? totalSpend / totalConv : 0;
    const hook_rate = totalImpr > 0 ? (totalVideoViews / totalImpr) * 100 : 0;

    // ROAS: average of non-null campaign ROAS values
    const roasVals = aggregatedCampaigns.filter(c => c.roas > 0).map(c => c.roas);
    const roas = roasVals.length > 0 ? roasVals.reduce((s, v) => s + v, 0) / roasVals.length : 0;
    const adj_roas = roas * 2;

    // Leads = conversions (already using lead priority)
    const leads = totalConv;

    // Frequency: average across campaigns
    const frequency = aggregatedCampaigns.length > 0
      ? aggregatedCampaigns.reduce((s, c) => s + c.frequency, 0) / aggregatedCampaigns.length
      : 0;

    const kpis: KPIData = {
      source: 'live',
      spend: totalSpend,
      impressions: totalImpr,
      reach: totalReach,
      frequency,
      link_clicks: totalClicks,
      ctr, cpc, cpm,
      leads, cpl,
      conversions: totalConv, cpa, adj_cpa: cpa,
      roas, adj_roas,
      hook_rate,
      campaigns: aggregatedCampaigns,
      since,
      until,
    };

    // Update budget
    const budget = getBudget(clientId);
    const endDate = new Date(until);
    const year = endDate.getFullYear();
    const month = endDate.getMonth() + 1;
    setBudget({
      client_id: clientId,
      monthly_budget: budget?.monthly_budget || 5000,
      spent_to_date: totalSpend,
      day_of_month: endDate.getDate(),
      days_in_month: new Date(year, month, 0).getDate(),
      synced_at: new Date().toISOString(),
    });

    return kpis;
  } catch (err) {
    console.error('Meta API error:', err);
    throw err;
  }
}

// ---- Ad accounts list ----

export interface AdAccount {
  id: string;
  name: string;
  account_id: string;
}

export async function fetchAdAccounts(clientId: string): Promise<AdAccount[]> {
  const integration = getIntegration(clientId, 'meta');
  if (!integration?.connected) return [];

  try {
    const token = decrypt(integration.access_token_enc);
    const url = `https://graph.facebook.com/v21.0/me/adaccounts?fields=id,name,account_id&access_token=${token}`;
    const res = await fetch(url);
    const json = await res.json() as any;

    if (json.error) {
      console.error('Meta accounts API error:', json.error);
      return [];
    }

    return (json.data || []).map((a: any) => ({
      id: a.id,
      name: a.name || a.id,
      account_id: a.account_id || a.id.replace('act_', ''),
    }));
  } catch (err) {
    console.error('Failed to fetch ad accounts:', err);
    return [];
  }
}

// Legacy wrapper used by AI agents
export async function fetchAdData(clientId: string): Promise<AdData> {
  const budget = getBudget(clientId);
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const since = `${year}-${month}-01`;
  const until = `${year}-${month}-${day}`;
  const kpis = await fetchKPIs(clientId, since, until);
  return {
    account_id: clientId,
    monthly_budget: budget?.monthly_budget || 5000,
    spent_to_date: kpis.spend,
    day_of_month: now.getDate(),
    days_in_month: new Date(year, now.getMonth() + 1, 0).getDate(),
    kpis,
  };
}

// ---- Crypto ----

export function encrypt(text: string): string {
  const key = process.env.ENCRYPTION_KEY || 'default-key-change-this-please!!';
  const buf = Buffer.alloc(text.length);
  for (let i = 0; i < text.length; i++) {
    buf[i] = text.charCodeAt(i) ^ key.charCodeAt(i % key.length);
  }
  return buf.toString('base64');
}

export function decrypt(encText: string): string {
  const key = process.env.ENCRYPTION_KEY || 'default-key-change-this-please!!';
  let result = '';
  const buf = Buffer.from(encText, 'base64');
  for (let i = 0; i < buf.length; i++) {
    result += String.fromCharCode(buf[i] ^ key.charCodeAt(i % key.length));
  }
  return result;
}
