import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { withUser } from './db.js';
import { requireUser } from './auth.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
const uuid = z.string().uuid();
const side = z.coerce.number().int().min(1).max(20_000);
const meta = z.object({
  listing_id: uuid, name: z.string().trim().min(1).max(40), kind: z.enum(['photo', 'pano', 'walk']), width: side, height: side,
});
const isJpeg = (b: Buffer) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

/** סיור וירטואלי במודעה. מי רואה ומי עורך — נקבע ב-RLS של tour_rooms (מיגרציה 006) */
export const toursRouter = Router();
toursRouter.use(requireUser);

toursRouter.get('/', async (req, res) => {
  const id = uuid.safeParse(req.query.listing_id);
  if (!id.success) return res.status(400).json({ error: 'בקשה לא תקינה' });
  const rows = await withUser(req.userId!, async (c) => (await c.query(
    'select id, name, kind, width, height from tour_rooms where listing_id = $1 order by created_at', [id.data])).rows);
  res.json({ data: rows });
});

toursRouter.post('/', upload.single('file'), async (req, res) => {
  const m = meta.safeParse(req.body);
  // הלקוח ממיר כל תמונה או סרטון ל-JPEG, וכך גם נמחק מידע מיקום מהתמונה
  if (!m.success || !req.file || !isJpeg(req.file.buffer)) return res.status(400).json({ error: 'קובץ לא תקין' });
  const d = m.data;
  await withUser(req.userId!, (c) => c.query(
    'insert into tour_rooms (listing_id, name, kind, width, height, data) values ($1, $2, $3, $4, $5, $6)',
    [d.listing_id, d.name, d.kind, d.width, d.height, req.file!.buffer]));
  res.json({ ok: true });
});

toursRouter.get('/:id/media', async (req, res) => {
  const id = uuid.safeParse(req.params.id);
  if (!id.success) return res.status(400).json({ error: 'בקשה לא תקינה' });
  const row = await withUser(req.userId!, async (c) =>
    (await c.query('select data from tour_rooms where id = $1', [id.data])).rows[0]);
  if (!row) return res.status(404).json({ error: 'החדר לא נמצא' });
  res.setHeader('Content-Type', 'image/jpeg');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(row.data);
});

toursRouter.delete('/:id', async (req, res) => {
  const id = uuid.safeParse(req.params.id);
  if (!id.success) return res.status(400).json({ error: 'בקשה לא תקינה' });
  const n = await withUser(req.userId!, async (c) => (await c.query('delete from tour_rooms where id = $1', [id.data])).rowCount);
  if (!n) return res.status(404).json({ error: 'החדר לא נמצא' });
  res.json({ ok: true });
});
