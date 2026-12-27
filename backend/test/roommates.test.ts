// עזיבה וכניסה של שותפים, פרימיום, תשלומים, סריקת קבלות, תזכורות ויומן. אותן דרישות סביבה כמו api.test.ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { sys } from '../src/db.js';
import { buildIcs } from '../src/calendar.js';

const app = createApp();
const run = randomUUID().slice(0, 8);
type U = { token: string; id: string };
const auth = (u: U) => ({ Authorization: `Bearer ${u.token}` });
const db = (u: U, body: object) => request(app).post('/api/db/query').set(auth(u)).send(body);
const rpc = (u: U, fn: string, args: object = {}) => request(app).post(`/api/db/rpc/${fn}`).set(auth(u)).send({ args });
const pay = (u: U, what: string, body: object) => request(app).post(`/api/payments/${what}`).set(auth(u)).send(body);
const rows = async (u: U, table: string, filters: unknown[] = []) => (await db(u, { table, op: 'select', filters })).body.data;

async function signup(name: string, role = 'tenant'): Promise<U> {
  const r = await request(app).post('/api/auth/signup')
    .send({ email: `${name}-r-${run}@test.local`, password: 'secret123', full_name: name });
  const u = { token: r.body.token as string, id: '' };
  u.id = (await request(app).get('/api/auth/me').set(auth(u))).body.profile.id;
  await db(u, { table: 'profiles', op: 'update', values: { role }, filters: [['id', 'eq', u.id]] });
  return u;
}
const code = async (u: U, apt: string) => (await rows(u, 'apartments', [['id', 'eq', apt]]))[0].invite_code as string;
const expense = (u: U, apt: string, amount: number) =>
  db(u, { table: 'expenses', op: 'insert', values: { apartment_id: apt, created_by: u.id, amount } });
const notes = (u: U, type: string) => rows(u, 'notifications', [['type', 'eq', type]]);

let a: U, b: U, c: U, d: U, landlord: U, stranger: U, apt: string;
let fake: Server, reply: { status?: number; stop?: string; text: string }, seen: any;

beforeAll(async () => {
  process.env.PAYMENTS_MODE = 'demo';
  // שרת מדומה במקום Claude: בודק מה נשלח ומחזיר תשובה קבועה
  fake = createServer((req, res) => {
    let s = '';
    req.on('data', (x) => (s += x));
    req.on('end', () => {
      seen = { body: JSON.parse(s), beta: req.headers['anthropic-beta'] };
      res.writeHead(reply.status ?? 200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(reply.status ? { type: 'error', error: { type: 'x', message: 'x' } }
        : { id: 'm', type: 'message', role: 'assistant', model: 'x', stop_reason: reply.stop ?? 'end_turn', usage: {}, content: [{ type: 'text', text: reply.text }] }));
    });
  });
  await new Promise<void>((ok) => fake.listen(0, '127.0.0.1', ok));
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;

  [a, b, c, d, landlord, stranger] = await Promise.all([
    signup('Ana'), signup('Ben'), signup('Gil'), signup('Dor'), signup('Lea', 'landlord'), signup('Zoe')]);
  apt = (await rpc(a, 'create_apartment', { p_address: `אלנבי ${run}`, p_rent: 6000 })).body.data;
}, 60_000);
afterAll(() => { fake.close(); delete process.env.ANTHROPIC_API_KEY; });

