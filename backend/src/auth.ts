import { Router, type NextFunction, type Request, type Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { sys, withUser } from './db.js';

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

export function userFromToken(token: string | undefined): string | null {
  if (!token) return null;
  try {
    const p = jwt.verify(token, SECRET, { algorithms: ['HS256'] }) as jwt.JwtPayload;
    return typeof p.sub === 'string' && /^[0-9a-f-]{36}$/.test(p.sub) ? p.sub : null;
  } catch {
    return null;
  }
}

export const bearer = (req: Request) => req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];

export function requireUser(req: Request, res: Response, next: NextFunction) {
  const uid = userFromToken(bearer(req));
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

authRouter.get('/me', requireUser, async (req, res) => {
  const profile = await withUser(req.userId!, async (c) =>
    (await c.query('select * from profiles where id = auth.uid()')).rows[0] ?? null);
  if (!profile) return res.status(401).json({ error: 'המשתמש לא נמצא' });
  res.json({ profile });
});
