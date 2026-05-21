import type { AnalysisContext } from '../services/analysisContext';
import type { Recommendation } from './creativeAnalyst';
import { runCreativeAnalyst } from './creativeAnalyst';
import { runBiddingBudget } from './biddingBudget';
import { runAudienceAnalyst } from './audienceAnalyst';
import type { Response } from 'express';

const PRIORITY_WEIGHT = { high: 3, medium: 2, low: 1 };

export async function runOrchestrator(context: AnalysisContext, res: Response): Promise<void> {
  const sendEvent = (event: string, payload: object) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
  };

  sendEvent('status', { message: `Starting analysis for ${context.since} → ${context.until}…`, phase: 'init' });

  try {
    sendEvent('status', { message: 'Running Creative, Bidding & Budget, and Audience analysts in parallel…', phase: 'running' });

    const [creative, bidding, audience] = await Promise.all([
      runCreativeAnalyst(context),
      runBiddingBudget(context),
      runAudienceAnalyst(context),
    ]);

    const all: Recommendation[] = [...bidding, ...creative, ...audience];
    all.sort((a, b) => PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority]);

    for (const rec of all) {
      sendEvent('recommendation', rec);
    }

    sendEvent('done', { total: all.length });
  } catch (err) {
    console.error('Orchestrator error:', err);
    sendEvent('error', { message: 'Analysis failed. Please try again.' });
  }
}