describe('a roommate joins', () => {
  it('while one person sets the apartment up, earlier expenses stay shared', async () => {
    await expense(a, apt, 90);
    const k = await code(a, apt);
    for (const u of [b, landlord]) expect((await rpc(u, 'join_apartment', { p_code: k })).status).toBe(200);
    expect((await rows(a, 'billing_periods', [['apartment_id', 'eq', apt]]))).toHaveLength(1);
  });

  it('a later roommate does not pay for what came before them', async () => {
    const k = await code(a, apt);
    expect((await rpc(c, 'join_apartment', { p_code: k })).status).toBe(200);
    const s = await rows(a, 'settlements', [['apartment_id', 'eq', apt]]);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ from_user: b.id, to_user: a.id, amount: 45 });
    const periods = await rows(c, 'billing_periods', [['apartment_id', 'eq', apt]]);
    expect(periods.map((p: { kind: string }) => p.kind).sort()).toEqual(['join', null].sort());
    expect((await notes(a, 'members')).some((n: { title: string }) => n.title.includes('Gil'))).toBe(true);
    expect(await notes(landlord, 'members')).toHaveLength(1);
    // הצטרפות חוזרת לא סוגרת תקופה נוספת
    await expense(a, apt, 30);
    expect((await rpc(c, 'join_apartment', { p_code: k })).status).toBe(200);
    expect(await rows(a, 'billing_periods', [['apartment_id', 'eq', apt]])).toHaveLength(2);
  });

  it('a landlord cannot switch role and join their own apartment as a tenant', async () => {
    const role = (r: string) => db(landlord, { table: 'profiles', op: 'update', values: { role: r }, filters: [['id', 'eq', landlord.id]] });
    await role('tenant');
    expect((await rpc(landlord, 'join_apartment', { p_code: await code(landlord, apt) })).status).toBe(400);
    await role('landlord');
  });
});

describe('a roommate leaves', () => {
  let oldCode: string;
  it('cannot be done by deleting the membership or by someone outside', async () => {
    const del = await db(c, { table: 'apartment_members', op: 'delete', filters: [['user_id', 'eq', c.id]] });
    expect(del.status).toBe(403);
    for (const u of [stranger, landlord]) expect((await rpc(u, 'leave_apartment', { p_apartment: apt })).status).toBe(400);
  });

  it('settles with everyone, then splits only between those who stay', async () => {
    oldCode = await code(a, apt);
    // העדפה פגומה של שותף אחד לא חוסמת עזיבה
    await db(b, { table: 'profiles', op: 'update', values: { notification_prefs: { members: 'x', monthly_summary: 'x' } }, filters: [['id', 'eq', b.id]] });
    await expense(c, apt, 270); // בתקופה: a שילם 30, c שילם 270 → חלק של 100 לכל אחד
    await db(a, { table: 'tasks', op: 'insert', values: { apartment_id: apt, title: 'כלים', assigned_to: c.id } });
    expect((await rpc(c, 'leave_apartment', { p_apartment: apt })).status).toBe(200);

    const s = (await rows(a, 'settlements', [['apartment_id', 'eq', apt], ['to_user', 'eq', c.id]]));
    expect(s.map((x: any) => [x.from_user, x.amount]).sort()).toEqual([[a.id, 70], [b.id, 100]].sort());
    expect((await rows(a, 'apartment_members', [['apartment_id', 'eq', apt]])).map((m: any) => m.user_id).sort()).toEqual([a.id, b.id].sort());
    const [t] = await rows(a, 'tasks', [['title', 'eq', 'כלים']]);
    expect([a.id, b.id]).toContain(t.assigned_to);
    expect((await rows(a, 'former_members', [['apartment_id', 'eq', apt]]))[0].full_name).toBe('Gil');

    // התקופה הבאה מתחלקת לשניים בלבד
    await expense(a, apt, 200);
    await rpc(a, 'close_period', { p_apartment: apt, p_kind: 'reset' });
    const next = await rows(a, 'settlements', [['apartment_id', 'eq', apt], ['amount', 'eq', 100], ['to_user', 'eq', a.id]]);
    expect(next).toHaveLength(1);
    expect(next[0].from_user).toBe(b.id);
  });

  it('the one who left sees only their own transfers, and the old invite code stops working', async () => {
    for (const table of ['apartments', 'expenses', 'tasks', 'billing_periods', 'former_members', 'apartment_members'])
      expect(await rows(c, table, table === 'apartments' ? [['id', 'eq', apt]] : [['apartment_id', 'eq', apt]])).toEqual([]);
    expect((await rows(c, 'settlements')).every((s: any) => [s.from_user, s.to_user].includes(c.id))).toBe(true);
    const debts = (await rpc(c, 'former_debts')).body.data;
    expect(debts.map((x: any) => [x.other_name, x.amount, x.from_me])).toEqual([['Ben', 100, false], ['Ana', 70, false]]);
    expect((await rpc(stranger, 'former_debts')).body.data).toEqual([]);
    expect((await rpc(c, 'join_apartment', { p_code: oldCode })).status).toBe(400);
    // מי שעזב יכול לסמן שקיבל את הכסף
    await db(c, { table: 'settlements', op: 'update', values: { paid_at: new Date().toISOString() }, filters: [['from_user', 'eq', a.id], ['to_user', 'eq', c.id]] });
    expect((await rpc(c, 'former_debts')).body.data).toHaveLength(1);
  });

  it('the landlord still sees no settlements or former members', async () => {
    expect(await rows(landlord, 'settlements')).toEqual([]);
    expect(await rows(landlord, 'former_members')).toEqual([]);
  });

  it('someone can come in instead, and the last person can leave', async () => {
    const solo = (await rpc(d, 'create_apartment', { p_address: 'לבד', p_rent: 0 })).body.data;
    expect((await rpc(d, 'leave_apartment', { p_apartment: solo })).status).toBe(200);
    expect((await rpc(d, 'join_apartment', { p_code: await code(a, apt) })).status).toBe(200);
    expect(await rows(a, 'apartment_members', [['apartment_id', 'eq', apt]])).toHaveLength(3);
  });
});

