// המגשר: חישוב, פשרה והרשאות. דרישות סביבה כמו api.test.ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { detectTopic, judgeExpenses, judgeTasks, type Done } from '../src/mediator.js';

const m = (id: string, days = 30) => ({ id, name: `N${id}`, days });
const did = (id: string, n: number, title = 'שטיפת רצפה'): Done[] => Array(n).fill({ title, assigned_to: id });

describe('what the argument is about', () => {
  it.each([
    ['מי ניקתה יותר?', 'cleaning'], ['אני תמיד מנקה את השירותים', 'cleaning'], ['מי ניקה יותר החודש', 'cleaning'],
    ['מי שוטף כלים?', 'dishes'], ['מי מוציא את הזבל', 'trash'], ['אף אחד לא מוריד את הפח', 'trash'], ['הכביסה שלה במכונה', 'laundry'],
    ['מי שילם יותר?', 'expenses'], ['תמיד אני קונה נייר טואלט', 'expenses'], ['מי עושה יותר בבית', 'tasks'], ['מי אכל לי את הגבינה', null], ['יש פחות מקום במקרר', null],
    ['תמיד אוכלים לי את האוכל', null], ['הפיקניק היה גרוע', null], ['מי ביקר פה אתמול', null], ['הוא לא מוכן לנקות', 'cleaning'], ['היא אף פעם לא תנקה', 'cleaning'], ['כל המאבק הזה מיותר', null], ['זה יקר מדי', 'expenses'], ['לשטוף רצפה', 'cleaning'], ['יש אבק בסלון', 'cleaning'],
  ])('%s', (text, topic) => expect(detectTopic(text)).toBe(topic));
});

describe('ruling on tasks', () => {
  it('names who did more and offers the other one the next tasks', () => {
    const r = judgeTasks('cleaning', 30, [m('a'), m('b')], [...did('a', 7), ...did('b', 3), ...did('b', 9, 'תשלום ארנונה')],
      [{ id: 't1', title: 'ניקוי מקלחת', assigned_to: 'a', overdue: false }, { id: 't2', title: 'תשלום ארנונה', assigned_to: 'a', overdue: false },
        { id: 't3', title: 'שאיבת אבק', assigned_to: 'b', overdue: true }]);
    expect(r.verdict).toContain('Na, 7 מתוך 10');
    expect(r.rows.map((x) => [x.id, x.value, x.pct, x.overdue])).toEqual([['a', 7, 70, 0], ['b', 3, 30, 1]]);
    // קודם העברה מהלוח, ואז משימה נוספת עד שהפער של 2 נסגר
    expect(r.actions).toEqual([{ title: 'ניקוי מקלחת', to: 'b', task_id: 't1' }, { title: 'שטיפת רצפה', to: 'b', task_id: null }]);
    expect(r.tip).toContain('Nb');
  });

  it('is fair to someone who moved in later', () => {
    const r = judgeTasks('tasks', 30, [m('a', 30), m('b', 6)], [...did('a', 10), ...did('b', 6)], []);
    expect(r.verdict).toContain('Na, 10 מתוך 16');
    expect(r.verdict).toContain('ביחס לזמן בדירה, Nb במקום הראשון');
    expect(r.actions.every((x) => x.to === 'a')).toBe(true);
  });

  it('does not decide without enough data, or when it is about equal', () => {
    const two = [m('a'), m('b')];
    for (const [done, text] of [[[], 'לא יכולים להכריע'], [did('a', 2), 'מעט מדי'], [[...did('a', 4), ...did('b', 3)], 'כמעט שווה'], [[...did('x', 5)], 'לא יכולים להכריע']] as [Done[], string][]) {
      const r = judgeTasks('cleaning', 30, two, done, []);
      expect(r.verdict).toContain(text);
      expect(r.actions).toEqual([]);
    }
    expect(judgeTasks('cleaning', 30, [m('a')], did('a', 9), []).verdict).toContain('אין בין מי להשוות');
  });

  it('never adds a task that already waits on the board, and names everybody who shares the first place', () => {
    const r = judgeTasks('cleaning', 30, [m('a'), m('b'), m('c')], [...did('a', 5), ...did('b', 5)], [{ id: 't', title: 'שטיפת רצפה', assigned_to: 'c', overdue: false }]);
    expect(r.verdict).toContain('Na וNb, כל אחד/ת 5 מתוך 10');
    expect(r.actions).toEqual([]);
  });
});

