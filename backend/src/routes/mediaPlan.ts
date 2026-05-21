import { Router } from 'express';
import { getMediaPlan, setMediaPlan } from '../db/connection';

const router = Router();

router.get('/', (req, res) => {
  const clientId = (req.query.clientId as string) || 'cheeky-denver';
  const row = getMediaPlan(clientId);
  res.json(row?.data || null);
});

router.put('/', (req, res) => {
  const clientId = (req.query.clientId as string) || 'cheeky-denver';
  const data = req.body;
  if (!data) return res.status(400).json({ error: 'body required' });
  setMediaPlan(clientId, data);
  res.json({ ok: true });
});

export default router;