describe('premium and payments', () => {
  const event = (u: U, extra = {}) => db(u, { table: 'calendar_events', op: 'insert', values: { apartment_id: apt, title: 'ערב סרט', event_date: '2027-03-05', event_time: '20:30', ...extra } });
  const open = async () => (await rows(b, 'settlements', [['from_user', 'eq', b.id], ['paid_at', 'is', null]])) as any[];

  it('premium features are closed in the free version', async () => {
    expect((await event(a)).status).toBe(403);
    expect((await rpc(a, 'create_calendar_link', { p_apartment: apt })).status).toBe(400);
    expect((await pay(b, 'settlement', { settlement_id: (await open())[0].id })).status).toBe(400);
  });

  it('a client cannot grant itself premium', async () => {
    expect((await db(a, { table: 'apartments', op: 'update', values: { premium_until: '2099-01-01' }, filters: [['id', 'eq', apt]] })).status).toBe(403);
    expect((await rpc(a, 'record_premium', { p_user: a.id })).status).toBe(400);
    expect((await db(a, { table: 'payments', op: 'select' })).status).toBe(400);
    for (const u of [stranger, c, landlord]) expect((await pay(u, 'premium', { apartment_id: apt })).status).toBe(400);
  });

  it('payments are off unless a mode is set', async () => {
    delete process.env.PAYMENTS_MODE;
    expect((await pay(a, 'premium', { apartment_id: apt })).status).toBe(503);
    process.env.PAYMENTS_MODE = 'demo';
  });

  it('one payment upgrades the whole apartment for 30 days', async () => {
    const [x, y] = await Promise.all([pay(a, 'premium', { apartment_id: apt }), pay(b, 'premium', { apartment_id: apt })]);
    expect([x.status, y.status].sort()).toEqual([200, 400]); // לחיצה כפולה לא מחייבת פעמיים
    const until = new Date((await rows(b, 'apartments', [['id', 'eq', apt]]))[0].premium_until).getTime();
    expect(Math.round((until - Date.now()) / 86_400_000)).toBe(30);
  });

  it('only the debtor pays, once, and it cannot be undone by hand', async () => {
    const [s] = await open();
    for (const u of [a, c, stranger, landlord]) expect((await pay(u, 'settlement', { settlement_id: s.id })).status).toBe(400);
    const both = await Promise.all([pay(b, 'settlement', { settlement_id: s.id }), pay(b, 'settlement', { settlement_id: s.id })]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 400]);
    const [after] = await rows(b, 'settlements', [['id', 'eq', s.id]]);
    expect(after).toMatchObject({ paid_via: 'demo' });
    expect((await db(b, { table: 'settlements', op: 'update', values: { paid_at: null }, filters: [['id', 'eq', s.id]] })).status).toBe(400);
    expect((await db(b, { table: 'settlements', op: 'update', values: { paid_via: null }, filters: [['id', 'eq', s.id]] })).status).toBe(403);
    // לא עבר כסף, ולכן מי שמחכה לו יכול לפתוח את החוב, ואפשר לשלם שוב
    expect((await db(a, { table: 'settlements', op: 'update', values: { paid_at: null }, filters: [['id', 'eq', s.id]] })).status).toBe(200);
    expect((await rows(b, 'settlements', [['id', 'eq', s.id]]))[0]).toMatchObject({ paid_at: null, paid_via: null });
    expect((await pay(b, 'settlement', { settlement_id: s.id })).status).toBe(200);
  });

  it('someone who left can still pay a debt', async () => {
    await expense(a, apt, 300);
    expect((await rpc(d, 'leave_apartment', { p_apartment: apt })).status).toBe(200);
    const [debt] = (await rpc(d, 'former_debts')).body.data;
    expect(debt).toMatchObject({ amount: 100, from_me: true, premium: true });
    expect((await pay(d, 'settlement', { settlement_id: debt.id })).status).toBe(200);
    expect((await rpc(d, 'former_debts')).body.data).toEqual([]);
  });

  describe('shared calendar', () => {
    const feed = (t: string) => request(app).get(`/api/calendar/${t}.ics`);
    it('is for members only', async () => {
      expect((await event(a)).status).toBe(200);
      expect(await rows(b, 'calendar_events')).toHaveLength(1);
      for (const u of [landlord, stranger, d]) {
        expect(await rows(u, 'calendar_events')).toEqual([]);
        expect((await event(u)).status).toBe(403);
      }
    });
    it('the link works without signing in, is replaced by a new one, and dies when its owner leaves', async () => {
      const link = async (u: U) => (await rpc(u, 'create_calendar_link', { p_apartment: apt })).body.data as string;
      const old = await link(a), now = await link(a), bens = await link(b);
      expect((await feed(old)).status).toBe(404);
      expect((await feed('0'.repeat(64))).status).toBe(404);
      const r = await feed(now);
      expect(r.status).toBe(200);
      expect(r.headers['content-type']).toContain('text/calendar');
      const text = r.text.replace(/\r\n /g, '');
      expect(text).toContain('DTSTART:20270305T183000Z'); // 20:30 שעון חורף
      expect(text).toContain('SUMMARY:ערב סרט');
      expect(text).toContain('SUMMARY:משימה: כלים');
      expect((await rpc(landlord, 'create_calendar_link', { p_apartment: apt })).status).toBe(400);
      await rpc(b, 'leave_apartment', { p_apartment: apt });
      expect((await feed(bens)).status).toBe(404);
      expect((await feed(now)).status).toBe(200);
      await rpc(b, 'join_apartment', { p_code: await code(a, apt) });
    });
    it('escapes text and folds long lines', () => {
      const ics = buildIcs([{ uid: 'x', title: 'א'.repeat(80) + ', b;c\nBEGIN:VEVENT', day: '20261231', start: null }]);
      expect(ics.split('\r\n').every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
      expect(ics.match(/^BEGIN:VEVENT/gm)).toHaveLength(1);
      expect(ics).toContain('DTEND;VALUE=DATE:20270101');
      expect(ics.replace(/\r\n /g, '')).toContain('\\, b\\;c\\nBEGIN');
    });
  });

  it('reminders go only to the right people, on the right day', async () => {
    await db(landlord, { table: 'landlord_bills', op: 'insert', values: { apartment_id: apt, title: 'ארנונה', amount: 400, due_date: '2027-03-05' } });
    await db(b, { table: 'rent_payments', op: 'insert', values: { apartment_id: apt, tenant_id: b.id, month: '2027-03-01', amount: 3000 } });
    const titles = async (u: U) => (await notes(u, 'reminders')).map((n: any) => `${n.title}|${n.body}`);
    await sys("select public.send_premium_reminders('2027-03-04')");
    expect(await titles(a)).toEqual(expect.arrayContaining(['מחר לתשלום: ארנונה|400.00 ₪', 'מחר ביומן: ערב סרט|20:30']));
    await sys("select public.send_premium_reminders('2027-03-05')");
    expect((await titles(a)).some((t: string) => t.includes('שכר דירה|החלק שלך החודש: 3000'))).toBe(true);
    expect((await titles(b)).some((t: string) => t.includes('שכר דירה'))).toBe(false);
    for (const u of [landlord, stranger, d]) expect(await titles(u)).toEqual([]);

    // חוב פתוח: אחרי 3 ימים כן, אחרי 4 לא. מי שכיבה את ההתראה לא מקבל
    await expense(a, apt, 60);
    await rpc(a, 'close_period', { p_apartment: apt, p_kind: 'reset' });
    const day = (n: number) => sys("select public.send_premium_reminders((now() at time zone 'Asia/Jerusalem')::date + $1::int)", [n]);
    const debts = async () => (await titles(b)).filter((t: string) => t.includes('העברה שממתינה')).length;
    const before = await debts();
    await day(4);
    expect(await debts()).toBe(before);
    await day(3);
    const after = await debts();
    expect(after).toBeGreaterThan(before);
    await db(b, { table: 'profiles', op: 'update', values: { notification_prefs: { reminders: false } }, filters: [['id', 'eq', b.id]] });
    await day(3);
    expect(await debts()).toBe(after);
  });
});

