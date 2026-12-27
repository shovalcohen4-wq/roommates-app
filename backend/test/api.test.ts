// בדיקות API מול ענף Neon ייעודי (e2e). דורש DATABASE_URL ו-JWT_SECRET של הענף הזה.
import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { buildSql } from '../src/data.js';

const app = createApp();
const run = randomUUID().slice(0, 8);

type U = { token: string; id: string };
const auth = (u: U) => ({ Authorization: `Bearer ${u.token}` });

async function signup(name: string, role: string): Promise<U> {
  const r = await request(app).post('/api/auth/signup')
    .send({ email: `${name}-${run}@test.local`, password: 'secret123', full_name: name });
  expect(r.status).toBe(200);
  const token = r.body.token as string;
  const me = await request(app).get('/api/auth/me').set({ Authorization: `Bearer ${token}` });
  const u = { token, id: me.body.profile.id as string };
  await db(u, { table: 'profiles', op: 'update', values: { role }, filters: [['id', 'eq', u.id]] });
  return u;
}
const db = (u: U, body: object) => request(app).post('/api/db/query').set(auth(u)).send(body);
const rpc = (u: U, fn: string, args: object) => request(app).post(`/api/db/rpc/${fn}`).set(auth(u)).send({ args });

let a: U, b: U, landlord: U, stranger: U, apt: string;

beforeAll(async () => {
  [a, b, landlord, stranger] = await Promise.all([
    signup('Dana', 'tenant'), signup('Noa', 'tenant'), signup('Moshe', 'landlord'), signup('Eve', 'tenant'),
  ]);
  const c = await rpc(a, 'create_apartment', { p_address: `הרצל ${run}`, p_rent: 6000 });
  expect(c.status).toBe(200);
  apt = c.body.data;
  const code = (await db(a, { table: 'apartments', op: 'select', filters: [['id', 'eq', apt]] })).body.data[0].invite_code;
  expect((await rpc(b, 'join_apartment', { p_code: code })).status).toBe(200);
  expect((await rpc(landlord, 'join_apartment', { p_code: code })).status).toBe(200);
}, 60_000);

describe('auth', () => {
  it('rejects a wrong password and a missing token', async () => {
    const r = await request(app).post('/api/auth/login').send({ email: `dana-${run}@test.local`, password: 'nope1234' });
    expect(r.status).toBe(401);
    expect((await request(app).post('/api/db/query').send({ table: 'profiles', op: 'select' })).status).toBe(401);
  });
  it('logs in with the right password', async () => {
    const r = await request(app).post('/api/auth/login').send({ email: `Dana-${run}@test.local`, password: 'secret123' });
    expect(r.status).toBe(200);
    expect(r.body.token).toBeTruthy();
  });
  it('does not allow signing up twice with the same email', async () => {
    const r = await request(app).post('/api/auth/signup')
      .send({ email: `dana-${run}@test.local`, password: 'secret123', full_name: 'x' });
    expect(r.status).toBe(409);
  });
});

describe('expenses and settlement', () => {
  it('splits a 300 expense between two tenants on reset', async () => {
    const e = await db(a, { table: 'expenses', op: 'insert', values: { apartment_id: apt, created_by: a.id, amount: 300, category: 'קניות' }, returning: true });
    expect(e.status).toBe(200);
    expect(e.body.data[0].period_id).toBeTruthy();
    expect((await rpc(b, 'close_period', { p_apartment: apt, p_kind: 'reset' })).status).toBe(200);
    const s = (await db(a, { table: 'settlements', op: 'select', filters: [['apartment_id', 'eq', apt]] })).body.data;
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ from_user: b.id, to_user: a.id, amount: 150 });
  });

  it('blocks editing an expense in a closed period', async () => {
    const e = (await db(a, { table: 'expenses', op: 'select', filters: [['apartment_id', 'eq', apt]] })).body.data[0];
    const r = await db(a, { table: 'expenses', op: 'update', values: { amount: 1 }, filters: [['id', 'eq', e.id]] });
    expect(r.status).toBe(400);
  });

  it('does not let a tenant record an expense in someone else’s name', async () => {
    const r = await db(b, { table: 'expenses', op: 'insert', values: { apartment_id: apt, created_by: a.id, amount: 10 } });
    // הטריגר קובע created_by = auth.uid(), כך שההוצאה נרשמת על שם הכותב בלבד
    expect(r.status).toBe(200);
    const mine = (await db(b, { table: 'expenses', op: 'select', filters: [['amount', 'eq', 10]] })).body.data;
    expect(mine.every((x: { created_by: string }) => x.created_by === b.id)).toBe(true);
  });
});

