import type pg from 'pg';
import { Pool } from './driver.js';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');

export const pool = new Pool({ connectionString: url, max: 10 });

export type Tx = pg.PoolClient;

/**
 * מריץ שאילתות בשם המשתמש: תפקיד authenticated + app.user_id בטרנזקציה,
 * כך שכל מדיניות ה-RLS (auth.uid()) חלה על כל מה שקורה בתוך fn.
 */
export async function withUser<T>(userId: string, fn: (c: Tx) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query('set local role authenticated');
    await c.query("select set_config('app.user_id', $1, true)", [userId]);
    const out = await fn(c);
    await c.query('commit');
    return out;
  } catch (e) {
    await c.query('rollback').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

/** שאילתה בתפקיד השרת עצמו (app_rw) — רק לפונקציות שהוענקו לו במפורש */
export const sys = (text: string, params: unknown[] = []) => pool.query(text, params);
