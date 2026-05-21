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

export interface KPIData {
  spend: number;
  impressions: number;
  reach: number;
  frequency: number;
  link_clicks: number;
  ctr: number;
  cpc: number;
  cpm: number;
  leads: number;
  cpl: number;
  roas: number;
  adj_roas: number;
  hook_rate: number;
  conversions: number;
  cpa: number;
  adj_cpa: number;
  campaigns: CampaignRow[];
  since: string;
  until: string;
  source: 'live' | 'mock';
}

export interface BudgetData {
  client_id: string;
  monthly_budget: number;
  spent_to_date: number;
  remaining: number;
  day_of_month: number;
  days_in_month: number;
  pace_rate: number;
  rec_daily_spend: number;
  status: 'Overpacing' | 'Underpacing' | 'On Track';
  synced_at: string | null;
}

export interface Integration {
  connected: boolean;
  app_id?: string;
  ad_account_id?: string;
  updated_at?: string;
}

export interface Recommendation {
  id: string;
  priority: 'high' | 'medium' | 'low';
  title: string;
  rationale: string;
  action: string;
  impact: string;
  agent: string;
}

export type Client = {
  id: string;
  name: string;
};

export const CLIENTS: Client[] = [
  { id: 'cheeky-denver', name: 'Cheeky Denver' },
];
