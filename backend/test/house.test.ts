// אורחים ומצב שקט: הרשאות, התראות וחפיפות. דרישות סביבה כמו api.test.ts
import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';

const app = createApp(), run = randomUUID().slice(0, 8);
type U = { t: string; id: string };
const post = (path: string, body: object, u: U) => request(app).post(path).set({ Authorization: `Bearer ${u.t}` }).send(body);
const q = (u: U, table: string, op: string, x: object = {}) => post('/api/db/query', { table, op, ...x }, u);
const rows = async (u: U, table: string) => (await q(u, table, 'select')).body.data as any[];
const notes = async (u: U, type: string) => (await rows(u, 'notifications')).filter((n) => n.type === type);
const signup = async (name: string, role = 'tenant'): Promise<U> => {
  const t = (await request(app).post('/api/auth/signup').send({ email: `${name}-h-${run}@test.local`, password: 'secret123', full_name: name })).body.token as string;
  const u = { t, id: (await request(app).get('/api/auth/me').set({ Authorization: `Bearer ${t}` })).body.profile.id };
  await q(u, 'profiles', 'update', { values: { role }, filters: [['id', 'eq', u.id]] });
  return u;
};
/** תאריך ושעה בישראל, d ימים מהיום */
const day = (d: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(Date.now() + d * 86_400_000);
const hours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

let a: U, b: U, landlord: U, stranger: U, apt: string;
const guest = (u: U, x: object = {}) => q(u, 'guest_visits', 'insert', { values: { apartment_id: apt, guest_name: 'דני', starts_on: day(3), nights: 2, ...x } });
const quiet = (u: U, x: object = {}) => q(u, 'quiet_times', 'insert', { values: { apartment_id: apt, reason: 'לומדת למבחן', ends_at: hours(3), ...x } });

beforeAll(async () => {
  [a, b, landlord, stranger] = await Promise.all([signup('Ana'), signup('Ben'), signup('Lea', 'landlord'), signup('Zoe')]);
  apt = (await post('/api/db/rpc/create_apartment', { args: { p_address: 'x', p_rent: 0 } }, a)).body.data;
  const code = (await rows(a, 'apartments'))[0].invite_code;
  for (const u of [b, landlord]) await post('/api/db/rpc/join_apartment', { args: { p_code: code } }, u);
}, 60_000);

describe('guests', () => {
  it('everyone in the apartment sees who brings whom, when and for how long, and the others are told', async () => {
    expect((await guest(a, { arrives_at: '20:30' })).status).toBe(200);
    for (const u of [a, b]) expect(await rows(u, 'guest_visits')).toMatchObject([{ host_id: a.id, guest_name: 'דני', starts_on: day(3), arrives_at: '20:30:00', nights: 2 }]);
    const [n] = await notes(b, 'guests');
    expect(n).toMatchObject({ title: 'Ana מביא/ה אורח/ת: דני', link: '/guests' });
    expect(n.body).toMatch(/^\d+\.\d+ בשעה 20:30 · 2 לילות$/);
    expect(await notes(a, 'guests')).toEqual([]);
  });

  it('refuses bad values and registering in someone else\'s name', async () => {
    for (const x of [{ guest_name: ' ' }, { nights: -1 }, { nights: 31 }, { starts_on: '1990-01-01' }]) expect((await guest(a, x)).status).toBe(400);
    for (const x of [{ host_id: b.id }, { created_at: hours(-9) }]) expect((await guest(a, x)).status).toBe(403);
    expect((await q(a, 'guest_visits', 'update', { values: { nights: 9 }, filters: [['host_id', 'eq', a.id]] })).status).toBe(403);
  });

  it('a visit that is already over does not notify', async () => {
    const before = (await notes(b, 'guests')).length;
    expect((await guest(a, { starts_on: day(-5), nights: 1 })).status).toBe(200);
    expect(await notes(b, 'guests')).toHaveLength(before);
  });
});

describe('quiet mode', () => {
  it('tells the others the reason and until when', async () => {
    expect((await quiet(b)).status).toBe(200);
    expect(await rows(a, 'quiet_times')).toMatchObject([{ user_id: b.id, reason: 'לומדת למבחן' }]);
    const [n] = await notes(a, 'quiet');
    expect(n.title).toMatch(/^🤫 Ben: מצב שקט עד \d\d:\d\d$/);
    expect(n).toMatchObject({ body: 'לומדת למבחן · בלי רעש ובלי אורחים', link: '/quiet' });
    expect(await notes(b, 'quiet')).toEqual([]);
  });

  it('points out a clash with a guest, in both directions', async () => {
    await guest(a, { guest_name: 'רוני', starts_on: day(0), nights: 1 });
    expect((await notes(b, 'guests')).find((n) => n.title.includes('רוני')).body).toContain('חופף למצב השקט שלך');
    // האורח מיום 3 נשאר עד הצהריים ביום 5
    await quiet(b, { reason: 'שיחה', starts_at: hours(96), ends_at: hours(97) });
    await quiet(b, { reason: 'רחוק', starts_at: hours(240), ends_at: hours(241) });
    const n = await notes(a, 'quiet');
    expect(n.find((x) => x.body.startsWith('שיחה')).body).toContain('רשום לך אורח בזמן הזה');
    expect(n.find((x) => x.body.startsWith('רחוק')).body).not.toContain('אורח בזמן');
    expect(n.find((x) => x.body.startsWith('שיחה')).title).toMatch(/מצב שקט \d+\.\d+ \d\d:\d\d עד \d\d:\d\d$/);
  });

  it('refuses times that make no sense', async () => {
    for (const x of [{ ends_at: hours(-1) }, { ends_at: hours(25) }, { reason: ' ' }, { starts_at: hours(-3), ends_at: hours(-2) }, { starts_at: hours(24 * 70), ends_at: hours(24 * 70 + 1) }])
      expect((await quiet(a, x)).status).toBe(400);
    expect((await quiet(a, { user_id: b.id })).status).toBe(403);
  });

  it('respects notification settings', async () => {
    const before = (await notes(a, 'quiet')).length;
    await q(a, 'profiles', 'update', { values: { notification_prefs: { quiet: false } }, filters: [['id', 'eq', a.id]] });
    await quiet(b, { reason: 'בלי התראה' });
    expect(await notes(a, 'quiet')).toHaveLength(before);
  });
});

it('the landlord and strangers see nothing and cannot add', async () => {
  for (const u of [landlord, stranger]) {
    for (const t of ['guest_visits', 'quiet_times']) expect(await rows(u, t)).toEqual([]);
    for (const t of ['guests', 'quiet']) expect(await notes(u, t)).toEqual([]);
    for (const r of [await guest(u), await quiet(u)]) expect(r.status).toBe(403);
  }
});

it('only the owner removes a row, and leaving the apartment removes the rest', async () => {
  const mine = async (t: string, key: string, u: U) => (await rows(a, t)).filter((x) => x[key] === u.id).length;
  await q(b, 'guest_visits', 'delete', { filters: [['host_id', 'eq', a.id]] });
  expect(await mine('guest_visits', 'host_id', a)).toBe(3);
  await q(a, 'quiet_times', 'delete', { filters: [['user_id', 'eq', b.id]] });
  expect(await mine('quiet_times', 'user_id', b)).toBe(4);
  await q(b, 'quiet_times', 'delete', { filters: [['reason', 'eq', 'שיחה']] });
  expect(await mine('quiet_times', 'user_id', b)).toBe(3);
  expect((await post('/api/db/rpc/leave_apartment', { args: { p_apartment: apt } }, b)).status).toBe(200);
  expect(await mine('quiet_times', 'user_id', b)).toBe(0);
  expect(await rows(b, 'guest_visits')).toEqual([]);
});