describe('landlord / tenant isolation', () => {
  it.each(['expenses', 'billing_periods', 'settlements', 'tasks'])('landlord sees no %s', async (table) => {
    const r = await db(landlord, { table, op: 'select', filters: [['apartment_id', 'eq', apt]] });
    expect(r.status).toBe(200);
    expect(r.body.data).toEqual([]);
  });

  it('landlord cannot read or write the internal chat', async () => {
    await db(a, { table: 'messages', op: 'insert', values: { apartment_id: apt, channel: 'internal', sender_id: a.id, content: 'סוד' } });
    const r = await db(landlord, { table: 'messages', op: 'select', filters: [['apartment_id', 'eq', apt]] });
    expect(r.body.data.some((m: { channel: string }) => m.channel === 'internal')).toBe(false);
    const w = await db(landlord, { table: 'messages', op: 'insert', values: { apartment_id: apt, channel: 'internal', sender_id: landlord.id, content: 'x' } });
    expect(w.status).toBe(403);
  });

  it('landlord cannot add an expense or close a period', async () => {
    const w = await db(landlord, { table: 'expenses', op: 'insert', values: { apartment_id: apt, created_by: landlord.id, amount: 5 } });
    expect(w.status).toBe(403);
    expect((await rpc(landlord, 'close_period', { p_apartment: apt, p_kind: 'reset' })).status).toBe(400);
  });

  it('landlord and tenants share issues; landlord updates the status', async () => {
    const i = await db(a, { table: 'maintenance_issues', op: 'insert', values: { apartment_id: apt, reported_by: a.id, title: 'דוד מים' }, returning: true });
    expect(i.status).toBe(200);
    const id = i.body.data[0].id;
    const u = await db(landlord, { table: 'maintenance_issues', op: 'update', values: { status: 'technician_sent' }, filters: [['id', 'eq', id]], returning: true });
    expect(u.body.data[0].status).toBe('technician_sent');
    const n = (await db(a, { table: 'notifications', op: 'select', filters: [['type', 'eq', 'issues']] })).body.data;
    expect(n.length).toBeGreaterThan(0);
  });

  it('a stranger sees nothing of the apartment', async () => {
    for (const table of ['apartments', 'maintenance_issues', 'messages', 'expenses']) {
      const r = await db(stranger, { table, op: 'select', filters: [[table === 'apartments' ? 'id' : 'apartment_id', 'eq', apt]] });
      expect(r.body.data).toEqual([]);
    }
  });

  it('tenants cannot change the landlord or invite code directly', async () => {
    const r = await db(a, { table: 'apartments', op: 'update', values: { landlord_id: a.id }, filters: [['id', 'eq', apt]] });
    expect(r.status).toBe(403);
  });
});

describe('tasks', () => {
  it('auto-assigns in round robin and creates the next weekly task when done', async () => {
    const t = await db(a, { table: 'tasks', op: 'insert', values: { apartment_id: apt, title: 'זבל', recurrence: 'weekly' }, returning: true });
    expect([a.id, b.id]).toContain(t.body.data[0].assigned_to);
    await db(b, { table: 'tasks', op: 'update', values: { status: 'done' }, filters: [['id', 'eq', t.body.data[0].id]] });
    const all = (await db(a, { table: 'tasks', op: 'select', filters: [['title', 'eq', 'זבל']] })).body.data;
    expect(all).toHaveLength(2);
  });
});

