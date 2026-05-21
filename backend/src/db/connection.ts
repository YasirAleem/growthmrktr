import fs from 'fs';
import path from 'path';

// Always resolve data dir relative to this file, regardless of cwd
// __dirname = backend/src/db → ../../data = backend/data
const DATA_DIR = path.join(__dirname, '..', '..', 'data');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readStore<T>(name: string, defaultValue: T): T {
  const file = path.join(DATA_DIR, `${name}.json`);
  if (!fs.existsSync(file)) return defaultValue;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch {
    return defaultValue;
  }
}

function writeStore<T>(name: string, data: T): void {
  fs.writeFileSync(path.join(DATA_DIR, `${name}.json`), JSON.stringify(data, null, 2));
}

// ---- Types ----
export interface IntegrationRow {
  client_id: string;
  platform: string;
  app_id: string;
  app_secret_enc: string;
  access_token_enc: string;
  ad_account_id: string;
  connected: boolean;
  updated_at: string;
}

export interface BudgetRow {
  client_id: string;
  monthly_budget: number;
  spent_to_date: number;
  day_of_month: number;
  days_in_month: number;
  synced_at: string | null;
}

// ---- Budget store ----
export function getBudget(clientId: string): BudgetRow | undefined {
  const store = readStore<Record<string, BudgetRow>>('budgets', {});
  return store[clientId];
}

export function setBudget(data: BudgetRow): void {
  const store = readStore<Record<string, BudgetRow>>('budgets', {});
  store[data.client_id] = { ...data, synced_at: new Date().toISOString() };
  writeStore('budgets', store);
}

// ---- Integration store ----
export function getIntegration(clientId: string, platform: string): IntegrationRow | undefined {
  const store = readStore<Record<string, IntegrationRow>>('integrations', {});
  return store[`${clientId}:${platform}`];
}

export function setIntegration(data: IntegrationRow): void {
  const store = readStore<Record<string, IntegrationRow>>('integrations', {});
  store[`${data.client_id}:${data.platform}`] = { ...data, updated_at: new Date().toISOString() };
  writeStore('integrations', store);
}

export function deleteIntegration(clientId: string, platform: string): void {
  const store = readStore<Record<string, IntegrationRow>>('integrations', {});
  delete store[`${clientId}:${platform}`];
  writeStore('integrations', store);
}

export function getAllIntegrations(): IntegrationRow[] {
  return Object.values(readStore<Record<string, IntegrationRow>>('integrations', {}));
}

// ---- Campaign metrics store ----
export interface DailyMetricRow {
  campaign_id: string;
  campaign_name: string;
  client_id: string;
  date: string;
  spend: number;
  impressions: number;
  link_clicks: number;
  reach: number;
  frequency: number;
  ctr: number;
  cpc: number;
  cpm: number;
  conversions: number;
  cpa: number | null;
  roas: number | null;
  video_views: number;
}

export interface DailyAdMetricRow {
  campaign_id: string;
  campaign_name: string;
  ad_name: string;
  client_id: string;
  date: string;
  spend: number;
  impressions: number;
  link_clicks: number;
  reach: number;
  frequency: number;
  ctr: number;
  cpc: number;
  conversions: number;
  cpa: number | null;
  roas: number | null;
  video_views: number;
}

export function upsertDailyMetrics(rows: DailyMetricRow[]): void {
  const store = readStore<Record<string, DailyMetricRow>>('campaign_metrics', {});
  for (const row of rows) {
    const key = `${row.client_id}:${row.campaign_id}:${row.date}`;
    store[key] = row;
  }
  writeStore('campaign_metrics', store);
}

export function upsertAdMetrics(rows: DailyAdMetricRow[]): void {
  const store = readStore<Record<string, DailyAdMetricRow>>('ad_metrics', {});
  for (const row of rows) {
    const safeAd = row.ad_name.replace(/:/g, '_');
    const key = `${row.client_id}:${row.campaign_id}:${safeAd}:${row.date}`;
    store[key] = row;
  }
  writeStore('ad_metrics', store);
}

export function getCampaignMetrics(clientId: string, since: string, until: string): DailyMetricRow[] {
  const store = readStore<Record<string, DailyMetricRow>>('campaign_metrics', {});
  return Object.values(store).filter(
    r => r.client_id === clientId && r.date >= since && r.date <= until
  );
}

export function getAdMetrics(clientId: string, since: string, until: string): DailyAdMetricRow[] {
  const store = readStore<Record<string, DailyAdMetricRow>>('ad_metrics', {});
  return Object.values(store).filter(
    r => r.client_id === clientId && r.date >= since && r.date <= until
  );
}

// ---- Media Plan store ----

