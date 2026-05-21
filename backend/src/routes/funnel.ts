import { Router } from 'express';
import { getIntegration, getMediaPlan } from '../db/connection';
import { getFunnelData, setFunnelData, clearFunnelData, FunnelRow, FunnelSource, FunnelDailyItem } from '../db/connection';
import { getFunnelLeads, setFunnelLeads, clearFunnelLeads, FunnelLeadRow } from '../db/connection';
import { decrypt } from '../services/metaApi';

const router = Router();
const GHL_BASE = 'https://services.leadconnectorhq.com';
const GHL_VERSION = '2021-07-28';

// ---- Stage mapping ----

export const FUNNEL_STAGES = [
  { name: 'New Lead',     color: '#4ade80' },
  { name: 'Engaged',      color: '#22d3ee' },
  { name: 'Intake Sent',  color: '#a78bfa' },
  { name: 'Consult Sent', color: '#fb923c' },
  { name: 'Deposit Paid', color: '#f472b6' },
  { name: 'Scheduled',    color: '#facc15' },
  { name: 'Won',          color: '#4ade80' },
];

function mapStageIndex(stageName: string): number {
  const s = (stageName || '').trim().toLowerCase();
  if (s === 'new lead' || (s.includes('new') && s.includes('lead'))) return 0;
  if (s === 'engaged' || s.includes('engaged')) return 1;
  if (s === 'intake sent' || s === 'consult needed' || s.includes('intake')) return 2;
  if (s === 'consult sent' || s.includes('consult sent')) return 3;
  if (s.includes('deposit paid') || s === 'ready to schedule' || s === 'deposit paid / ready to schedule') return 4;
  if (s === 'scheduled' || s.includes('scheduled')) return 5;
  if (s === 'won' || s.includes('treatment completed')) return 6;
  return -1;
}

// ---- GHL helpers ----

async function ghlFetch(url: string, token: string) {
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Version: GHL_VERSION,
      'Content-Type': 'application/json',
    },
  });
  return res.json() as Promise<any>;
}

async function fetchPipelines(token: string, locationId: string) {
  const data = await ghlFetch(`${GHL_BASE}/opportunities/pipelines?locationId=${locationId}`, token);
  return (data.pipelines || []) as any[];
}

async function fetchAllOpps(token: string, locationId: string, pipelineId?: string): Promise<any[]> {
  let all: any[] = [];
  let startAfterId: string | null = null;
  let startAfter: string | null = null;

  while (true) {
    const url = new URL(`${GHL_BASE}/opportunities/search`);
    url.searchParams.set('location_id', locationId);
    url.searchParams.set('limit', '100');
    if (pipelineId) url.searchParams.set('pipeline_id', pipelineId);
    if (startAfterId) url.searchParams.set('startAfterId', startAfterId);
    if (startAfter) url.searchParams.set('startAfter', startAfter);

    const data = await ghlFetch(url.toString(), token);
    const opps = data.opportunities || [];
    all = all.concat(opps);

    startAfterId = data.meta?.startAfterId ?? null;
    startAfter = data.meta?.startAfter ?? null;
    if (!startAfterId && !startAfter) break;
    if (opps.length < 100) break;
  }
  return all;
}

// ---- Helpers ----

