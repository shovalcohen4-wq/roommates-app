// מחפש/ת דירה, התראות התאמה, הקפצת מודעה, סוכן החיפוש, Push ומדדים. דרישות סביבה כמו api.test.ts
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';

const push = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock('web-push', () => ({ default: { sendNotification: push.send } }));

import { createApp } from '../src/app.js';
import { sys } from '../src/db.js';
import { allowedEndpoint, pushTo } from '../src/push.js';

const app = createApp();
const run = randomUUID().slice(0, 8);
type U = { token: string; id: string };
const auth = (u: U) => ({ Authorization: `Bearer ${u.token}` });
const db = (u: U, body: object) => request(app).post('/api/db/query').set(auth(u)).send(body);
const rows = async (u: U, table: string, filters: unknown[] = []) => (await db(u, { table, op: 'select', filters })).body.data;
const post = (u: U, path: string, body: object) => request(app).post(path).set(auth(u)).send(body);
const role = (u: U, r: string) => db(u, { table: 'profiles', op: 'update', values: { role: r }, filters: [['id', 'eq', u.id]] });
const prefs = (u: U, p: object) => db(u, { table: 'search_preferences', op: 'insert', values: { prefs: p } });

async function signup(name: string, r = 'tenant'): Promise<U> {
  const s = await request(app).post('/api/auth/signup').send({ email: `${name}-p-${run}@test.local`, password: 'secret123', full_name: name });
  const u = { token: s.body.token as string, id: '' };
  u.id = (await request(app).get('/api/auth/me').set(auth(u))).body.profile.id;
  await role(u, r);
  return u;
}
const base = { city: `חיפה ${run}`, rooms: 3, price: 4400, entry_date: '2027-03-11', contact_phone: '0501234567', smoking: false, pets: true, parking: false };
const publish = async (u: U, extra: object = {}) => {
  const description = randomUUID();
  const r = await db(u, { table: 'listings', op: 'insert', values: { ...base, description, ...extra } });
  return { status: r.status, error: r.body.error, row: (await rows(u, 'listings', [['description', 'eq', description]]))[0] };
};
const matches = async (u: U) => (await rows(u, 'notifications', [['type', 'eq', 'apartment_match']])).map((n: any) => `${n.title}|${n.body}`);

let seeker: U, fits: U, hard: U, far: U, broken: U, off: U, tenant: U, landlord: U, listing: any;
let fake: Server, reply: { status?: number; stop?: string; text: string }, seen: any;

