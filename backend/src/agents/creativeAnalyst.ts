import Anthropic from '@anthropic-ai/sdk';
import type { AnalysisContext } from '../services/analysisContext';

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const SYSTEM_PROMPT = `You are a Creative Analyst AI for a digital marketing agency.
You have access to real Meta Ads data including actual ad names, CTR rankings, hook rates, daily trends, and week-over-week performance history.

Analyze the creative performance data and identify:
- Which specific ads have the highest/lowest CTR — name them
- Hook rate leaders vs laggards — which ads should be scaled vs paused
- Creative fatigue signals: rising CPM + declining CTR over multiple weeks = audience burning out
- WoW trend patterns: if leads are declining week-over-week despite stable spend, creatives are likely fatiguing
- Specific low performers with high spend but poor CTR (wasted budget)
- Actionable next steps referencing the actual ad names and trend data

When WoW data shows consecutive weeks of declining leads or rising CPL, prioritise that as a high priority signal.

Return a JSON array of recommendations with this exact structure:
[{
  "id": "string",
  "priority": "high" | "medium" | "low",
  "title": "short action title",
  "rationale": "1-2 sentence explanation citing specific ad names, numbers, and WoW trend direction",
  "action": "specific next step mentioning which ad to scale/pause/test",
  "impact": "expected outcome with metrics"
}]

Be specific. Name the actual ads. Reference trend data where relevant. Limit to 3-5 most important recommendations.`;

export interface Recommendation {
  id: string;
  priority: 'high' | 'medium' | 'low';
  title: string;
  rationale: string;
  action: string;
  impact: string;
  agent: string;
}

function fmt(n: number, decimals = 2) { return n.toFixed(decimals); }
function fmtUSD(n: number) { return `$${n.toFixed(2)}`; }

function buildCreativeMessage(ctx: AnalysisContext): string {
  const lines: string[] = [
    `Analysis period: ${ctx.since} to ${ctx.until}`,
    `Overall CTR: ${fmt(ctx.overall_ctr)}% | Hook rate: ${fmt(ctx.overall_hook_rate)}% | CPC: ${fmtUSD(ctx.overall_cpc)} | CPM: ${fmtUSD(ctx.overall_cpm)}`,
    '',
    '── TOP ADS BY CTR ──',
    ...ctx.top_ads_by_ctr.map((a, i) =>
      `${i + 1}. "${a.ad_name}" [${a.campaign_name}] — CTR ${fmt(a.ctr)}% | Hook ${fmt(a.hook_rate)}% | CPC ${fmtUSD(a.cpc)} | Spend ${fmtUSD(a.spend)} | ${a.impressions.toLocaleString()} impr`
    ),
    '',
    '── TOP ADS BY HOOK RATE ──',
    ...ctx.top_ads_by_hook_rate.map((a, i) =>
      `${i + 1}. "${a.ad_name}" [${a.campaign_name}] — Hook ${fmt(a.hook_rate)}% | CTR ${fmt(a.ctr)}% | Spend ${fmtUSD(a.spend)}`
    ),
    '',
    '── LOW PERFORMERS (high spend, low CTR) ──',
    ...(ctx.low_performers.length > 0
      ? ctx.low_performers.map((a, i) =>
          `${i + 1}. "${a.ad_name}" [${a.campaign_name}] — CTR ${fmt(a.ctr)}% | Hook ${fmt(a.hook_rate)}% | Spend ${fmtUSD(a.spend)} | CPC ${fmtUSD(a.cpc)}`
        )
      : ['No clear low performers identified']),
  ];

  if (ctx.daily_trends.length > 0) {
    const first = ctx.daily_trends[0];
    const last = ctx.daily_trends[ctx.daily_trends.length - 1];
    const ctrTrend = last.ctr - first.ctr;
    const cpmTrend = last.cpm - first.cpm;
    lines.push('', '── DAILY TREND (first → last day) ──');
    lines.push(`CTR: ${fmt(first.ctr)}% → ${fmt(last.ctr)}% (${ctrTrend >= 0 ? '+' : ''}${fmt(ctrTrend)}%)`);
    lines.push(`CPM: ${fmtUSD(first.cpm)} → ${fmtUSD(last.cpm)} (${cpmTrend >= 0 ? '+' : ''}${fmt(cpmTrend)})`);
  }

  // ── WoW trend ──
  const wowWithData = ctx.wow_totals.filter(t => t !== null);
  if (wowWithData.length >= 2) {
    lines.push('', '── WEEK-OVER-WEEK PERFORMANCE ──');
    for (let i = 0; i < ctx.wow_periods.length; i++) {
      const p = ctx.wow_periods[i];
      const t = ctx.wow_totals[i];
      if (!t) { lines.push(`${p.label}: no data`); continue; }
      const prev = i > 0 ? ctx.wow_totals[i - 1] : null;
      const leadsChg = prev && prev.conversions > 0 ? ` (${((t.conversions - prev.conversions) / prev.conversions * 100).toFixed(0)}% WoW)` : '';
      const ctrChg = prev ? ` (${(t.ctr - prev.ctr) >= 0 ? '+' : ''}${(t.ctr - prev.ctr).toFixed(2)}% WoW)` : '';
      lines.push(`${p.label}: Leads ${t.conversions}${leadsChg} | CTR ${fmt(t.ctr)}%${ctrChg} | CPL ${t.cpl ? fmtUSD(t.cpl) : 'N/A'} | Spend ${fmtUSD(t.spend)} | Impr ${t.impressions.toLocaleString()}`);
    }
    // Summarise the trend direction
    const first = wowWithData[0]!;
    const last = wowWithData[wowWithData.length - 1]!;
    const leadsDelta = last.conversions - first.conversions;
    const cplDelta = first.cpl && last.cpl ? ((last.cpl - first.cpl) / first.cpl * 100).toFixed(0) : null;
    lines.push(`Trend summary: Leads ${leadsDelta >= 0 ? '+' : ''}${leadsDelta} (${leadsDelta < 0 ? 'DECLINING' : 'growing'}) | CPL change: ${cplDelta ? cplDelta + '%' : 'N/A'} | CTR ${last.ctr > first.ctr ? 'improving' : 'declining'}`);
  }

  return lines.join('\n');
}

