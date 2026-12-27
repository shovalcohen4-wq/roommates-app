import { Router } from 'express';
import webpush from 'web-push';
import { z } from 'zod';
import { sys } from './db.js';
import { requireUser } from './auth.js';

/**
 * Web Push: התראות למכשיר גם כשהאפליקציה סגורה. כבוי כל עוד לא הוגדרו מפתחות VAPID.
 * השרת שולח בקשה לכתובת שהדפדפן מסר, ולכן מותרים רק שירותי ה-Push של הדפדפנים (מניעת SSRF).
 */
const HOSTS = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/;
export const allowedEndpoint = (s: string) => {
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && !u.port && !u.username && !u.password && HOSTS.test(u.hostname);
  } catch { return false; }
};

const keys = () => {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } = process.env;
  if (!publicKey || !privateKey) return null;
  // התקן דורש כתובת https או mailto; בפיתוח מקומי הכתובת היא http
  const origin = (process.env.FRONTEND_ORIGIN ?? '').split(',')[0].trim();
  return { publicKey, privateKey, subject: origin.startsWith('https://') ? origin : 'mailto:dev@example.com' };
};

export const pushRouter = Router();
pushRouter.use(requireUser);

pushRouter.get('/key', (_req, res) => res.json({ key: keys()?.publicKey ?? null }));

const b64 = z.string().regex(/^[A-Za-z0-9_-]+={0,2}$/);
const subscription = z.object({
  endpoint: z.string().max(1000).refine(allowedEndpoint).transform((s) => new URL(s).href), // נשמר בדיוק מה שנבדק
  keys: z.object({ p256dh: b64.max(200), auth: b64.max(100) }),
});

pushRouter.post('/subscribe', async (req, res) => {
  const b = subscription.safeParse(req.body);
  if (!b.success) return res.status(400).json({ error: 'הדפדפן הזה לא נתמך' });
  await sys('select public.save_push($1, $2, $3, $4)', [req.userId, b.data.endpoint, b.data.keys.p256dh, b.data.keys.auth]);
  res.json({ ok: true });
});

pushRouter.post('/unsubscribe', async (req, res) => {
  const b = z.object({ endpoint: z.string().max(1000) }).safeParse(req.body);
  if (!b.success) return res.status(400).json({ error: 'בקשה לא תקינה' });
  await sys('select public.drop_push($1, $2)', [req.userId, b.data.endpoint]);
  res.json({ ok: true });
});

interface Claim {
  subs: { endpoint: string; p256dh: string; auth: string }[];
  items: { id: string; title: string; body: string; link: string | null }[];
}

/** שולח למכשירי המשתמש את ההתראות החדשות שלו. נקרא מ-live.ts על כל התראה שנוצרה */
export async function pushTo(userId: string): Promise<void> {
  const vapidDetails = keys();
  if (!vapidDetails) return;
  const claim = (await sys('select public.claim_push($1) as c', [userId])).rows[0].c as Claim | null;
  if (!claim) return;
  await Promise.all(claim.subs.flatMap((s) => claim.items.map(async (n) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(n),
        { vapidDetails, TTL: 24 * 3600, timeout: 10_000 });
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await sys('select public.drop_push(null, $1)', [s.endpoint]);
      else console.error('push failed', status ?? (e as Error).message);
    }
  })));
}
