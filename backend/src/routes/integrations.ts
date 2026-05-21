import { Router } from 'express';
import { getIntegration, setIntegration, deleteIntegration } from '../db/connection';
import { encrypt } from '../services/metaApi';

const router = Router();

router.get('/meta', (req, res) => {
  const clientId = (req.query.clientId as string) || 'cheeky-denver';
  const row = getIntegration(clientId, 'meta');
  if (!row) return res.json({ connected: false });
  res.json({ connected: row.connected, app_id: row.app_id, ad_account_id: row.ad_account_id, updated_at: row.updated_at });
});

router.post('/meta', (req, res) => {
  const { clientId = 'cheeky-denver', app_id, app_secret, access_token, ad_account_id } = req.body;
  if (!app_id || !app_secret || !access_token) {
    return res.status(400).json({ error: 'app_id, app_secret, and access_token are required' });
  }
  setIntegration({
    client_id: clientId,
    platform: 'meta',
    app_id,
    app_secret_enc: encrypt(app_secret),
    access_token_enc: encrypt(access_token),
    ad_account_id: ad_account_id || '',
    connected: true,
    updated_at: new Date().toISOString(),
  });
  res.json({ ok: true, connected: true });
});

router.delete('/meta', (req, res) => {
  const clientId = (req.query.clientId as string) || 'cheeky-denver';
  deleteIntegration(clientId, 'meta');
  res.json({ ok: true, connected: false });
});

// ---- GoHighLevel ----

router.get('/ghl', (req, res) => {
  const clientId = (req.query.clientId as string) || 'cheeky-denver';
  const row = getIntegration(clientId, 'ghl');
  if (!row) return res.json({ connected: false });
  res.json({ connected: row.connected, location_id: row.ad_account_id, updated_at: row.updated_at });
});

router.post('/ghl', (req, res) => {
  const { clientId = 'cheeky-denver', private_token, location_id } = req.body;
  if (!private_token) {
    return res.status(400).json({ error: 'private_token is required' });
  }
  if (!location_id) {
    return res.status(400).json({ error: 'location_id is required' });
  }
  setIntegration({
    client_id: clientId,
    platform: 'ghl',
    app_id: '',
    app_secret_enc: '',
    access_token_enc: encrypt(private_token),
    ad_account_id: location_id,
    connected: true,
    updated_at: new Date().toISOString(),
  });
  res.json({ ok: true, connected: true });
});

router.delete('/ghl', (req, res) => {
  const clientId = (req.query.clientId as string) || 'cheeky-denver';
  deleteIntegration(clientId, 'ghl');
  res.json({ ok: true, connected: false });
});

export default router;