export interface MediaPlanData {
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
  funnel_kpi_targets?: number[];
  funnel_kpi_baselines?: number[];
  channels: Array<{
    id: string;
    name: string;
    color: string;
    pct: number;
    expanded: boolean;
    objectives: Array<{ id: string; name: string; pct: number }>;
  }>;
}

export interface MediaPlanRow {
  client_id: string;
  data: MediaPlanData;
  updated_at: string;
}

export function getMediaPlan(clientId: string): MediaPlanRow | undefined {
  const store = readStore<Record<string, MediaPlanRow>>('media_plans', {});
  return store[clientId];
}

export function setMediaPlan(clientId: string, data: MediaPlanData): void {
  const store = readStore<Record<string, MediaPlanRow>>('media_plans', {});
  store[clientId] = { client_id: clientId, data, updated_at: new Date().toISOString() };
  writeStore('media_plans', store);
}

// ---- Funnel leads store (raw rows for export/debugging) ----

export interface FunnelLeadRow {
  id: string;
  opportunity_name: string;
  contact_name: string;
  email: string;
  phone: string;
  source: string;
  pipeline_name: string;
  stage_name: string;      // resolved from stageId → name
  stage_index: number;     // -1 = excluded
  status: string;
  revenue: number;
  date: string;            // YYYY-MM-DD of the dateProperty field used for sync filter
  created_at: string;      // raw ISO createdAt from GHL
  excluded: boolean;
  exclusion_reason: string;
}

export interface FunnelLeadsStore {
  client_id: string;
  since: string;
  until: string;
  synced_at: string;
  leads: FunnelLeadRow[];
}

export function getFunnelLeads(clientId: string): FunnelLeadsStore | undefined {
  const store = readStore<Record<string, FunnelLeadsStore>>('funnel_leads', {});
  return store[clientId];
}

export function setFunnelLeads(data: FunnelLeadsStore): void {
  const store = readStore<Record<string, FunnelLeadsStore>>('funnel_leads', {});
  store[data.client_id] = data;
  writeStore('funnel_leads', store);
}

export function clearFunnelLeads(clientId: string): void {
  const store = readStore<Record<string, FunnelLeadsStore>>('funnel_leads', {});
  delete store[clientId];
  writeStore('funnel_leads', store);
}

// ---- Funnel store ----

export interface FunnelSource {
  source: string;
  count: number;
  won: number;
  revenue: number;
}

export interface FunnelDailyItem {
  date: string;
  count: number;
}

export interface FunnelRow {
  client_id: string;
  since: string;
  until: string;
  synced_at: string;
  date_property: string;
  pipeline_id: string | null;
  cumulative_counts: number[];  // [0..6]: NewLead→Engaged→Intake→Consult→Deposit→Scheduled→Won
  current_counts: number[];
  won_count: number;
  total_revenue: number;
  abandoned_count: number;
  unknown_count: number;
  sources: FunnelSource[];
  daily_new_leads: FunnelDailyItem[];
}

export function getFunnelData(clientId: string): FunnelRow | undefined {
  const store = readStore<Record<string, FunnelRow>>('funnel_data', {});
  return store[clientId];
}

export function setFunnelData(data: FunnelRow): void {
  const store = readStore<Record<string, FunnelRow>>('funnel_data', {});
  store[data.client_id] = data;
  writeStore('funnel_data', store);
}

export function clearFunnelData(clientId: string): void {
  const store = readStore<Record<string, FunnelRow>>('funnel_data', {});
  delete store[clientId];
  writeStore('funnel_data', store);
}

// ---- Notes store ----

export type NoteCategory = 'General' | 'Decision' | 'Milestone' | 'Action Item';

export interface NoteRow {
  id: string;
  client_id: string;
  content: string;
  category: NoteCategory;
  created_at: string;
}

export function getNotes(clientId: string): NoteRow[] {
  const store = readStore<Record<string, NoteRow>>('notes', {});
  return Object.values(store)
    .filter(n => n.client_id === clientId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export function addNote(note: NoteRow): void {
  const store = readStore<Record<string, NoteRow>>('notes', {});
  store[note.id] = note;
  writeStore('notes', store);
}

export function deleteNote(id: string): boolean {
  const store = readStore<Record<string, NoteRow>>('notes', {});
  if (!store[id]) return false;
  delete store[id];
  writeStore('notes', store);
  return true;
}

// ---- Seed defaults ----
(function seed() {
  if (!getBudget('cheeky-denver')) {
    const now = new Date();
    setBudget({
      client_id: 'cheeky-denver',
      monthly_budget: 5000,
      spent_to_date: 0,
      day_of_month: now.getDate(),
      days_in_month: new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate(),
      synced_at: null,
    });
  }
})();
