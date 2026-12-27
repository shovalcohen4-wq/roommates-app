import { Router } from 'express';
import { sys } from './db.js';

/** מנוי iCalendar ליומן הדירה (Google / Apple / Outlook). הטוקן ב-URL הוא ההרשאה, כי יומנים לא שולחים כותרות. */
export interface FeedItem { uid: string; title: string; day: string; start: string | null }

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n');

/** שורה ב-ICS מוגבלת ל-75 בתים; תו עברי תופס שניים */
function fold(line: string): string {
  let out = '', size = 0;
  for (const ch of line) {
    const n = Buffer.byteLength(ch);
    if (size + n > 73) { out += '\r\n '; size = 1; }
    out += ch;
    size += n;
  }
  return out;
}

const nextDay = (d: string) => {
  const t = new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8) + 1));
  return t.toISOString().slice(0, 10).replace(/-/g, '');
};

export function buildIcs(items: FeedItem[], now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Dira Meshutefet//HE', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:דירה משותפת'];
  for (const e of items) {
    lines.push('BEGIN:VEVENT', `UID:${e.uid}@dira-meshutefet`, `DTSTAMP:${stamp}`,
      ...(e.start ? [`DTSTART:${e.start}`, 'DURATION:PT1H'] : [`DTSTART;VALUE=DATE:${e.day}`, `DTEND;VALUE=DATE:${nextDay(e.day)}`]),
      `SUMMARY:${esc(e.title)}`, 'END:VEVENT');
  }
  return [...lines, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}

export const calendarRouter = Router();

calendarRouter.get('/:file', async (req, res) => {
  const token = /^([0-9a-f]{64})\.ics$/.exec(req.params.file)?.[1];
  const items = token ? (await sys('select public.calendar_feed($1) as items', [token])).rows[0].items as FeedItem[] | null : null;
  if (!items) return res.status(404).type('text/plain').send('not found');
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(buildIcs(items));
});
