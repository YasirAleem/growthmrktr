import Anthropic from '@anthropic-ai/sdk';
import type { AnalysisContext } from '../services/analysisContext';
import type { Recommendation } from './creativeAnalyst';

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const SYSTEM_PROMPT = `You are a Bidding & Budget Analyst AI for a digital marketing agency.
You have access to real Meta Ads data including actual campaign names, daily spend trends, CPM/CPC movements, budget pacing, and week-over-week and month-over-month performance history.

Analyze the budget and bidding data to identify:
- Budget overspend/underspend relative to where we should be in the month
- CPM and CPC trends over weeks and months — are costs rising or falling?
- ROAS performance by campaign — where to scale vs cut
- WoW and MoM trend patterns: rising CPL over multiple weeks/months is a critical signal requiring action
- Budget reallocation opportunities with specific dollar amounts
- Month-over-month spend and lead volume changes to flag structural efficiency shifts

When CPL is rising consistently over 2+ weeks or months, flag this as high priority — it means the account is becoming less efficient over time.

Return a JSON array of recommendations:
[{
  "id": "string",
  "priority": "high" | "medium" | "low",
  "title": "short action title",
  "rationale": "1-2 sentence explanation citing specific campaign names, dollar amounts, and trend direction (WoW/MoM)",
  "action": "specific next step with dollar amounts and campaign names",
  "impact": "expected outcome with metrics"
}]

Be precise. Reference actual campaign names, dollar amounts, and trend data. Limit to 3-5 recommendations.`;

function fmt(n: number, decimals = 2) { return n.toFixed(decimals); }
function fmtUSD(n: number) { return `$${n.toFixed(2)}`; }