beforeAll(async () => {
  fake = createServer((req, res) => {
    let s = '';
    req.on('data', (x) => (s += x));
    req.on('end', () => {
      seen = JSON.parse(s);
      res.writeHead(reply.status ?? 200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(reply.status ? { type: 'error', error: { type: 'x', message: 'x' } }
        : { id: 'm', type: 'message', role: 'assistant', model: 'x', stop_reason: reply.stop ?? 'end_turn', usage: {}, content: [{ type: 'text', text: reply.text }] }));
    });
  });
  await new Promise<void>((ok) => fake.listen(0, '127.0.0.1', ok));
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
  [seeker, fits, hard, far, broken, off, tenant, landlord] = await Promise.all([
    signup('See', 'seeker'), signup('Fit'), signup('Hrd'), signup('Far'), signup('Brk'), signup('Off'), signup('Ten'), signup('Lan', 'landlord')]);
}, 60_000);
afterAll(() => { fake.close(); for (const k of ['ANTHROPIC_API_KEY', 'PAYMENTS_MODE', 'METRICS_TOKEN', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY']) delete process.env[k]; });

describe('seeker role and match alerts', () => {
  it('a new listing notifies only the people it suits', async () => {
    const good = { city: base.city, budget: 4000, rooms: 3, entry: '2027-03-01' };
    await Promise.all([
      prefs(seeker, good), prefs(fits, { ...good, pets: true }), prefs(hard, { ...good, parking: true }),
      prefs(far, { city: 'אילת', budget: 2000 }), prefs(broken, { budget: 'x', entry: 'not a date', pets: 'maybe' }),
      prefs(off, good), prefs(landlord, good),
      db(off, { table: 'profiles', op: 'update', values: { notification_prefs: { apartment_match: false } }, filters: [['id', 'eq', off.id]] })]);
    const p = await publish(landlord);
    expect(p.status).toBe(200);
    listing = p.row;
    // 45·75 + 25·75 + 20·100 + 10·100 = 83 (אותו מקרה נבדק גם ב-match.test.ts)
    for (const u of [seeker, fits]) expect(await matches(u)).toEqual([`דירה חדשה שמתאימה לך: ${base.city}|3 חדרים · 4400 ₪ · 83% התאמה`]);
    for (const u of [hard, far, broken, off, landlord, tenant]) expect(await matches(u)).toEqual([]);
  });

  it('one publisher cannot flood seekers', async () => {
    for (let i = 0; i < 6; i++) await publish(tenant);
    expect(await matches(seeker)).toHaveLength(6); // 1 + 5
  });

  it('a seeker searches and asks but does not publish, and becomes a tenant to join', async () => {
    expect((await publish(seeker)).error).toContain('שוכרים ומשכירים');
    expect((await db(seeker, { table: 'listing_questions', op: 'insert', values: { listing_id: listing.id, question: 'יש מזגן?' } })).status).toBe(200);
    const apt = (await post(tenant, '/api/db/rpc/create_apartment', { args: { p_address: 'x', p_rent: 0 } })).body.data;
    const code = (await rows(tenant, 'apartments', [['id', 'eq', apt]]))[0].invite_code;
    const join = () => post(seeker, '/api/db/rpc/join_apartment', { args: { p_code: code } });
    expect((await join()).status).toBe(400);
    await role(seeker, 'tenant');
    expect((await join()).status).toBe(200);
  });
});

describe('listing boost', () => {
  const boost = (u: U, id = listing.id) => post(u, '/api/payments/boost', { listing_id: id });
  it('is off without a payment mode', async () => expect((await boost(landlord)).status).toBe(503));
  it('can be bought once, only by the publisher of an open listing', async () => {
    process.env.PAYMENTS_MODE = 'demo';
    expect((await db(landlord, { table: 'listings', op: 'update', values: { is_premium: true }, filters: [['id', 'eq', listing.id]] })).status).toBe(403);
    expect((await db(landlord, { table: 'listings', op: 'insert', values: { ...base, is_premium: true } })).status).toBe(403);
    expect((await boost(tenant)).status).toBe(400);
    const two = await Promise.all([boost(landlord), boost(landlord)]);
    expect(two.map((r) => r.status).sort()).toEqual([200, 400]);
    expect((await rows(tenant, 'listings', [['id', 'eq', listing.id]]))[0].is_premium).toBe(true);
    const closed = (await publish(landlord)).row;
    await post(landlord, '/api/db/rpc/close_deal', { args: { p_listing: closed.id, p_name: 'x', p_start: null } });
    expect((await boost(landlord, closed.id)).status).toBe(400);
  });
  it('deleting a boosted listing keeps the payment record', async () => {
    const l = (await publish(landlord)).row;
    expect((await boost(landlord, l.id)).status).toBe(200);
    expect((await db(landlord, { table: 'listings', op: 'delete', filters: [['id', 'eq', l.id]] })).status).toBe(200);
    expect(await rows(landlord, 'listings', [['id', 'eq', l.id]])).toEqual([]);
  });
});

describe('listing AI', () => {
  const ask = (u: U, question = 'יש מזגן?', id = listing.id) => post(u, '/api/agent/listing/question', { listing_id: id, question });
  it('is off without a key', async () => {
    delete process.env.ANTHROPIC_API_KEY;
    expect((await ask(fits)).status).toBe(503);
    process.env.ANTHROPIC_API_KEY = 'test-key';
  });
  it('answers from published fields and never sends the contact details', async () => {
    reply = { text: JSON.stringify({ answered: true, answer: ' כן, מותר. ' }) };
    expect((await ask(fits)).body.answer).toBe('כן, מותר.');
    const sent = JSON.stringify(seen);
    expect(sent).toContain(base.city);
    expect(sent).not.toContain('0501234567');
    expect(sent).not.toContain('Lan');
  });
  it('hands over to the publisher when it does not know or fails', async () => {
    for (const x of [{ text: JSON.stringify({ answered: false, answer: '' }) }, { text: '{' }, { text: '', stop: 'refusal' }, { text: '', status: 400 }]) {
      reply = x;
      expect((await ask(fits)).body).toEqual({ answer: null });
    }
    expect((await ask(fits, 'x', randomUUID())).status).toBe(404);
  });
  it('turns a description into a preferences proposal, without saving it', async () => {
    reply = { text: JSON.stringify({ city: 'חיפה', budget: 3500, rooms: 2.4, entry: 'מרץ', noSmoking: true, pets: false, parking: false }) };
    const r = await post(tenant, '/api/agent/listing/preferences', { text: 'משהו בחיפה' });
    expect(r.body.prefs).toEqual({ city: 'חיפה', budget: 3500, rooms: 2.5, entry: '', noSmoking: true, pets: false, parking: false });
    expect(await rows(tenant, 'search_preferences')).toEqual([]);
  });
});

describe('push', () => {
  const sub = (id: string) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${id}`, keys: { p256dh: 'BAbc_-1', auth: 'xyz_-1' } });
  const remind = () => sys('select public.send_task_reminders(false)');

  it('only accepts addresses of browser push services', async () => {
    for (const s of ['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.test/x', 'https://localhost/x', 'https://169.254.169.254/x', 'https://fcm.googleapis.com:8443/x', 'https://a@fcm.googleapis.com/x', 'x'])
      expect(allowedEndpoint(s)).toBe(false);
    for (const s of ['https://web.push.apple.com/x', 'https://wns2-am3p.notify.windows.com/w/?token=1', 'https://updates.push.services.mozilla.com/wpush/v2/x']) expect(allowedEndpoint(s)).toBe(true);
    expect((await post(fits, '/api/push/subscribe', { ...sub('a'), endpoint: 'https://internal.test/' })).status).toBe(400);
    expect((await db(fits, { table: 'push_subscriptions', op: 'select' })).status).toBe(400);
  });

  it('stores the checked form of the address', async () => {
    await post(off, '/api/push/subscribe', { ...sub('n'), endpoint: `https:\n//fcm.googleapis.com/${run}` });
    const c = (await sys('select public.claim_push($1) as c', [off.id])).rows[0].c;
    expect(c?.subs[0].endpoint ?? `https://fcm.googleapis.com/${run}`).toBe(`https://fcm.googleapis.com/${run}`);
  });

  it('sends each new notification once, to the right person, and forgets dead devices', async () => {
    process.env.VAPID_PUBLIC_KEY = 'pub'; process.env.VAPID_PRIVATE_KEY = 'priv';
    expect((await request(app).get('/api/push/key').set(auth(far))).body.key).toBe('pub');
    const id = `${run}-1`;
    await post(far, '/api/push/subscribe', sub(id));
    await post(tenant, '/api/push/subscribe', sub(`${run}-t`));
    await pushTo(far.id);
    expect(push.send).not.toHaveBeenCalled(); // אין מה לשלוח
    const task = { apartment_id: (await rows(tenant, 'apartment_members', [['user_id', 'eq', tenant.id]]))[0].apartment_id, title: 'כלים', assigned_to: tenant.id };
    await db(tenant, { table: 'tasks', op: 'insert', values: task });
    await remind();
    await Promise.all([pushTo(tenant.id), pushTo(tenant.id), pushTo(far.id)]);
    expect(push.send).toHaveBeenCalledTimes(1);
    expect(push.send.mock.calls[0][0].endpoint).toContain(`${run}-t`);
    expect(JSON.parse(push.send.mock.calls[0][1])).toMatchObject({ title: expect.any(String), link: expect.stringMatching(/^\//) });

    push.send.mockRejectedValue(Object.assign(new Error('gone'), { statusCode: 410 }));
    await remind();
    await pushTo(tenant.id);
    push.send.mockReset();
    await remind();
    await pushTo(tenant.id);
    expect(push.send).not.toHaveBeenCalled();
  });

  it('a shared device moves to whoever signed in, and only its owner can remove it', async () => {
    const s = sub(`${run}-shared`);
    await post(fits, '/api/push/subscribe', s);
    await post(tenant, '/api/push/subscribe', s);
    await post(fits, '/api/push/unsubscribe', { endpoint: s.endpoint }); // כבר לא של fits
    await remind();
    await pushTo(tenant.id);
    expect(push.send).toHaveBeenCalledTimes(1);
    await post(tenant, '/api/push/unsubscribe', { endpoint: s.endpoint });
    await remind();
    await pushTo(tenant.id);
    expect(push.send).toHaveBeenCalledTimes(1);
  });
});

describe('metrics', () => {
  const get = (t?: string) => request(app).get('/api/metrics').set(t ? { Authorization: `Bearer ${t}` } : {});
  it('needs the operator token and returns totals only', async () => {
    expect((await get('x')).status).toBe(503);
    process.env.METRICS_TOKEN = 'm'.repeat(32);
    expect((await get()).status).toBe(403);
    expect((await get(tenant.token)).status).toBe(403);
    const apt = (await rows(tenant, 'apartment_members', [['user_id', 'eq', tenant.id]]))[0].apartment_id;
    const before = (await get('m'.repeat(32))).body;
    await db(tenant, { table: 'expenses', op: 'insert', values: { apartment_id: apt, created_by: tenant.id, amount: 50 } });
    const after = (await get('m'.repeat(32))).body;
    expect(after.weekly_active).toHaveLength(8);
    expect(after.monthly_expenses).toHaveLength(6);
    expect(after.weekly_active[0].apartments).toBeGreaterThanOrEqual(1);
    expect(after.monthly_expenses[0].count).toBeGreaterThan(before.monthly_expenses[0].count);
    expect(JSON.stringify(after)).not.toContain(apt);
    expect((await post(tenant, '/api/db/rpc/app_metrics', { args: {} })).status).toBe(400);
  });
});
