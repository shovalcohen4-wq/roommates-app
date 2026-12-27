import { Router } from 'express';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { withUser } from './db.js';
import { requireUser } from './auth.js';

const MAX = 5 * 1024 * 1024;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX, files: 1 } });

// סוגי קבצים מותרים: תמונות ו-PDF בלבד (קבלות, תקלות, חוזה)
const MIME: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'application/pdf': 'pdf',
};

const meta = z.object({
  apartment_id: z.string().uuid(),
  kind: z.enum(['expenses', 'issues', 'contract', 'bills', 'rent']),
});

export const filesRouter = Router();
filesRouter.use(requireUser);

filesRouter.post('/', upload.single('file'), async (req, res) => {
  const m = meta.safeParse(req.body);
  const f = req.file;
  if (!m.success || !f || !f.size) return res.status(400).json({ error: 'קובץ לא תקין' });
  const ext = MIME[f.mimetype];
  if (!ext) return res.status(400).json({ error: 'ניתן להעלות תמונה או PDF בלבד' });
  const path = `${m.data.apartment_id}/${m.data.kind}/${randomUUID()}.${ext}`;
  // מדיניות ה-RLS "files: upload" קובעת מי רשאי להעלות לאיזה סוג
  await withUser(req.userId!, (c) =>
    c.query('insert into files (path, apartment_id, kind, mime, size, data) values ($1, $2, $3, $4, $5, $6)',
      [path, m.data.apartment_id, m.data.kind, f.mimetype, f.size, f.buffer]));
  res.json({ path });
});

filesRouter.get('/', async (req, res) => {
  const path = z.string().max(300).safeParse(req.query.path);
  if (!path.success) return res.status(400).json({ error: 'נתיב לא תקין' });
  const row = await withUser(req.userId!, async (c) =>
    (await c.query('select mime, data from files where path = $1', [path.data])).rows[0]);
  if (!row) return res.status(404).json({ error: 'הקובץ לא נמצא' });
  res.setHeader('Content-Type', row.mime);
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(row.data);
});
