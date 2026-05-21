import { Router } from 'express';
import { getBudget, setBudget } from '../db/connection';

const router = Router();

router.get('/:clientId', (req, res) => {
  const row = getBudget(req.params.clientId);
  if (!row) return res.status(404).json({ error: 'Client not found' });

  const paceRate = (row.spent_to_date / row.monthly_budget) / (row.day_of_month / row.days_in_month);
  const remaining = row.monthly_budget - row.spent_to_date;
  const daysLeft = row.days_in_month - row.day_of_month;
  const recDailySpend = daysLeft > 0 ? remaining / daysLeft : 0;

  let status: 'Overpacing' | 'Underpacing' | 'On Track';
  if (paceRate > 1.1) status = 'Overpacing';
  else if (paceRate < 0.9) status = 'Underpacing';
  else status = 'On Track';

  res.json({
    client_id: row.client_id,
    monthly_budget: row.monthly_budget,
    spent_to_date: row.spent_to_date,
    remaining,
    day_of_month: row.day_of_month,
    days_in_month: row.days_in_month,
    pace_rate: paceRate,
    rec_daily_spend: recDailySpend,
    status,
    synced_at: row.synced_at,
  });
});

router.put('/:clientId', (req, res) => {
  const { monthly_budget, spent_to_date } = req.body;
  const now = new Date();
  setBudget({
    client_id: req.params.clientId,
    monthly_budget,
    spent_to_date,
    day_of_month: now.getDate(),
    days_in_month: new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate(),
    synced_at: now.toISOString(),
  });
  res.json({ ok: true });
});

export default router;
