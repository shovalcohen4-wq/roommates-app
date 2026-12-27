// מריץ את קובצי migrations/*.sql לפי הסדר, כל אחד פעם אחת, בתפקיד בעל המסד.
// אם מוגדר APP_RW_PASSWORD — מעדכן את סיסמת תפקיד השרת app_rw.
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { Client } from './driver.js';

const url = process.env.MIGRATION_DATABASE_URL;
if (!url) throw new Error('MIGRATION_DATABASE_URL is not set');

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const client = new Client({ connectionString: url });
await client.connect();

try {
  await client.query('create table if not exists public.schema_migrations (name text primary key, applied_at timestamptz not null default now())');
  await client.query('revoke all on public.schema_migrations from public');
  const done = new Set((await client.query('select name from public.schema_migrations')).rows.map((r) => r.name));
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();

  for (const f of files) {
    if (done.has(f)) continue;
    const sql = await readFile(path.join(dir, f), 'utf8');
    await client.query('begin');
    try {
      await client.query(sql);
      await client.query('insert into public.schema_migrations (name) values ($1)', [f]);
      await client.query('commit');
      console.log(`applied ${f}`);
    } catch (e) {
      await client.query('rollback');
      throw new Error(`${f}: ${(e as Error).message}`);
    }
  }

  const pw = process.env.APP_RW_PASSWORD;
  if (pw) {
    if (!/^[A-Za-z0-9]{24,}$/.test(pw)) throw new Error('APP_RW_PASSWORD must be 24+ alphanumeric chars');
    await client.query(`alter role app_rw with login password '${pw}'`);
    console.log('app_rw password set');
  }
  console.log('migrations up to date');
} finally {
  await client.end();
}