describe('apartment search', () => {
  const values = { city: 'חיפה', rooms: 3.5, price: 4200, description: run, contact_phone: '050-1234567' };
  const mine = (u: U) => db(u, { table: 'listings', op: 'select', filters: [['description', 'eq', run]] });

  it('a tenant who already has an apartment sees a listing published by a landlord', async () => {
    expect((await db(landlord, { table: 'listings', op: 'insert', values })).status).toBe(200);
    const seen = (await mine(a)).body.data;
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ city: 'חיפה', rooms: 3.5, price: 4200, publisher_type: 'landlord', publisher_id: landlord.id, contact_name: 'Moshe' });
    // החיפוש לא שינה את התפקיד או את הגישה לדירה
    const me = (await request(app).get('/api/auth/me').set(auth(a))).body.profile;
    expect(me.role).toBe('tenant');
    expect((await db(a, { table: 'apartments', op: 'select', filters: [['id', 'eq', apt]] })).body.data).toHaveLength(1);
  });

  it('a client cannot set the publisher, the premium flag or a private apartment', async () => {
    for (const extra of [{ publisher_id: landlord.id }, { is_premium: true }, { contact_name: 'x' }, { apartment_id: apt }])
      expect((await db(b, { table: 'listings', op: 'insert', values: { ...values, ...extra } })).status).toBe(403);
  });

  it('rejects an invalid phone or price', async () => {
    expect((await db(b, { table: 'listings', op: 'insert', values: { ...values, contact_phone: 'javascript:x' } })).status).toBe(400);
    expect((await db(b, { table: 'listings', op: 'insert', values: { ...values, price: 0 } })).status).toBe(400);
  });

  it('only the publisher can delete a listing, and others cannot edit it', async () => {
    const id = (await mine(a)).body.data[0].id;
    const byId = [['id', 'eq', id]];
    await db(a, { table: 'listings', op: 'delete', filters: byId });
    expect((await mine(a)).body.data).toHaveLength(1);
    await db(a, { table: 'listings', op: 'update', values: { price: 1 }, filters: byId });
    expect((await mine(a)).body.data[0].price).not.toBe(1);
    await db(landlord, { table: 'listings', op: 'delete', filters: byId });
    expect((await mine(a)).body.data).toHaveLength(0);
  });
});

describe('virtual tour, closing a deal and search preferences', () => {
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
  const tag = `tour-${run}`;
  const find = async (u: U) => (await db(u, { table: 'listings', op: 'select', filters: [['description', 'eq', tag]] })).body.data;
  const add = (u: U, listing_id: string, file = jpg) => request(app).post('/api/tours').set(auth(u))
    .field('listing_id', listing_id).field('name', 'סלון').field('kind', 'photo').field('width', '10').field('height', '10')
    .attach('file', file, { filename: 'r.jpg', contentType: 'image/jpeg' });
  const rooms = async (u: U, id: string) => (await request(app).get('/api/tours').query({ listing_id: id }).set(auth(u))).body.data;
  let id: string;

  beforeAll(async () => {
    await db(landlord, { table: 'listings', op: 'insert', values: { city: 'חיפה', rooms: 3, price: 4000, description: tag, contact_phone: '0501234567', parking: true } });
    id = (await find(landlord))[0].id;
  });

  it('only the publisher edits the tour; everyone signed in can view it', async () => {
    expect((await add(b, id)).status).toBe(403);
    expect((await add(landlord, id, Buffer.from('<svg onload=x>'))).status).toBe(400);
    expect((await add(landlord, id)).status).toBe(200);
    expect((await find(a))[0].tour_rooms).toBe(1);
    const [room] = await rooms(a, id);
    const media = await request(app).get(`/api/tours/${room.id}/media`).set(auth(a));
    expect(media.status).toBe(200);
    expect(media.headers['content-type']).toBe('image/jpeg');
    expect((await request(app).get(`/api/tours/${room.id}/media`)).status).toBe(401);
    expect((await request(app).delete(`/api/tours/${room.id}`).set(auth(a))).status).toBe(404);
  });

  it('questions reach only the publisher, without the asker’s identity, and only the publisher answers', async () => {
    const cols = ['id', 'question', 'answer'];
    const list = async (u: U) => (await db(u, { table: 'listing_questions', op: 'select', columns: cols, filters: [['listing_id', 'eq', id]] })).body.data;
    const ask = (u: U, extra = {}) => db(u, { table: 'listing_questions', op: 'insert', values: { listing_id: id, question: 'יש מזגן?', ...extra } });
    expect((await ask(a)).status).toBe(200);
    expect((await ask(landlord)).status).toBe(403);
    for (const extra of [{ asker_id: b.id }, { answer: 'x' }]) expect((await ask(a, extra)).status).toBe(403);
    const [q] = await list(landlord);
    expect(q).toMatchObject({ question: 'יש מזגן?', answer: null });
    expect(await list(b)).toEqual([]);
    for (const columns of ['*', ['asker_id']]) expect((await db(landlord, { table: 'listing_questions', op: 'select', columns })).status).toBe(403);
    expect((await db(landlord, { table: 'listing_questions', op: 'select', columns: cols, filters: [['asker_id', 'eq', a.id]] })).status).toBe(403);
    const answer = (u: U, text: string) => db(u, { table: 'listing_questions', op: 'update', values: { answer: text }, filters: [['id', 'eq', q.id]] });
    await answer(a, 'מזויף');
    expect((await list(a))[0].answer).toBeNull();
    expect((await answer(landlord, 'כן, בסלון')).status).toBe(200);
    await answer(landlord, 'שינוי');
    expect((await list(a))[0].answer).toBe('כן, בסלון');
    const notes = async (u: U) => (await db(u, { table: 'notifications', op: 'select', filters: [['link', 'eq', '/search']] })).body.data;
    const toLandlord = await notes(landlord);
    expect(toLandlord).toHaveLength(1);
    expect(JSON.stringify(toLandlord)).not.toContain('Dana');
    expect((await notes(a))[0].body).toBe('כן, בסלון');
  });

  it('closing a deal hides the listing, the new tenant’s name and the tour from others', async () => {
    const args = { p_listing: id, p_name: 'נועה', p_start: '2027-01-01' };
    expect((await db(landlord, { table: 'listings', op: 'update', values: { closed_name: 'x' }, filters: [['id', 'eq', id]] })).status).toBe(403);
    expect((await rpc(a, 'close_deal', args)).status).toBe(400);
    const [room] = await rooms(a, id);
    expect((await rpc(landlord, 'close_deal', args)).status).toBe(200);
    expect(await find(a)).toEqual([]);
    expect(await rooms(a, id)).toEqual([]);
    expect((await request(app).get(`/api/tours/${room.id}/media`).set(auth(a))).status).toBe(404);
    expect((await find(landlord))[0]).toMatchObject({ closed_name: 'נועה', closed_start: '2027-01-01' });
    expect((await rpc(landlord, 'close_deal', args)).status).toBe(400);
  });

  it('search preferences are private, also from roommates and the landlord', async () => {
    expect((await db(a, { table: 'search_preferences', op: 'insert', values: { prefs: { city: 'חיפה' } } })).status).toBe(200);
    expect((await db(a, { table: 'search_preferences', op: 'select' })).body.data[0].prefs.city).toBe('חיפה');
    for (const u of [b, landlord]) expect((await db(u, { table: 'search_preferences', op: 'select' })).body.data).toEqual([]);
    expect((await db(b, { table: 'search_preferences', op: 'insert', values: { user_id: landlord.id, prefs: {} } })).status).toBe(403);
  });
});

