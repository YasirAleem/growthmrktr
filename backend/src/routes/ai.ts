import { Router } from 'express';
import { buildAnalysisContext } from '../services/analysisContext';
import { runOrchestrator } from '../agents/orchestrator';

const router = Router();

router.post('/analyze', async (req, res) => {
  const clientId: string = req.body.clientId || 'cheeky-denver';
  const since: string | undefined = req.body.since;
  const until: string | undefined = req.body.until;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.flushHeaders();

  try {
    const context = await buildAnalysisContext(clientId, since, until);
    await runOrchestrator(context, res);
  } catch (err) {
    res.write(`event: error\ndata: ${JSON.stringify({ message: 'Failed to run analysis' })}\n\n`);
  } finally {
    res.end();
  }
});

export default router;
