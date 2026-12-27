// שכחתי סיסמה, והרשאות עריכה של מודעות. דרישות סביבה כמו api.test.ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { sys } from '../src/db.js';

const app = createApp();
const run = randomUUID().slice(0, 8);
const post = (path: string, body: object, token?: string) => {
  const r = request(app).post(path);
  return (token ? r.set({ Authorization: `Bearer ${token}` }) : r).send(body);
};
const mails: { to: string[]; html: string }[] = [];
let fake: Server;
const email = `Reset-${run}@test.local`;
const signup = async (e: string, role = 'tenant') => {
  const token = (await post('/api/auth/signup', { email: e, password: 'old-pass', full_name: 'x' })).body.token as string;
  const id = (await me(token)).body.profile.id;
  await post('/api/db/query', { table: 'profiles', op: 'update', values: { role }, filters: [['id', 'eq', id]] }, token);
  return token;
};
const me = (t: string) => request(app).get('/api/auth/me').set({ Authorization: `Bearer ${t}` });
const login = async (password: string) => (await post('/api/auth/login', { email, password })).status;
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const lastToken = async (n: number) => {
  for (let i = 0; i < 40 && mails.length < n; i++) await sleep(25);
  return mails[n - 1].html.match(/\/reset#([\w-]+)"/)![1];
};

beforeAll(async () => {
  fake = createServer((req, res) => {
    let s = '';
    req.on('data', (x) => (s += x));
    req.on('end', () => { mails.push(JSON.parse(s)); res.end('{}'); });
  });
  await new Promise<void>((ok) => fake.listen(0, '127.0.0.1', ok));
  process.env.MAIL_API_URL = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
});
afterAll(() => { fake.close(); for (const k of ['MAIL_API_URL', 'MAIL_FROM', 'RESEND_API_KEY']) delete process.env[k]; });

describe('forgot password', () => {
  let session: string, token: string;

  it('says so when mail is not set up', async () => {
    session = await signup(email);
    expect((await post('/api/auth/forgot', { email })).status).toBe(503);
    process.env.MAIL_FROM = 'x@test.local'; process.env.RESEND_API_KEY = 'k';
  });

  it('answers the same for a known and an unknown address, and mails only the known one once a minute', async () => {
    const a = await post('/api/auth/forgot', { email: `nobody-${run}@test.local` });
    const b = await post('/api/auth/forgot', { email: ` ${email.toUpperCase()} ` });
    const c = await post('/api/auth/forgot', { email });
    expect([a, b, c].map((r) => [r.status, r.body])).toEqual(Array(3).fill([200, { ok: true }]));
    token = await lastToken(1);
    await sleep(100);
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toEqual([email.toLowerCase()]);
  });

  it('keeps the old password until the link is used, then the link works once and signs out old sessions', async () => {
    expect(await login('old-pass')).toBe(200);
    expect((await post('/api/auth/reset', { token, password: '123' })).status).toBe(400);
    expect((await post('/api/auth/reset', { token: 'A'.repeat(43), password: 'new-pass' })).status).toBe(400);
    // גם הקישור האישי ליומן מתבטל
    process.env.PAYMENTS_MODE = 'demo';
    const apt = (await post('/api/db/rpc/create_apartment', { args: { p_address: 'x', p_rent: 0 } }, session)).body.data;
    await post('/api/payments/premium', { apartment_id: apt }, session);
    const cal = (await post('/api/db/rpc/create_calendar_link', { args: { p_apartment: apt } }, session)).body.data;
    const feed = () => request(app).get(`/api/calendar/${cal}.ics`);
    expect((await feed()).status).toBe(200);
    await sleep(1100); // iat הוא בשניות
    const twice = await Promise.all([1, 2].map(() => post('/api/auth/reset', { token, password: 'new-pass' })));
    expect(twice.map((r) => r.status).sort()).toEqual([200, 400]);
    expect((await feed()).status).toBe(404);
    delete process.env.PAYMENTS_MODE;
    expect(await login('old-pass')).toBe(401);
    expect(await login('new-pass')).toBe(200);
    expect((await me(session)).status).toBe(401);
    expect((await post('/api/db/query', { table: 'profiles', op: 'select' }, session)).status).toBe(401);
    const fresh = (await post('/api/auth/login', { email, password: 'new-pass' })).body.token;
    expect((await me(fresh)).status).toBe(200);
  });

  it('each account gets its own link, and users cannot reach the reset data', async () => {
    const e = `exp-${run}@test.local`;
    const s = await signup(e);
    await post('/api/auth/forgot', { email: e });
    const t = await lastToken(2);
    expect(t).not.toBe(token);
    await expect(sys('select * from auth.password_resets')).rejects.toThrow();
    expect((await post('/api/db/query', { table: 'password_resets', op: 'select' }, s)).status).toBe(400);
    expect((await post('/api/db/rpc/finish_password_reset', { args: {} }, s)).status).toBe(400);
  });
});

describe('editing a listing', () => {
  const v = { city: 'חיפה', rooms: 3, price: 4000, description: run, contact_phone: '0501234567' };
  let owner: string, other: string, landlord: string, id: string;
  const q = (t: string, body: object) => post('/api/db/query', { table: 'listings', ...body }, t);
  const get = async () => (await q(owner, { op: 'select', filters: [['id', 'eq', id]] })).body.data[0];
  const edit = (t: string, values: object) => q(t, { op: 'update', values, filters: [['id', 'eq', id]], returning: true, columns: ['id'] });

  beforeAll(async () => {
    [owner, other, landlord] = await Promise.all([signup(`o-${run}@test.local`), signup(`t-${run}@test.local`), signup(`l-${run}@test.local`, 'landlord')]);
    await q(owner, { op: 'insert', values: v });
    id = (await q(owner, { op: 'select', filters: [['description', 'eq', run]] })).body.data[0].id;
  });

  it('works for the publisher only', async () => {
    expect((await edit(owner, { price: 3500, pets: true })).body.data).toEqual([{ id }]);
    for (const t of [other, landlord]) expect((await edit(t, { price: 1 })).body.data).toEqual([]);
    expect(await get()).toMatchObject({ price: 3500, pets: true });
  });

  it('cannot touch protected fields or store invalid values', async () => {
    const uid = (await me(other)).body.profile.id;
    for (const x of [{ publisher_id: uid }, { is_premium: true }, { publisher_type: 'landlord' }, { closed_at: null }, { closed_name: 'x' }, { contact_name: 'x' }, { tour_rooms: 5 }, { created_at: '2030-01-01' }])
      expect((await edit(owner, x)).status).toBe(403);
    for (const x of [{ price: 0 }, { city: ' ' }, { contact_phone: 'x' }]) expect((await edit(owner, x)).status).toBe(400);
  });

  it('stops once a deal is closed, and others cannot delete', async () => {
    await q(other, { op: 'delete', filters: [['id', 'eq', id]] });
    await post('/api/db/rpc/close_deal', { args: { p_listing: id, p_name: 'x', p_start: null } }, owner);
    expect((await edit(owner, { price: 1 })).body.data).toEqual([]);
    expect(await get()).toMatchObject({ price: 3500, closed_name: 'x' });
  });
});