describe('receipt scan', () => {
  const scan = (u: U, type = 'image/jpeg', apartment = apt) => request(app).post('/api/receipts/scan').set(auth(u))
    .field('apartment_id', apartment).attach('file', Buffer.from('fake'), { filename: 'r', contentType: type });

  it('needs a member, premium, a supported file and a configured key', async () => {
    delete process.env.ANTHROPIC_API_KEY;
    expect((await scan(a)).status).toBe(503);
    process.env.ANTHROPIC_API_KEY = 'test-key';
    for (const u of [stranger, landlord]) expect((await scan(u)).status).toBe(403);
    expect((await scan(a, 'text/html')).status).toBe(400);
    const free = (await rpc(stranger, 'create_apartment', { p_address: 'חינם', p_rent: 0 })).body.data;
    expect((await scan(stranger, 'image/jpeg', free)).status).toBe(402);
    expect(seen).toBeUndefined();
  });

  it('returns a proposal and records nothing', async () => {
    const before = (await rows(a, 'expenses')).length;
    reply = { text: JSON.stringify({ is_receipt: true, amount: 123.456, category: 'קניות', description: 'שופרסל' }) };
    const r = await scan(a);
    expect(r.body.proposal).toEqual({ amount: 123.46, category: 'קניות', description: 'שופרסל' });
    expect(seen.body.messages[0].content[0]).toMatchObject({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg' } });
    expect(seen.beta).toContain('server-side-fallback-2026-07-01');
    await scan(a, 'application/pdf');
    expect(seen.body.messages[0].content[0].type).toBe('document');
    expect(await rows(a, 'expenses')).toHaveLength(before);
  });

  it('unreadable, refused or broken answers become a clear message', async () => {
    for (const x of [{ text: JSON.stringify({ is_receipt: false, amount: 0, category: 'כללי', description: '' }) }, { text: '{', }, { text: '', stop: 'refusal' }, { text: '', status: 400 }]) {
      reply = x;
      expect((await scan(a)).status).toBe(422);
    }
    reply = { text: '', status: 401 };
    expect((await scan(a)).status).toBe(502);
  });
});