function buildBudgetMessage(ctx: AnalysisContext): string {
  const paceRate = ctx.monthly_budget > 0
    ? (ctx.spent_to_date / ctx.monthly_budget) / (ctx.day_of_month / ctx.days_in_month)
    : 0;
  const idealSpend = ctx.monthly_budget * (ctx.day_of_month / ctx.days_in_month);
  const projectedMonthlySpend = ctx.days_in_month > 0
    ? (ctx.spent_to_date / ctx.day_of_month) * ctx.days_in_month
    : 0;

  const lines: string[] = [
    `Analysis period: ${ctx.since} to ${ctx.until}`,
    '',
    '── BUDGET PACING ──',
    `Monthly budget: ${fmtUSD(ctx.monthly_budget)}`,
    `Spent to date: ${fmtUSD(ctx.spent_to_date)} (day ${ctx.day_of_month} of ${ctx.days_in_month})`,
    `Ideal spend at this point: ${fmtUSD(idealSpend)}`,
    `Pace rate: ${fmt(paceRate * 100)}% (100% = on track, >100% = overpacing)`,
    `Projected month-end spend at current pace: ${fmtUSD(projectedMonthlySpend)}`,
    '',
    '── PERIOD PERFORMANCE ──',
    `Total spend: ${fmtUSD(ctx.total_spend)} | CPM: ${fmtUSD(ctx.overall_cpm)} | CPC: ${fmtUSD(ctx.overall_cpc)} | CTR: ${fmt(ctx.overall_ctr)}%`,
    `Conversions: ${ctx.total_conversions} | CPL: ${ctx.total_conversions > 0 ? fmtUSD(ctx.total_spend / ctx.total_conversions) : 'N/A'}`,
    '',
    '── CAMPAIGN BREAKDOWN (sorted by spend) ──',
    ...ctx.campaigns.map((c, i) =>
      `${i + 1}. "${c.campaign_name}" — Spend: ${fmtUSD(c.spend)} | CPM: ${fmtUSD(c.cpm)} | CPC: ${fmtUSD(c.cpc)} | CTR: ${fmt(c.ctr)}% | ROAS: ${c.roas !== null ? fmt(c.roas) + 'x' : 'N/A'} | Conv: ${c.conversions}`
    ),
  ];

  if (ctx.daily_trends.length > 1) {
    lines.push('', '── DAILY SPEND TREND ──');
    const recent = ctx.daily_trends.slice(-7);
    for (const d of recent) {
      lines.push(`${d.date}: ${fmtUSD(d.spend)} | CPM ${fmtUSD(d.cpm)} | CTR ${fmt(d.ctr)}%`);
    }
    const first = ctx.daily_trends[0];
    const last = ctx.daily_trends[ctx.daily_trends.length - 1];
    lines.push(`CPM trend: ${fmtUSD(first.cpm)} → ${fmtUSD(last.cpm)} (${last.cpm >= first.cpm ? 'rising' : 'falling'})`);
  }

  // ── WoW trend ──
  const wowWithData = ctx.wow_totals.filter(t => t !== null);
  if (wowWithData.length >= 2) {
    lines.push('', '── WEEK-OVER-WEEK BUDGET & EFFICIENCY ──');
    for (let i = 0; i < ctx.wow_periods.length; i++) {
      const p = ctx.wow_periods[i];
      const t = ctx.wow_totals[i];
      if (!t) { lines.push(`${p.label}: no data`); continue; }
      const prev = i > 0 ? ctx.wow_totals[i - 1] : null;
      const spendChg = prev && prev.spend > 0 ? ` (${((t.spend - prev.spend) / prev.spend * 100).toFixed(0)}% WoW)` : '';
      const cplChg = prev && prev.cpl && t.cpl ? ` (${((t.cpl - prev.cpl) / prev.cpl * 100).toFixed(0)}% WoW)` : '';
      lines.push(`${p.label}: Spend ${fmtUSD(t.spend)}${spendChg} | Leads ${t.conversions} | CPL ${t.cpl ? fmtUSD(t.cpl) : 'N/A'}${cplChg} | CPC ${fmtUSD(t.cpc)} | CPM ${fmtUSD(t.cpm)}`);
    }
    const wFirst = wowWithData[0]!;
    const wLast = wowWithData[wowWithData.length - 1]!;
    const cplTrendPct = wFirst.cpl && wLast.cpl ? ((wLast.cpl - wFirst.cpl) / wFirst.cpl * 100).toFixed(0) + '%' : 'N/A';
    lines.push(`WoW efficiency: CPL ${wFirst.cpl ? fmtUSD(wFirst.cpl) : 'N/A'} → ${wLast.cpl ? fmtUSD(wLast.cpl) : 'N/A'} (${cplTrendPct} change) | ${wLast.cpl && wFirst.cpl && wLast.cpl > wFirst.cpl ? 'DETERIORATING — CPL rising' : 'efficiency stable or improving'}`);
  }

  // ── MoM trend ──
  const momWithData = ctx.mom_totals.filter(t => t !== null);
  if (momWithData.length >= 2) {
    lines.push('', '── MONTH-OVER-MONTH BUDGET & EFFICIENCY ──');
    for (let i = 0; i < ctx.mom_periods.length; i++) {
      const p = ctx.mom_periods[i];
      const t = ctx.mom_totals[i];
      if (!t) { lines.push(`${p.label}: no data`); continue; }
      const prev = i > 0 ? ctx.mom_totals[i - 1] : null;
      const spendChg = prev && prev.spend > 0 ? ` (${((t.spend - prev.spend) / prev.spend * 100).toFixed(0)}% MoM)` : '';
      const cplChg = prev && prev.cpl && t.cpl ? ` (${((t.cpl - prev.cpl) / prev.cpl * 100).toFixed(0)}% MoM)` : '';
      lines.push(`${p.label}: Spend ${fmtUSD(t.spend)}${spendChg} | Leads ${t.conversions} | CPL ${t.cpl ? fmtUSD(t.cpl) : 'N/A'}${cplChg} | CTR ${fmt(t.ctr)}%`);
    }
    const mFirst = momWithData[0]!;
    const mLast = momWithData[momWithData.length - 1]!;
    const momCplTrend = mFirst.cpl && mLast.cpl ? ((mLast.cpl - mFirst.cpl) / mFirst.cpl * 100).toFixed(0) + '%' : 'N/A';
    lines.push(`MoM trend: CPL ${momCplTrend} change over ${momWithData.length} months | Leads: ${mFirst.conversions} → ${mLast.conversions}`);
  }

  return lines.join('\n');
}

