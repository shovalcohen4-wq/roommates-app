import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { sys } from './db.js';
import { requireUser } from './auth.js';

/**
 * תשלומים: שדרוג לפרימיום, תשלום חוב בין שותפים והקפצת מודעה.
 * עדיין אין ספק סליקה. PAYMENTS_MODE=demo מדמה תשלום שאושר — לא נאסף אמצעי תשלום ולא עובר כסף.
 * בלי המשתנה התשלומים כבויים, כדי שאף אחד לא יחשוב ששילם.
 * חיבור ספק אמיתי: לקרוא ל-record_* רק מתוך webhook חתום של הספק, ולא מהבקשה של הלקוח.
 */
export const PREMIUM_PRICE = 19.9; // ₪ לדירה ל-30 יום
export const BOOST_PRICE = 29.9; // ₪ למודעה, חד-פעמי

const mode = () => (process.env.PAYMENTS_MODE === 'demo' ? 'demo' : null);

export const paymentsRouter = Router();
paymentsRouter.use(requireUser);

paymentsRouter.get('/config', (_req, res) => res.json({ mode: mode(), price: PREMIUM_PRICE, boost_price: BOOST_PRICE }));

paymentsRouter.use((_req, res, next) => {
  if (!mode()) return res.status(503).json({ error: 'התשלומים באפליקציה עדיין לא פעילים' });
  next();
});

// המחיר, הסכום וההרשאה נקבעים במסד ובשרת; הלקוח שולח מזהה בלבד
paymentsRouter.post('/premium', async (req, res) => {
  const b = z.object({ apartment_id: z.string().uuid() }).safeParse(req.body);
  if (!b.success) return res.status(400).json({ error: 'בקשה לא תקינה' });
  const { rows } = await sys('select public.record_premium($1, $2, $3, $4, $5) as until',
    [req.userId, b.data.apartment_id, PREMIUM_PRICE, 'demo', randomUUID()]);
  res.json({ premium_until: rows[0].until });
});

paymentsRouter.post('/boost', async (req, res) => {
  const b = z.object({ listing_id: z.string().uuid() }).safeParse(req.body);
  if (!b.success) return res.status(400).json({ error: 'בקשה לא תקינה' });
  await sys('select public.record_listing_boost($1, $2, $3, $4, $5)', [req.userId, b.data.listing_id, BOOST_PRICE, 'demo', randomUUID()]);
  res.json({ ok: true });
});

paymentsRouter.post('/settlement', async (req, res) => {
  const b = z.object({ settlement_id: z.string().uuid() }).safeParse(req.body);
  if (!b.success) return res.status(400).json({ error: 'בקשה לא תקינה' });
  await sys('select public.record_settlement_payment($1, $2, $3, $4)', [req.userId, b.data.settlement_id, 'demo', randomUUID()]);
  res.json({ ok: true });
});
