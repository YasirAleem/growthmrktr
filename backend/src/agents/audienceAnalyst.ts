import Anthropic from '@anthropic-ai/sdk';
import type { AnalysisContext } from '../services/analysisContext';
import type { Recommendation } from './creativeAnalyst';

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const SYSTEM_PROMPT = `You are an Audience Analyst AI for a digital marketing agency.
You have access to real Meta Ads data including campaign-level frequency, reach efficiency, CPM trends, CTR by campaign, and week-over-week audience reach data.

Analyze the audience and targeting data to identify:
- Audience fatigue: which campaigns have high frequency (>3.0 = warning, >4.0 = critical)
- Reach efficiency: campaigns with low reach-to-impressions ratio are hitting the same people repeatedly
- WoW CPM trend: rising CPM week-over-week = audience saturation or increased competition
- CTR gaps between campaigns = audience relevance differences worth acting on
- WoW impression and lead volume changes: growing impressions + declining leads = audience quality issue
- Expansion opportunities: campaigns with strong CTR but limited reach

Rising CPM across 2+ consecutive weeks combined with declining leads is a critical audience exhaustion signal.

Return a JSON array of recommendations:
[{
  "id": "string",
  "priority": "high" | "medium" | "low",
  "title": "short action title",
  "rationale": "1-2 sentence explanation citing specific campaign names, metrics, and WoW trend direction",
  "action": "specific next step mentioning campaign names",
  "impact": "expected outcome"
}]

Reference actual campaign names and trend data. Limit to 3-5 recommendations.`;

function fmt(n: number, decimals = 2) { return n.toFixed(decimals); }
function fmtUSD(n: number) { return `$${n.toFixed(2)}`; }

function buildAudienceMessage(ctx: AnalysisContext): string {
  const lines: string[] = [
    `Analysis period: ${ctx.since} to ${ctx.until}`,
    `Overall: ${ctx.total_impressions.toLocaleString()} impressions | Frequency benchmark derived from campaign data`,
    '',
    '── CAMPAIGN AUDIENCE HEALTH ──',
    ...ctx.campaigns.map((c, i) => {
      const reachEff = c.impressions > 0 ? ((c.link_clicks / c.impressions) * 100) : 0; // CTR as relevance proxy
      return `${i + 1}. "${c.campaign_name}"` +
        ` — Frequency: ${fmt(c.frequency)} | CPM: ${fmtUSD(c.cpm)} | CTR: ${fmt(c.ctr)}%` +
        ` | Impressions: ${c.impressions.toLocaleString()} | Link Clicks: ${c.link_clicks.toLocaleString()}` +
        ` | Spend: ${fmtUSD(c.spend)}`;
    }),
  ];

  // Flag high-frequency campaigns
  const highFreq = ctx.campaigns.filter(c => c.frequency > 3.0);
  if (highFreq.length > 0) {
    lines.push('', '── HIGH FREQUENCY ALERT (>3.0) ──');
    for (const c of highFreq) {
      lines.push(`"${c.campaign_name}": frequency ${fmt(c.frequency)} — ${c.frequency > 4.0 ? 'CRITICAL' : 'WARNING'}`);
    }
  }

  // CPM trend context
  if (ctx.daily_trends.length > 3) {
    const first3 = ctx.daily_trends.slice(0, 3);
    const last3 = ctx.daily_trends.slice(-3);
    const earlyAvgCpm = first3.reduce((s, d) => s + d.cpm, 0) / 3;
    const lateAvgCpm = last3.reduce((s, d) => s + d.cpm, 0) / 3;
    lines.push('', '── CPM TREND (daily) ──');
    lines.push(`Early period avg CPM: ${fmtUSD(earlyAvgCpm)}`);
    lines.push(`Recent period avg CPM: ${fmtUSD(lateAvgCpm)}`);
    lines.push(`Direction: ${lateAvgCpm > earlyAvgCpm ? `rising +${fmtUSD(lateAvgCpm - earlyAvgCpm)} (audience saturation signal)` : `falling ${fmtUSD(lateAvgCpm - earlyAvgCpm)} (healthy)`}`);
  }

  // ── WoW audience reach & cost trend ──
  const wowWithData = ctx.wow_totals.filter(t => t !== null);
  if (wowWithData.length >= 2) {
    lines.push('', '── WEEK-OVER-WEEK AUDIENCE REACH & COST ──');
    for (let i = 0; i < ctx.wow_periods.length; i++) {
      const p = ctx.wow_periods[i];
      const t = ctx.wow_totals[i];
      if (!t) { lines.push(`${p.label}: no data`); continue; }
      const prev = i > 0 ? ctx.wow_totals[i - 1] : null;
      const cpmChg = prev && prev.cpm > 0 ? ` (${((t.cpm - prev.cpm) / prev.cpm * 100).toFixed(0)}% WoW)` : '';
      const imprChg = prev && prev.impressions > 0 ? ` (${((t.impressions - prev.impressions) / prev.impressions * 100).toFixed(0)}% WoW)` : '';
      lines.push(`${p.label}: CPM ${fmtUSD(t.cpm)}${cpmChg} | Impr ${t.impressions.toLocaleString()}${imprChg} | Leads ${t.conversions} | CTR ${fmt(t.ctr)}%`);
    }
    const wFirst = wowWithData[0]!;
    const wLast = wowWithData[wowWithData.length - 1]!;
    const cpmRising = wLast.cpm > wFirst.cpm;
    const leadsDecline = wLast.conversions < wFirst.conversions;
    lines.push(`Audience signal: CPM ${cpmRising ? 'RISING' : 'stable/falling'} | Leads ${leadsDecline ? 'DECLINING' : 'stable/growing'} | ${cpmRising && leadsDecline ? '⚠ COMBINED SIGNAL: audience exhaustion likely — expand targeting or refresh creative' : 'audience health looks ok'}`);
  }

  // ── MoM CPM trend ──
  const momWithData = ctx.mom_totals.filter(t => t !== null);
  if (momWithData.length >= 2) {
    lines.push('', '── MONTH-OVER-MONTH CPM TREND ──');
    for (let i = 0; i < ctx.mom_periods.length; i++) {
      const p = ctx.mom_periods[i];
      const t = ctx.mom_totals[i];
      if (!t) { lines.push(`${p.label}: no data`); continue; }
      const prev = i > 0 ? ctx.mom_totals[i - 1] : null;
      const cpmChg = prev && prev.cpm > 0 ? ` (${((t.cpm - prev.cpm) / prev.cpm * 100).toFixed(0)}% MoM)` : '';
      lines.push(`${p.label}: CPM ${fmtUSD(t.cpm)}${cpmChg} | Impr ${t.impressions.toLocaleString()} | Leads ${t.conversions}`);
    }
  }

  return lines.join('\n');
}