function computeFunnelFromLeads(
  leadsStore: ReturnType<typeof getFunnelLeads> & {},
  since: string,
  until: string
): FunnelRow {
  const filtered = leadsStore.leads.filter(l => l.date >= since && l.date <= until);

  const nStages = FUNNEL_STAGES.length;
  const currentCounts = new Array(nStages).fill(0);
  let wonByStatus = 0;
  let totalRevenue = 0;
  let abandonedCount = 0;
  let unknownCount = 0;
  const sourceTotals: Record<string, { count: number; won: number; revenue: number }> = {};
  const dailyMap: Record<string, number> = {};

  for (const lead of filtered) {
    const createDate = lead.created_at.slice(0, 10);
    if (createDate) dailyMap[createDate] = (dailyMap[createDate] || 0) + 1;

    if (lead.excluded) {
      if (lead.exclusion_reason === 'abandoned') abandonedCount++;
      else unknownCount++;
      continue;
    }

    const status = (lead.status || '').toLowerCase();
    if (status === 'won') {
      wonByStatus++;
      totalRevenue += lead.revenue;
    }

    if (lead.stage_index >= 0 && lead.stage_index < nStages) {
      currentCounts[lead.stage_index]++;
    }

    const src = lead.source || '(none)';
    if (!sourceTotals[src]) sourceTotals[src] = { count: 0, won: 0, revenue: 0 };
    sourceTotals[src].count++;
    if (status === 'won') {
      sourceTotals[src].won++;
      sourceTotals[src].revenue += lead.revenue;
    }
  }

  const cumulativeCounts = new Array(nStages).fill(0);
  const knownTotal = currentCounts.reduce((a, b) => a + b, 0);
  let remaining = knownTotal;
  for (let i = 0; i < 5; i++) {
    cumulativeCounts[i] = remaining;
    remaining -= currentCounts[i];
  }
  cumulativeCounts[5] = wonByStatus;
  cumulativeCounts[6] = wonByStatus;

  return {
    client_id: leadsStore.client_id,
    since,
    until,
    synced_at: leadsStore.synced_at,
    date_property: 'createdAt',
    pipeline_id: null,
    cumulative_counts: cumulativeCounts,
    current_counts: currentCounts,
    won_count: wonByStatus,
    total_revenue: totalRevenue,
    abandoned_count: abandonedCount,
    unknown_count: unknownCount,
    sources: Object.entries(sourceTotals)
      .map(([source, v]) => ({ source, ...v }))
      .sort((a, b) => b.count - a.count),
    daily_new_leads: Object.entries(dailyMap)
      .map(([date, count]) => ({ date, count }))
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}

// ---- Routes ----

// GET /api/funnel — return stored data, or compute from stored leads for a date sub-range
router.get('/', (req, res) => {
  const clientId = (req.query.clientId as string) || 'cheeky-denver';
  const since = req.query.since as string | undefined;
  const until = req.query.until as string | undefined;

  if (since && until) {
    const leadsStore = getFunnelLeads(clientId);
    if (!leadsStore) return res.json(null);
    return res.json(computeFunnelFromLeads(leadsStore, since, until));
  }

  const row = getFunnelData(clientId);
  res.json(row || null);
});

// DELETE /api/funnel — clear stored data
router.delete('/', (req, res) => {
  const clientId = (req.query.clientId as string) || 'cheeky-denver';
  clearFunnelData(clientId);
  clearFunnelLeads(clientId);
  res.json({ ok: true });
});

// GET /api/funnel/kpi-trend — conversion rates for up to 3 custom date periods
router.get('/kpi-trend', (req, res) => {
  const clientId = (req.query.clientId as string) || 'cheeky-denver';
  const leadsStore = getFunnelLeads(clientId);
  const mediaPlan = getMediaPlan(clientId);

  const baselines: number[] = mediaPlan?.data?.funnel_kpi_baselines ?? [0, 0, 0, 0, 0, 0];
  const targets: number[] = mediaPlan?.data?.funnel_kpi_targets ?? [75, 80, 80, 93, 75, 97];

  function computeRates(since: string, until: string) {
    if (!leadsStore) return null;
    const leads = leadsStore.leads.filter(l => !l.excluded && l.date >= since && l.date <= until);
    if (leads.length === 0) return null;

    const nStages = FUNNEL_STAGES.length; // 7
    const currentCounts = new Array(nStages).fill(0);
    for (const lead of leads) {
      if (lead.stage_index >= 0 && lead.stage_index < nStages) {
        currentCounts[lead.stage_index]++;
      }
    }

    // Cumulative from right: cumulativeCounts[i] = leads at stage i OR beyond
    const cumulativeCounts = new Array(nStages).fill(0);
    let running = 0;
    for (let i = nStages - 1; i >= 0; i--) {
      running += currentCounts[i];
      cumulativeCounts[i] = running;
    }

    const rates: (number | null)[] = [];
    const counts: [number, number][] = [];
    for (let i = 0; i < 6; i++) {
      const from = cumulativeCounts[i];
      const to = cumulativeCounts[i + 1];
      rates.push(from > 0 ? (to / from) * 100 : null);
      counts.push([from, to]);
    }
    return { rates, counts };
  }

  const periods = [];
  for (let i = 1; i <= 3; i++) {
    const s = req.query[`p${i}_since`] as string | undefined;
    const u = req.query[`p${i}_until`] as string | undefined;
    if (s && u) {
      periods.push({ since: s, until: u, data: computeRates(s, u) });
    } else {
      periods.push({ since: null, until: null, data: null });
    }
  }

  res.json({
    baselines,
    targets,
    synced_at: leadsStore?.synced_at ?? null,
    periods,
  });
});

// GET /api/funnel/leads.csv — export raw leads as CSV
router.get('/leads.csv', (req, res) => {
  const clientId = (req.query.clientId as string) || 'cheeky-denver';
  const store = getFunnelLeads(clientId);
  if (!store) return res.status(404).json({ error: 'No leads data. Run a sync first.' });

  const ESC = (s: string) => `"${String(s ?? '').replace(/"/g, '""')}"`;

  const headers = [
    'Opportunity Name', 'Contact Name', 'Email', 'Phone', 'Source',
    'Pipeline', 'Stage', 'Status', 'Lead Value', 'Date (filtered)',
    'Created At (UTC)', 'Included in Funnel', 'Exclusion Reason',
  ];

  const rows = store.leads.map(l => [
    ESC(l.opportunity_name),
    ESC(l.contact_name),
    ESC(l.email),
    ESC(l.phone),
    ESC(l.source),
    ESC(l.pipeline_name),
    ESC(l.stage_name),
    ESC(l.status),
    l.revenue,
    ESC(l.date),
    ESC(l.created_at),
    l.excluded ? 'No' : 'Yes',
    ESC(l.exclusion_reason),
  ].join(','));

  const csv = [headers.join(','), ...rows].join('\n');
  const filename = `funnel-leads-${store.since}-${store.until}.csv`;

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(csv);
});

// GET /api/funnel/pipelines — list GHL pipelines
router.get('/pipelines', async (req, res) => {
  const clientId = (req.query.clientId as string) || 'cheeky-denver';
  const cred = getIntegration(clientId, 'ghl');
  if (!cred?.connected) return res.status(400).json({ error: 'GHL not connected' });

  const token = decrypt(cred.access_token_enc);
  const locationId = cred.ad_account_id;

  try {
    const pipelines = await fetchPipelines(token, locationId);
    res.json(pipelines.map((p: any) => ({ id: p.id, name: p.name, stageCount: (p.stages || []).length })));
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/funnel/sync — fetch from GHL and store
router.post('/sync', async (req, res) => {
  const {
    clientId = 'cheeky-denver',
    since,
    until,
    pipelineId,
    dateProperty = 'createdAt',
  } = req.body as {
    clientId?: string;
    since?: string;
    until?: string;
    pipelineId?: string;
    dateProperty?: 'createdAt' | 'updatedAt';
  };

  if (!since || !until) return res.status(400).json({ error: 'since and until are required' });

  const cred = getIntegration(clientId, 'ghl');
  if (!cred?.connected) return res.status(400).json({ error: 'GHL not connected. Add credentials in Integrations.' });

  const token = decrypt(cred.access_token_enc);
  const locationId = cred.ad_account_id;

  try {
    // 1. Fetch pipelines to build stageId → name map
    const pipelines = await fetchPipelines(token, locationId);
    const stageMap: Record<string, string> = {};
    for (const pipeline of pipelines) {
      for (const stage of pipeline.stages || []) {
        stageMap[stage.id] = stage.name;
      }
    }

    // 2. Fetch all opportunities
    let allOpps = await fetchAllOpps(token, locationId, pipelineId);

    // Deduplicate by opportunity id (pagination can return duplicates)
    const seenIds = new Set<string>();
    allOpps = allOpps.filter(o => { if (seenIds.has(o.id)) return false; seenIds.add(o.id); return true; });

    // Contact deduplication: if the same contact (by email) has multiple opportunities,
    // keep only the most recently CREATED one — matching GHL UI behaviour exactly.
    // Contacts with no email are kept as-is (can't deduplicate without a key).
    const contactLatest = new Map<string, any>();
    const noEmailOpps: any[] = [];
    for (const opp of allOpps) {
      const email = opp.contact?.email;
      if (!email) { noEmailOpps.push(opp); continue; }
      const existing = contactLatest.get(email);
      if (!existing || new Date(opp.createdAt) > new Date(existing.createdAt)) {
        contactLatest.set(email, opp);
      }
    }
    allOpps = [...contactLatest.values(), ...noEmailOpps];

    console.log(`[funnel] after contact dedup: ${allOpps.length} unique contacts`);

    // 3. Filter by date range
    const sinceMs = new Date(since + 'T00:00:00.000Z').getTime();
    const untilMs = new Date(until + 'T23:59:59.999Z').getTime();

    const filtered = allOpps.filter(opp => {
      const dateStr = dateProperty === 'createdAt'
        ? (opp.dateAdded || opp.createdAt || '')
        : (opp.updatedAt || opp.createdAt || '');
      if (!dateStr) return false;
      const ms = new Date(dateStr).getTime();
      return ms >= sinceMs && ms <= untilMs;
    });

    // 4. Process into stage counts + collect raw lead rows
    const nStages = FUNNEL_STAGES.length; // 7 (0..6, where 6=Won)
    const currentCounts = new Array(nStages).fill(0);
    let wonByStatus = 0;
    let abandonedCount = 0;
    let unknownCount = 0;
    let totalRevenue = 0;
    const sourceTotals: Record<string, { count: number; won: number; revenue: number }> = {};
    const dailyMap: Record<string, number> = {};
    const rawLeads: FunnelLeadRow[] = [];

    // Find pipeline name for each pipelineId
    const pipelineNameMap: Record<string, string> = {};
    for (const p of pipelines) pipelineNameMap[p.id] = p.name;

    for (const opp of filtered) {
      const status = (opp.status || '').toLowerCase();
      const dateField = dateProperty === 'createdAt'
        ? (opp.dateAdded || opp.createdAt || '')
        : (opp.updatedAt || opp.createdAt || '');

      // Track daily new leads by creation date
      const createDate = (opp.dateAdded || opp.createdAt || '').slice(0, 10);
      if (createDate) dailyMap[createDate] = (dailyMap[createDate] || 0) + 1;

      const stageName = stageMap[opp.pipelineStageId] || '';
      const revenue = Number(opp.monetaryValue) || 0;

      // Build base lead row (always saved, even excluded ones)
      const leadRow: FunnelLeadRow = {
        id: opp.id,
        opportunity_name: opp.name || '',
        contact_name: opp.contact?.name || '',
        email: opp.contact?.email || '',
        phone: opp.contact?.phone || '',
        source: opp.source || '',
        pipeline_name: pipelineNameMap[opp.pipelineId] || '',
        stage_name: stageName,
        stage_index: -1,
        status: opp.status || '',
        revenue,
        date: dateField.slice(0, 10),
        created_at: opp.createdAt || '',
        excluded: false,
        exclusion_reason: '',
      };

      if (status === 'abandoned') {
        abandonedCount++;
        leadRow.excluded = true;
        leadRow.exclusion_reason = 'abandoned';
        rawLeads.push(leadRow);
        continue;
      }

      if (stageName.toLowerCase().includes('do not use')) {
        unknownCount++;
        leadRow.excluded = true;
        leadRow.exclusion_reason = 'deprecated stage';
        rawLeads.push(leadRow);
        continue;
      }

      if (status === 'won') {
        wonByStatus++;
        totalRevenue += revenue;
      }

      const idx = mapStageIndex(stageName);
      if (idx < 0) {
        unknownCount++;
        leadRow.excluded = true;
        leadRow.exclusion_reason = `unrecognised stage: "${stageName}"`;
        rawLeads.push(leadRow);
        continue;
      }

      currentCounts[idx]++;
      leadRow.stage_index = idx;
      rawLeads.push(leadRow);

      // Source attribution
      const src = opp.source || '(none)';
      if (!sourceTotals[src]) sourceTotals[src] = { count: 0, won: 0, revenue: 0 };
      sourceTotals[src].count++;
      if (status === 'won') {
        sourceTotals[src].won++;
        sourceTotals[src].revenue += revenue;
      }
    }

    // Store raw leads for export
    setFunnelLeads({
      client_id: clientId,
      since,
      until,
      synced_at: new Date().toISOString(),
      leads: rawLeads,
    });

    // 5. Build cumulative counts — matching GHL UI behaviour exactly:
    //    - Stages 0-4 (New Lead → Deposit Paid): walk downward from total
    //    - Stage 5 (Scheduled) = wonByStatus  ← GHL treats any won lead as scheduled
    //    - Stage 6 (Won)       = wonByStatus
    //    knownTotal includes ALL stages (0-6) so Treatment Completed leads
    //    are counted in the New Lead bar, just like GHL does.
    const cumulativeCounts = new Array(nStages).fill(0);
    const knownTotal = currentCounts.reduce((a, b) => a + b, 0);
    let remaining = knownTotal;
    for (let i = 0; i < 5; i++) {   // walk New Lead → Deposit Paid only
      cumulativeCounts[i] = remaining;
      remaining -= currentCounts[i];
    }
    cumulativeCounts[5] = wonByStatus; // Scheduled = wonByStatus (GHL behaviour)
    cumulativeCounts[6] = wonByStatus; // Won       = wonByStatus

    const sources: FunnelSource[] = Object.entries(sourceTotals)
      .map(([source, v]) => ({ source, ...v }))
      .sort((a, b) => b.count - a.count);

    const daily_new_leads: FunnelDailyItem[] = Object.entries(dailyMap)
      .map(([date, count]) => ({ date, count }))
      .sort((a, b) => a.date.localeCompare(b.date));

    const result: FunnelRow = {
      client_id: clientId,
      since,
      until,
      synced_at: new Date().toISOString(),
      date_property: dateProperty,
      pipeline_id: pipelineId || null,
      cumulative_counts: cumulativeCounts,
      current_counts: currentCounts,
      won_count: wonByStatus,
      total_revenue: totalRevenue,
      abandoned_count: abandonedCount,
      unknown_count: unknownCount,
      sources,
      daily_new_leads,
    };

    setFunnelData(result);

    res.json({
      ok: true,
      total_fetched: filtered.length,
      mapped: knownTotal,
      won: wonByStatus,
      abandoned: abandonedCount,
      unknown: unknownCount,
    });
  } catch (err: any) {
    console.error('[funnel sync]', err);
    res.status(500).json({ error: err.message || 'Sync failed' });
  }
});

export default router;