export async function runBiddingBudget(ctx: AnalysisContext): Promise<Recommendation[]> {
  try {
    const stream = client.messages.stream({
      model: 'claude-opus-4-6',
      max_tokens: 2000,
      thinking: { type: 'adaptive' },
      system: SYSTEM_PROMPT,
      messages: [{
        role: 'user',
        content: `Analyze this budget and bidding data:\n\n${buildBudgetMessage(ctx)}`
      }]
    });

    const msg = await stream.finalMessage();
    const text = msg.content.find(b => b.type === 'text')?.text || '[]';

    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (!jsonMatch) return getFallbackRecommendations(ctx);

    const recs = JSON.parse(jsonMatch[0]) as Recommendation[];
    return recs.map(r => ({ ...r, agent: 'Bidding & Budget' }));
  } catch (err) {
    console.error('Bidding agent error:', err);
    return getFallbackRecommendations(ctx);
  }
}

function getFallbackRecommendations(ctx: AnalysisContext): Recommendation[] {
  const paceRate = ctx.monthly_budget > 0
    ? (ctx.spent_to_date / ctx.monthly_budget) / (ctx.day_of_month / ctx.days_in_month)
    : 1;
  const projectedSpend = ctx.days_in_month > 0
    ? (ctx.spent_to_date / ctx.day_of_month) * ctx.days_in_month
    : 0;

  const recs: Recommendation[] = [];

  if (paceRate > 1.15) {
    recs.push({
      id: 'budget-overpacing',
      priority: 'high',
      title: `Reduce spend — overpacing at ${(paceRate * 100).toFixed(0)}%`,
      rationale: `At ${fmtUSD(ctx.spent_to_date)} spent by day ${ctx.day_of_month}, you're on pace to spend ${fmtUSD(projectedSpend)} — ${fmtUSD(projectedSpend - ctx.monthly_budget)} over your ${fmtUSD(ctx.monthly_budget)} monthly budget.`,
      action: `Reduce campaign budgets by ${Math.round((1 - 1 / paceRate) * 100)}% to hit your monthly target. Target ${fmtUSD((ctx.monthly_budget - ctx.spent_to_date) / Math.max(ctx.days_in_month - ctx.day_of_month, 1))}/day for the rest of the month.`,
      impact: `Brings projected month-end spend to ~${fmtUSD(ctx.monthly_budget)}.`,
      agent: 'Bidding & Budget',
    });
  } else if (paceRate < 0.7) {
    recs.push({
      id: 'budget-underpacing',
      priority: 'medium',
      title: `Increase spend — underpacing at ${(paceRate * 100).toFixed(0)}%`,
      rationale: `Only ${fmtUSD(ctx.spent_to_date)} of ${fmtUSD(ctx.monthly_budget)} budget spent by day ${ctx.day_of_month}. You're leaving money on the table.`,
      action: `Increase daily budgets by 30-40% to utilize remaining budget. Target ${fmtUSD((ctx.monthly_budget - ctx.spent_to_date) / Math.max(ctx.days_in_month - ctx.day_of_month, 1))}/day.`,
      impact: 'Maximizes reach and conversion opportunities within budget.',
      agent: 'Bidding & Budget',
    });
  }

  // Top campaign to scale
  const topCamp = ctx.campaigns[0];
  const bottomCamp = ctx.campaigns[ctx.campaigns.length - 1];
  if (topCamp && bottomCamp && ctx.campaigns.length > 1) {
    recs.push({
      id: 'budget-realloc',
      priority: 'medium',
      title: `Reallocate from "${bottomCamp.campaign_name}" to "${topCamp.campaign_name}"`,
      rationale: `"${topCamp.campaign_name}" has better efficiency (CTR ${topCamp.ctr.toFixed(2)}%, CPC ${fmtUSD(topCamp.cpc)}) vs "${bottomCamp.campaign_name}" (CTR ${bottomCamp.ctr.toFixed(2)}%, CPC ${fmtUSD(bottomCamp.cpc)}).`,
      action: `Shift ${fmtUSD(bottomCamp.spend * 0.2)} from "${bottomCamp.campaign_name}" to "${topCamp.campaign_name}".`,
      impact: 'Expected improvement in blended CPC and conversion volume.',
      agent: 'Bidding & Budget',
    });
  }

  return recs.length > 0 ? recs : [{
    id: 'budget-1',
    priority: 'medium',
    title: 'Review budget pacing',
    rationale: `${fmtUSD(ctx.total_spend)} spent this period across ${ctx.campaigns.length} campaigns.`,
    action: 'Check campaign-level spend distribution and adjust daily budgets accordingly.',
    impact: 'Better spend efficiency and budget utilization.',
    agent: 'Bidding & Budget',
  }];
}
