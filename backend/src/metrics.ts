import { createHash, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { sys } from './db.js';
import { bearer } from './auth.js';

/** מדדי הצלחה למפעילי האפליקציה: מספרים מצטברים בלבד. הגישה עם METRICS_TOKEN; בלעדיו הנתיב סגור */
const hash = (s: string) => createHash('sha256').update(s).digest();

export const metricsRouter = Router();
metricsRouter.get('/', rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false }), async (req, res) => {
  const token = process.env.METRICS_TOKEN ?? '';
  if (token.length < 24) return res.status(503).json({ error: 'המדדים לא הופעלו בשרת' });
  if (!timingSafeEqual(hash(bearer(req) ?? ''), hash(token))) return res.status(403).json({ error: 'קוד שגוי' });
  res.setHeader('Cache-Control', 'no-store');
  res.json((await sys('select public.app_metrics() as m')).rows[0].m);
});
