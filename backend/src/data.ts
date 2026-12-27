import { Router } from 'express';
import { z } from 'zod';
import { withUser } from './db.js';
import { requireUser } from './auth.js';

/**
 * נקודת קצה כללית לטבלאות — בדומה ל-PostgREST של Supabase.
 * האבטחה לא נשענת על הקוד כאן אלא על ה-RLS והרשאות העמודות במסד:
 * כל שאילתה רצה בתפקיד authenticated עם auth.uid() של המשתמש המחובר.
 * הקוד כאן רק מגביל לטבלאות ידועות ובונה SQL עם פרמטרים (ללא שרשור ערכים).
 */
const TABLES = new Set([
  'profiles', 'apartments', 'apartment_members', 'billing_periods', 'expenses', 'settlements',
  'tasks', 'maintenance_issues', 'rent_payments', 'landlord_bills', 'messages', 'notifications', 'listings', 'search_preferences',
  'listing_questions', 'former_members', 'calendar_events', 'guest_visits', 'quiet_times',
]);
const RPCS = new Set(['create_apartment', 'join_apartment', 'close_period', 'close_deal', 'leave_apartment', 'former_debts', 'create_calendar_link']);

const ident = z.string().regex(/^[a-z_][a-z0-9_]{0,62}$/);
const scalar = z.union([z.string().max(10_000), z.number(), z.boolean(), z.null()]);
const value = z.union([scalar, z.record(z.unknown()), z.array(scalar)]);

const filter = z.tuple([ident, z.enum(['eq', 'neq', 'lt', 'lte', 'gt', 'gte', 'is', 'in']), value]);

const query = z.object({
  table: z.string().refine((t) => TABLES.has(t)),
  op: z.enum(['select', 'insert', 'update', 'delete']),
  columns: z.union([z.literal('*'), z.array(ident).min(1).max(40)]).default('*'),
  filters: z.array(filter).max(10).default([]),
  order: z.array(z.tuple([ident, z.enum(['asc', 'desc'])])).max(4).default([]),
  limit: z.number().int().min(1).max(500).optional(),
  values: z.record(ident, value).optional(),
  returning: z.boolean().default(false),
  count: z.boolean().default(false),
});
export type Query = z.infer<typeof query>;

const q = (id: string) => `"${id}"`;

/** בונה SQL עם פרמטרים ממבנה השאילתה (מיוצא לבדיקות) */
export function buildSql(x: Query): { text: string; params: unknown[] } {
  const params: unknown[] = [];
  const p = (v: unknown) => { params.push(v); return `$${params.length}`; };
  const cols = x.columns === '*' ? '*' : x.columns.map(q).join(', ');

  const where = x.filters.map(([col, op, v]) => {
    const c = q(col);
    switch (op) {
      case 'eq': return `${c} = ${p(v)}`;
      case 'neq': return `${c} <> ${p(v)}`;
      case 'lt': return `${c} < ${p(v)}`;
      case 'lte': return `${c} <= ${p(v)}`;
      case 'gt': return `${c} > ${p(v)}`;
      case 'gte': return `${c} >= ${p(v)}`;
      case 'is':
        if (v === null) return `${c} is null`;
        if (v === true || v === false) return `${c} is ${v}`;
        throw new BadRequest('is: null/true/false only');
      case 'in':
        if (!Array.isArray(v)) throw new BadRequest('in: array required');
        return `${c} = any(${p(v)})`;
    }
  });
  const whereSql = where.length ? ` where ${where.join(' and ')}` : '';
  const ret = x.returning ? ` returning ${cols}` : '';

  if (x.op === 'select') {
    if (x.count) return { text: `select count(*)::int as count from ${q(x.table)}${whereSql}`, params };
    const order = x.order.length ? ` order by ${x.order.map(([c, d]) => `${q(c)} ${d}`).join(', ')}` : '';
    const limit = ` limit ${x.limit ?? 500}`;
    return { text: `select ${cols} from ${q(x.table)}${whereSql}${order}${limit}`, params };
  }
  if (x.op === 'insert') {
    const entries = Object.entries(x.values ?? {});
    if (!entries.length) throw new BadRequest('insert: values required');
    const names = entries.map(([k]) => q(k)).join(', ');
    const vals = entries.map(([, v]) => p(v)).join(', ');
    return { text: `insert into ${q(x.table)} (${names}) values (${vals})${ret}`, params };
  }
  // update/delete חייבים סינון — אין שינוי גורף של טבלה
  if (!x.filters.length) throw new BadRequest(`${x.op}: filter required`);
  if (x.op === 'update') {
    const entries = Object.entries(x.values ?? {});
    if (!entries.length) throw new BadRequest('update: values required');
    const sets = entries.map(([k, v]) => `${q(k)} = ${p(v)}`).join(', ');
    return { text: `update ${q(x.table)} set ${sets}${whereSql}${ret}`, params };
  }
  return { text: `delete from ${q(x.table)}${whereSql}${ret}`, params };
}

export class BadRequest extends Error {}

export const dataRouter = Router();
dataRouter.use(requireUser);

dataRouter.post('/query', async (req, res) => {
  const parsed = query.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'בקשה לא תקינה' });
  const { text, params } = buildSql(parsed.data);
  const rows = await withUser(req.userId!, async (c) => (await c.query(text, params)).rows);
  if (parsed.data.count) return res.json({ data: null, count: rows[0].count });
  res.json({ data: rows });
});

const rpcBody = z.object({ args: z.record(ident, scalar).default({}) });

dataRouter.post('/rpc/:fn', async (req, res) => {
  const fn = req.params.fn;
  const b = rpcBody.safeParse(req.body);
  if (!RPCS.has(fn) || !b.success) return res.status(400).json({ error: 'בקשה לא תקינה' });
  const entries = Object.entries(b.data.args);
  const args = entries.map(([k], i) => `${q(k)} => $${i + 1}`).join(', ');
  const data = await withUser(req.userId!, async (c) =>
    (await c.query(`select public.${q(fn)}(${args}) as r`, entries.map(([, v]) => v))).rows[0].r);
  res.json({ data });
});
