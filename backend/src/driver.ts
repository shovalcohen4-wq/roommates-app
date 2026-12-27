// בחירת דרייבר Postgres:
// בענן (Railway) — pg רגיל על TCP 5432.
// במחשב שחוסם פורט 5432 — PG_OVER_WEBSOCKET=1 משתמש בדרייבר של Neon דרך WebSocket (פורט 443).
import pg from 'pg';
import * as neon from '@neondatabase/serverless';

const ws = process.env.PG_OVER_WEBSOCKET === '1';

export const Pool = (ws ? neon.Pool : pg.Pool) as typeof pg.Pool;
export const Client = (ws ? neon.Client : pg.Client) as typeof pg.Client;

// numeric -> number (סכומים), date -> 'YYYY-MM-DD' כמו שהלקוח מצפה
for (const types of [pg.types, neon.types as unknown as typeof pg.types]) {
  types.setTypeParser(1700, (v: string | null) => (v === null ? null : Number(v)));
  types.setTypeParser(1082, (v: string) => v);
}