export async function runAudienceAnalyst(ctx: AnalysisContext): Promise<Recommendation[]> {
  try {
    const stream = client.messages.stream({
      model: 'claude-opus-4-6',
      max_tokens: 2000,
      thinking: { type: 'adaptive' },
      system: SYSTEM_PROMPT,
      messages: [{
        role: 'user',
        content: `Analyze this audience targeting data:\n\n${buildAudienceMessage(ctx)}`
      }]
    });

    const msg = await stream.finalMessage();
    const text = msg.content.find(b => b.type === 'text')?.text || '[]';

    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (!jsonMatch) return getFallbackRecommendations(ctx);

    const recs = JSON.parse(jsonMatch[0]) as Recommendation[];
    return recs.map(r => ({ ...r, agent: 'Audience Analyst' }));
  } catch (err) {
    console.error('Audience analyst error:', err);
    return getFallbackRecommendations(ctx);
  }
}

function getFallbackRecommendations(ctx: AnalysisContext): Recommendation[] {
  const recs: Recommendation[] = [];

  // High frequency campaigns
  const highFreq = ctx.campaigns
    .filter(c => c.frequency > 3.0)
    .sort((a, b) => b.frequency - a.frequency);

  if (highFreq.length > 0) {
    const worst = highFreq[0];
    recs.push({
      id: 'audience-freq',
      priority: worst.frequency > 4.0 ? 'high' : 'medium',
      title: `Add frequency cap to "${worst.campaign_name}"`,
      rationale: `"${worst.campaign_name}" has frequency ${worst.frequency.toFixed(1)} — audiences are seeing ads ${worst.frequency.toFixed(0)} times. This causes ad blindness and CPM inflation.`,
      action: `Set frequency cap of 2 impressions per 7 days on "${worst.campaign_name}". Refresh creative or expand audience.`,
      impact: 'Reduces wasted impressions, lowers effective CPM, prevents audience burnout.',
      agent: 'Audience Analyst',
    });
  }

  // CPM trend warning
  if (ctx.daily_trends.length > 3) {
    const first = ctx.daily_trends[0];
    const last = ctx.daily_trends[ctx.daily_trends.length - 1];
    if (last.cpm > first.cpm * 1.2) {
      recs.push({
        id: 'audience-cpm-rise',
        priority: 'medium',
        title: `CPM rising — audience saturation signal`,
        rationale: `CPM increased from ${fmtUSD(first.cpm)} to ${fmtUSD(last.cpm)} over the period (+${((last.cpm / first.cpm - 1) * 100).toFixed(0)}%). Rising CPM indicates the current audiences are becoming saturated.`,
        action: 'Test new audience segments — lookalike audiences based on recent converters, or interest-based expansions.',
        impact: 'Fresh audiences typically enter at lower CPMs, improving delivery efficiency.',
        agent: 'Audience Analyst',
      });
    }
  }

  // Campaign CTR gap analysis
  if (ctx.campaigns.length > 1) {
    const sorted = [...ctx.campaigns].sort((a, b) => b.ctr - a.ctr);
    const best = sorted[0];
    const worst = sorted[sorted.length - 1];
    if (best.ctr > worst.ctr * 2) {
      recs.push({
        id: 'audience-ctr-gap',
        priority: 'medium',
        title: `CTR gap between campaigns — audience mismatch`,
        rationale: `"${best.campaign_name}" achieves ${best.ctr.toFixed(2)}% CTR vs "${worst.campaign_name}" at ${worst.ctr.toFixed(2)}% CTR — a ${(best.ctr / worst.ctr).toFixed(1)}x gap suggesting poor audience-creative alignment.`,
        action: `Review targeting setup for "${worst.campaign_name}". Consider testing the creative from "${best.campaign_name}" with the "${worst.campaign_name}" audience.`,
        impact: 'Closing the CTR gap could reduce blended CPC by 20-40%.',
        agent: 'Audience Analyst',
      });
    }
  }

  return recs.length > 0 ? recs : [{
    id: 'audience-1',
    priority: 'medium',
    title: 'Monitor audience frequency',
    rationale: `Running ${ctx.campaigns.length} campaigns. Watch frequency on any campaign exceeding 3.0 to prevent burnout.`,
    action: 'Set up frequency caps at 2-3 impressions per 7 days across all retargeting campaigns.',
    impact: 'Prevents audience fatigue and maintains healthy CPM levels.',
    agent: 'Audience Analyst',
  }];
}
