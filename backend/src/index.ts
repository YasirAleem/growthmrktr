import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import cron from 'node-cron';
import './db/connection'; // runs seed on import
import { getAllIntegrations } from './db/connection';
import { fetchKPIs } from './services/metaApi';
import budgetRouter from './routes/budget';
import integrationsRouter from './routes/integrations';
import aiRouter from './routes/ai';
import metaRouter from './routes/meta';
import mediaPlanRouter from './routes/mediaPlan';
import notesRouter from './routes/notes';
import funnelRouter from './routes/funnel';

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors({ origin: 'http://localhost:5173' }));
app.use(express.json());

app.use('/api/budget', budgetRouter);
app.use('/api/integrations', integrationsRouter);
app.use('/api/ai', aiRouter);
app.use('/api/meta', metaRouter);
app.use('/api/media-plan', mediaPlanRouter);
app.use('/api/notes', notesRouter);
app.use('/api/funnel', funnelRouter);

app.get('/api/health', (_req, res) => res.json({ ok: true }));

// ---- Daily Meta sync cron (runs at 00:05 every day) ----
async function runDailySync() {
  console.log('[cron] Starting daily Meta Ads sync...');
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const since = `${year}-${month}-01`;
  const until = `${year}-${month}-${day}`;

  const connected = getAllIntegrations().filter(
    i => i.platform === 'meta' && i.connected
  );

  for (const integration of connected) {
    try {
      await fetchKPIs(integration.client_id, since, until);
      console.log(`[cron] Synced ${integration.client_id} (${since} → ${until})`);
    } catch (err) {
      console.error(`[cron] Failed to sync ${integration.client_id}:`, err);
    }
  }

  console.log(`[cron] Daily sync complete. ${connected.length} client(s) synced.`);
}

// Run at 00:05 every day
cron.schedule('5 0 * * *', runDailySync, { timezone: 'UTC' });

app.listen(PORT, () => {
  console.log(`Backend running on http://localhost:${PORT}`);
});
