import { Router } from 'express';
import { getNotes, addNote, deleteNote, NoteRow, NoteCategory } from '../db/connection';

const router = Router();

const VALID_CATEGORIES: NoteCategory[] = ['General', 'Decision', 'Milestone', 'Action Item'];

router.get('/', (req, res) => {
  const clientId = (req.query.clientId as string) || 'cheeky-denver';
  const category = req.query.category as string | undefined;
  let notes = getNotes(clientId);
  if (category && category !== 'All') {
    notes = notes.filter(n => n.category === category);
  }
  res.json(notes);
});

router.post('/', (req, res) => {
  const { clientId = 'cheeky-denver', content, category = 'General' } = req.body;
  if (!content?.trim()) return res.status(400).json({ error: 'content is required' });
  if (!VALID_CATEGORIES.includes(category)) return res.status(400).json({ error: 'invalid category' });

  const note: NoteRow = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    client_id: clientId,
    content: content.trim(),
    category,
    created_at: new Date().toISOString(),
  };
  addNote(note);
  res.json(note);
});

router.delete('/:id', (req, res) => {
  const ok = deleteNote(req.params.id);
  if (!ok) return res.status(404).json({ error: 'note not found' });
  res.json({ ok: true });
});

export default router;