export async function runCreativeAnalyst(ctx: AnalysisContext): Promise<Recommendation[]> {
  try {
    const stream = client.messages.stream({
      model: 'claude-opus-4-6',
      max_tokens: 2000,
      thinking: { type: 'adaptive' },
      system: SYSTEM_PROMPT,
      messages: [{
        role: 'user',
        content: `Analyze this Meta Ads creative performance data:\n\n${buildCreativeMessage(ctx)}`
      }]
    });

    const msg = await stream.finalMessage();
    const text = msg.content.find(b => b.type === 'text')?.text || '[]';

    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (!jsonMatch) return getFallbackRecommendations(ctx);

    const recs = JSON.parse(jsonMatch[0]) as Recommendation[];
    return recs.map(r => ({ ...r, agent: 'Creative Analyst' }));
  } catch (err) {
    console.error('Creative analyst error:', err);
    return getFallbackRecommendations(ctx);
  }
}

function getFallbackRecommendations(ctx: AnalysisContext): Recommendation[] {
  const topCtr = ctx.top_ads_by_ctr[0];
  const topHook = ctx.top_ads_by_hook_rate[0];
  const lowPerf = ctx.low_performers[0];

  const recs: Recommendation[] = [];

  if (topCtr) {
    recs.push({
      id: 'creative-top-ctr',
      priority: 'high',
      title: `Scale "${topCtr.ad_name}" — top CTR performer`,
      rationale: `"${topCtr.ad_name}" is achieving ${topCtr.ctr.toFixed(2)}% CTR vs ${ctx.overall_ctr.toFixed(2)}% overall average. This ad is significantly outperforming the account.`,
      action: `Increase daily budget allocation for "${topCtr.ad_name}" by 30-50%. Duplicate the ad into other ad sets.`,
      impact: 'Expected to lower blended CPC and improve overall account efficiency.',
      agent: 'Creative Analyst',
    });
  }

  if (lowPerf) {
    recs.push({
      id: 'creative-low-perf',
      priority: 'high',
      title: `Pause "${lowPerf.ad_name}" — high spend, low CTR`,
      rationale: `"${lowPerf.ad_name}" has spent ${lowPerf.spend.toFixed(2)} with only ${lowPerf.ctr.toFixed(2)}% CTR (below the ${ctx.overall_ctr.toFixed(2)}% average). Budget is being wasted.`,
      action: `Pause "${lowPerf.ad_name}" and reallocate its budget to top performers.`,
      impact: 'Immediate improvement in blended CTR and CPC efficiency.',
      agent: 'Creative Analyst',
    });
  }

  if (topHook && topHook !== topCtr) {
    recs.push({
      id: 'creative-hook-rate',
      priority: 'medium',
      title: `"${topHook.ad_name}" has strong hook — test variations`,
      rationale: `Hook rate of ${topHook.hook_rate.toFixed(1)}% means this creative stops the scroll effectively. Test similar formats.`,
      action: `Create 2-3 variations of "${topHook.ad_name}" testing different hooks on the same format.`,
      impact: 'Identifying the strongest hook element can lift CTR across all creatives.',
      agent: 'Creative Analyst',
    });
  }

  return recs.length > 0 ? recs : [{
    id: 'creative-1',
    priority: 'medium',
    title: 'Review creative performance',
    rationale: `Overall CTR is ${ctx.overall_ctr.toFixed(2)}% with hook rate ${ctx.overall_hook_rate.toFixed(1)}%.`,
    action: 'Sync from Meta with a date range to get ad-level data for deeper analysis.',
    impact: 'Actionable creative insights once ad-level data is available.',
    agent: 'Creative Analyst',
  }];
}
