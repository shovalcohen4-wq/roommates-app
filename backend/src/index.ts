import cron from 'node-cron';
import { createApp } from './app.js';
import { startListener } from './live.js';
import { sys } from './db.js';

const port = Number(process.env.PORT ?? 3000);
createApp().listen(port, () => console.log(`backend listening on :${port}`));
startListener();

// משימות מתוזמנות (במקום pg_cron), לפי שעון ישראל
const tz = { timezone: 'Asia/Jerusalem' };
const run = (name: string, sql: string) => () =>
  sys(sql).then(() => console.log(`cron ${name} ok`)).catch((e) => console.error(`cron ${name} failed`, e));
// הפונקציה עצמה סוגרת רק ביום האחרון בחודש
cron.schedule('30 23 * * *', run('monthly-settlement', 'select public.run_monthly_close()'), tz);
cron.schedule('0 8 * * *', run('morning-reminders', 'select public.send_task_reminders(false)'), tz);
cron.schedule('0 20 * * *', run('evening-reminders', 'select public.send_task_reminders(true)'), tz);
cron.schedule('0 9 * * *', run('premium-reminders', 'select public.send_premium_reminders()'), tz);