it('ruling on money follows the equal split', () => {
  const p = (id: string, amount: number) => ({ created_by: id, amount });
  expect(judgeExpenses([m('a'), m('b')], [p('a', 300), p('b', 100), p('x', 50)])).toMatchObject({ verdict: expect.stringContaining('Na, 300 ₪ מתוך 400 ₪. החלק השווה הוא 200 ₪'), tip: expect.stringContaining('Nb'), actions: [] });
  expect(judgeExpenses([m('a'), m('b'), m('c')], [p('a', 150), p('b', 150)]).verdict).toContain('Na וNb, כל אחד/ת 150 ₪');
  expect(judgeExpenses([m('a'), m('b')], [p('a', 100), p('b', 95)]).verdict).toContain('כמעט שווים');
  expect(judgeExpenses([m('a'), m('b')], []).verdict).toContain('לא יכולים להכריע');
});

describe('over the API', () => {
  const app = createApp(), run = randomUUID().slice(0, 8);
  const post = (path: string, body: object, t: string) => request(app).post(path).set({ Authorization: `Bearer ${t}` }).send(body);
  const q = (t: string, body: object) => post('/api/db/query', body, t);
  let fake: Server, reply = '', seen = '', apt: string, a: string, b: string, landlord: string, stranger: string, aId: string, bId: string;
  const signup = async (name: string, role = 'tenant') => {
    const t = (await request(app).post('/api/auth/signup').send({ email: `${name}-m-${run}@test.local`, password: 'secret123', full_name: name })).body.token as string;
    const id = (await request(app).get('/api/auth/me').set({ Authorization: `Bearer ${t}` })).body.profile.id as string;
    await q(t, { table: 'profiles', op: 'update', values: { role }, filters: [['id', 'eq', id]] });
    return [t, id];
  };
  const ask = (t: string, body: object = {}) => post('/api/agent/mediate', { apartment_id: apt, text: 'מי ניקתה יותר?', ...body }, t);

  beforeAll(async () => {
    fake = createServer((req, res) => {
      let s = '';
      req.on('data', (x) => (s += x));
      req.on('end', () => {
        seen = s;
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'x', stop_reason: 'end_turn', usage: {}, content: [{ type: 'text', text: reply }] }));
      });
    });
    await new Promise<void>((ok) => fake.listen(0, '127.0.0.1', ok));
    process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
    [[a, aId], [b, bId], [landlord], [stranger]] = await Promise.all([signup('Ana'), signup('Ben'), signup('Lea', 'landlord'), signup('Zoe')]);
    apt = (await post('/api/db/rpc/create_apartment', { args: { p_address: 'x', p_rent: 0 } }, a)).body.data;
    const code = (await q(a, { table: 'apartments', op: 'select', filters: [['id', 'eq', apt]] })).body.data[0].invite_code;
    for (const t of [b, landlord]) await post('/api/db/rpc/join_apartment', { args: { p_code: code } }, t);
    for (const [id, n] of [[aId, 4], [bId, 1]] as [string, number][])
      for (let i = 0; i < n; i++) {
        const t = (await q(a, { table: 'tasks', op: 'insert', values: { apartment_id: apt, title: 'שטיפת רצפה', assigned_to: id }, returning: true })).body.data[0];
        await q(a, { table: 'tasks', op: 'update', values: { status: 'done' }, filters: [['id', 'eq', t.id]] });
      }
  }, 60_000);
  afterAll(() => { fake.close(); delete process.env.ANTHROPIC_API_KEY; });

  it('answers roommates the same way, by the rules when there is no key', async () => {
    const [x, y] = await Promise.all([ask(a), ask(b)]);
    expect(x.status).toBe(200);
    expect(x.body).toMatchObject({ topic: 'cleaning', ai: false, days: 30, verdict: expect.stringContaining('Ana, 4 מתוך 5'), actions: [{ title: 'שטיפת רצפה', to: bId, task_id: null }, ...x.body.actions.slice(1)] });
    expect(y.body).toEqual(x.body);
  });

  it('is closed to the landlord, strangers and guests', async () => {
    for (const t of [landlord, stranger]) {
      const r = await ask(t);
      expect(r.status).toBe(403);
      expect(JSON.stringify(r.body)).not.toContain('Ana');
    }
    expect((await request(app).post('/api/agent/mediate').send({ apartment_id: apt, text: 'x' })).status).toBe(401);
    for (const x of [{ text: ' ' }, { days: 5000 }, { topic: 'x' }]) expect((await ask(a, x)).status).toBe(400);
  });

  it('the model words the compromise but cannot change the numbers or the tasks', async () => {
    process.env.ANTHROPIC_API_KEY = 'test';
    const before = (await ask(a, { topic: 'expenses' })).body;
    expect(before.verdict).toContain('לא נרשמו הוצאות');
    reply = JSON.stringify({ compromise: 'Ben עושה את הרצפה, Ana מכינה קפה.', verdict: 'Ben ניצח', actions: [] });
    const r = (await ask(a)).body;
    expect(r).toMatchObject({ ai: true, tip: 'Ben עושה את הרצפה, Ana מכינה קפה.', verdict: expect.stringContaining('Ana, 4 מתוך 5') });
    expect(r.actions[0].to).toBe(bId);
    expect(seen).not.toContain(aId);
    expect(seen).not.toContain('@test.local');
    reply = 'not json';
    expect((await ask(a)).body).toMatchObject({ ai: false, tip: expect.stringContaining('Ben') });
  });

  it('counts only what was done since the roommate moved in', async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const count = async () => (await ask(a)).body.rows.find((x: { id: string }) => x.id === bId).value;
    expect(await count()).toBe(1);
    const code = (await q(a, { table: 'apartments', op: 'select', filters: [['id', 'eq', apt]] }));
    expect((await post('/api/db/rpc/leave_apartment', { args: { p_apartment: apt } }, b)).status).toBe(200);
    expect((await ask(b)).status).toBe(403);
    const fresh = (await q(a, { table: 'apartments', op: 'select', filters: [['id', 'eq', apt]] })).body.data[0].invite_code;
    expect(fresh).not.toBe(code.body.data[0].invite_code);
    await post('/api/db/rpc/join_apartment', { args: { p_code: fresh } }, b);
    expect(await count()).toBe(0);
  });

  it('does not invent data, and does not mediate violence', async () => {
    delete process.env.ANTHROPIC_API_KEY;
    expect((await ask(a, { text: 'מי אכל לי את הגבינה' })).body).toMatchObject({ topic: null, rows: [], verdict: expect.stringContaining('אין באפליקציה נתונים') });
    process.env.ANTHROPIC_API_KEY = 'test';
    seen = '';
    for (const text of ['השותף הרביץ לי כי לא ניקיתי', 'היא מכה אותי', 'היכתה אותי בגלל הכלים', 'הוא מאיים עליי', 'הוא אלים'])
      expect((await ask(a, { text })).body).toMatchObject({ rows: [], actions: [], tip: expect.stringContaining('100') });
    expect(seen).toBe('');
    for (const text of ['המקלחת איומה, מי מנקה?', 'שואלים אותי מי מנקה']) expect((await ask(a, { text })).body.topic).toBe('cleaning');
  });
});
