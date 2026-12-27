import type { Request, Response } from 'express';
import { Client } from './driver.js';
import { bearer, userFromToken } from './auth.js';
import { withUser } from './db.js';
import { pushTo } from './push.js';

/**
 * עדכונים בזמן אמת (Server-Sent Events).
 * המסד שולח pg_notify('changes') עם טבלה + דירה בלבד; כאן מחליטים מי מקבל:
 * טבלאות פנימיות (הוצאות, משימות, צ'אט פנימי) — רק חברי הדירה, לא המשכיר.
 */
interface Client {
  res: Response;
  userId: string;
  member: Set<string>;
  view: Set<string>;
}

const clients = new Set<Client>();
const MEMBER_ONLY = new Set(['expenses', 'tasks', 'settlements', 'calendar_events', 'guest_visits', 'quiet_times']);

async function loadScope(c: Client) {
  const { member, landlord } = await withUser(c.userId, async (tx) => ({
    member: (await tx.query('select apartment_id from apartment_members where user_id = auth.uid()')).rows,
    landlord: (await tx.query('select id from apartments where landlord_id = auth.uid()')).rows,
  }));
  c.member = new Set(member.map((r) => r.apartment_id));
  c.view = new Set([...c.member, ...landlord.map((r) => r.id)]);
}

function route(ev: { t: string; a?: string; u?: string; c?: string }) {
  for (const c of clients) {
    let ok: boolean;
    if (ev.t === 'notifications') ok = ev.u === c.userId;
    else if (!ev.a) ok = false;
    else if (MEMBER_ONLY.has(ev.t) || (ev.t === 'messages' && ev.c === 'internal')) ok = c.member.has(ev.a);
    else ok = c.view.has(ev.a);
    if (ev.t === 'apartment_members') {
      // שינוי בחברות — מרעננים הרשאות לכל המחוברים, ושולחים רק למי שרואה את הדירה
      loadScope(c).catch(() => {});
    }
    if (ok) c.res.write(`data: ${JSON.stringify({ t: ev.t, a: ev.a, c: ev.c })}\n\n`);
  }
}

/** האזנה קבועה ל-LISTEN (חיבור ישיר, לא דרך ה-pooler) עם חיבור מחדש */
export function startListener() {
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL!;
  const connect = async () => {
    const client = new Client({ connectionString: url });
    client.on('error', () => {});
    client.on('end', () => setTimeout(connect, 3000));
    client.on('notification', (n) => {
      try {
        const ev = JSON.parse(n.payload ?? '{}');
        route(ev);
        if (ev.t === 'notifications' && ev.u) pushTo(ev.u).catch((e) => console.error('push failed', (e as Error).message));
      } catch { /* ignore */ }
    });
    try {
      await client.connect();
      await client.query('listen changes');
    } catch {
      setTimeout(connect, 3000);
    }
  };
  connect();
}

export async function liveHandler(req: Request, res: Response) {
  const userId = await userFromToken(bearer(req));
  if (!userId) return res.status(401).end();
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  const c: Client = { res, userId, member: new Set(), view: new Set() };
  await loadScope(c).catch(() => {});
  clients.add(c);
  res.write(': ok\n\n');
  const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
  req.on('close', () => { clearInterval(ping); clients.delete(c); });
}