describe('files', () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

  it('expense receipts are for tenants only', async () => {
    const up = await request(app).post('/api/files').set(auth(a))
      .field('apartment_id', apt).field('kind', 'expenses').attach('file', png, { filename: 'r.png', contentType: 'image/png' });
    expect(up.status).toBe(200);
    const path = up.body.path;
    expect((await request(app).get('/api/files').query({ path }).set(auth(b))).status).toBe(200);
    expect((await request(app).get('/api/files').query({ path }).set(auth(landlord))).status).toBe(404);
    expect((await request(app).get('/api/files').query({ path }).set(auth(stranger))).status).toBe(404);
  });

  it('landlord cannot upload into the expenses folder; rejects non-image files', async () => {
    const r = await request(app).post('/api/files').set(auth(landlord))
      .field('apartment_id', apt).field('kind', 'expenses').attach('file', png, { filename: 'r.png', contentType: 'image/png' });
    expect(r.status).toBe(403);
    const t = await request(app).post('/api/files').set(auth(a))
      .field('apartment_id', apt).field('kind', 'issues').attach('file', Buffer.from('<script>'), { filename: 'x.html', contentType: 'text/html' });
    expect(t.status).toBe(400);
  });
});

describe('query builder', () => {
  it('rejects unknown tables and unsafe identifiers', async () => {
    expect((await db(a, { table: 'users', op: 'select' })).status).toBe(400);
    expect((await db(a, { table: 'profiles', op: 'select', columns: ['id; drop table x'] })).status).toBe(400);
    expect((await db(a, { table: 'tasks', op: 'delete' })).status).toBe(400);
  });
  it('passes values as parameters', () => {
    const { text, params } = buildSql({
      table: 'tasks', op: 'select', columns: '*', filters: [['title', 'eq', "x' or 1=1 --"]], order: [], returning: false, count: false,
    });
    expect(text).toBe('select * from "tasks" where "title" = $1 limit 500');
    expect(params).toEqual(["x' or 1=1 --"]);
  });
});
