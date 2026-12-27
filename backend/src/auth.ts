import { Router, type NextFunction, type Request, type Response } from 'express';
import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { sys, withUser } from './db.js';
import { mailEnabled, sendMail } from './mail.js';

const SECRET = process.env.JWT_SECRET ?? '';
if (SECRET.length < 32) throw new Error('JWT_SECRET must be set (32+ chars)');

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request { userId?: string }
  }
}

export const signToken = (userId: string) =>
  jwt.sign({ sub: userId }, SECRET, { algorithm: 'HS256', expiresIn: '7d' });

/** המשתמש שהטוקן שייך לו, או null. טוקן שנוצר לפני איפוס הסיסמה כבר לא תקף */
export async function userFromToken(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  let p: jwt.JwtPayload;
  try {
    p = jwt.verify(token, SECRET, { algorithms: ['HS256'] }) as jwt.JwtPayload;
  } catch {
    return null;
  }
  if (typeof p.sub !== 'string' || !/^[0-9a-f-]{36}$/.test(p.sub) || !Number.isInteger(p.iat)) return null;
  return (await sys('select auth.session_ok($1, $2) as ok', [p.sub, p.iat])).rows[0].ok ? p.sub : null;
}

export const bearer = (req: Request) => req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];

export async function requireUser(req: Request, res: Response, next: NextFunction) {
  const uid = await userFromToken(bearer(req));
  if (!uid) return res.status(401).json({ error: 'נדרשת התחברות' });
  req.userId = uid;
  next();
}

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });

const signupBody = z.object({
  email: z.string().trim().email().max(200),
  password: z.string().min(6).max(200),
  full_name: z.string().trim().min(1).max(100),
  phone: z.string().trim().max(30).optional().default(''),
});
const loginBody = z.object({ email: z.string().trim().max(200), password: z.string().max(200) });

export const authRouter = Router();

authRouter.post('/signup', limiter, async (req, res) => {
  const b = signupBody.safeParse(req.body);
  if (!b.success) return res.status(400).json({ error: 'פרטי הרשמה לא תקינים' });
  const hash = await bcrypt.hash(b.data.password, 10);
  try {
    const { rows } = await sys('select auth.sign_up($1, $2, $3) as id', [
      b.data.email, hash, { full_name: b.data.full_name, phone: b.data.phone || null },
    ]);
    res.json({ token: signToken(rows[0].id) });
  } catch (e) {
    if (String((e as Error).message).includes('EMAIL_TAKEN'))
      return res.status(409).json({ error: 'כתובת האימייל כבר רשומה' });
    throw e;
  }
});

authRouter.post('/login', limiter, async (req, res) => {
  const b = loginBody.safeParse(req.body);
  if (!b.success) return res.status(400).json({ error: 'אימייל או סיסמה שגויים' });
  const { rows } = await sys('select id, password_hash from auth.login_lookup($1)', [b.data.email]);
  const ok = rows[0] && (await bcrypt.compare(b.data.password, rows[0].password_hash));
  if (!ok) return res.status(401).json({ error: 'אימייל או סיסמה שגויים' });
  res.json({ token: signToken(rows[0].id) });
});

// ---------- שכחתי סיסמה ----------
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const forgotLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false, message: { error: 'יותר מדי בקשות. נסו שוב בעוד רבע שעה' },
});

authRouter.post('/forgot', forgotLimiter, async (req, res) => {
  const b = z.object({ email: z.string().trim().email().max(200) }).safeParse(req.body);
  if (!b.success) return res.status(400).json({ error: 'כתובת אימייל לא תקינה' });
  if (!mailEnabled()) return res.status(503).json({ error: 'שליחת מיילים עדיין לא הופעלה בשרת' });
  const token = randomBytes(32).toString('base64url');
  const to = (await sys('select auth.start_password_reset($1, $2) as email', [b.data.email, sha256(token)])).rows[0].email as string | null;
  // אותה תשובה בין אם יש חשבון ובין אם אין, ובלי להמתין לשליחה, כדי לא לחשוף מי רשום
  res.json({ ok: true });
  if (!to) return;
  // הכתובת מההגדרות ולא מהבקשה. הקוד אחרי # ולכן לא נשלח לשרתים ולא נשמר בלוגים
  const link = `${(process.env.FRONTEND_ORIGIN ?? '').split(',')[0].trim()}/reset#${token}`;
  sendMail(to, 'איפוס סיסמה · דירה משותפת', `<div dir="rtl" style="font-family:Arial,sans-serif;font-size:16px;line-height:1.6">
<p>שלום,</p><p>התקבלה בקשה לאיפוס הסיסמה שלך באפליקציה דירה משותפת.</p>
<p><a href="${link}">בחירת סיסמה חדשה</a></p>
<p>הקישור תקף ל-30 דקות ולשימוש אחד. אם לא ביקשת לאפס את הסיסמה, אפשר להתעלם מהמייל.</p></div>`)
    .catch((e) => console.error('reset mail failed', (e as Error).message));
});

authRouter.post('/reset', limiter, async (req, res) => {
  const b = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/), password: z.string().min(6).max(200) }).safeParse(req.body);
  if (!b.success) return res.status(400).json({ error: 'הקישור לא תקין, או שהסיסמה קצרה מ-6 תווים' });
  const { rows } = await sys('select auth.finish_password_reset($1, $2) as id', [sha256(b.data.token), await bcrypt.hash(b.data.password, 10)]);
  if (!rows[0].id) return res.status(400).json({ error: 'הקישור כבר נוצל או שפג תוקפו. אפשר לבקש קישור חדש' });
  res.json({ ok: true });
});

authRouter.get('/me', requireUser, async (req, res) => {
  const profile = await withUser(req.userId!, async (c) =>
    (await c.query('select * from profiles where id = auth.uid()')).rows[0] ?? null);
  if (!profile) return res.status(401).json({ error: 'המשתמש לא נמצא' });
  res.json({ profile });
});
