// אורחים ומצב שקט: חישובי זמן. visitRange זהה ל-visit_range() ב-011_guests_and_quiet.sql
export interface Visit { id: string; host_id: string; guest_name: string; starts_on: string; arrives_at: string | null; nights: number }
export interface Quiet { id: string; user_id: string; reason: string; starts_at: string; ends_at: string }

const at = (day: string, time = '00:00', plus = 0) => {
  const d = new Date(`${day}T${time}`);
  d.setDate(d.getDate() + plus);
  return d.getTime();
};

/** מתי האורח בדירה: משעת ההגעה ועד סוף היום, ובלינה עד הצהריים ביום העזיבה */
export const visitRange = (v: Pick<Visit, 'starts_on' | 'arrives_at' | 'nights'>): [number, number] =>
  [at(v.starts_on, v.arrives_at?.slice(0, 5) || '00:00'), v.nights ? at(v.starts_on, '12:00', v.nights) : at(v.starts_on, '00:00', 1)];

export const quietRange = (q: Pick<Quiet, 'starts_at' | 'ends_at'>): [number, number] => [Date.parse(q.starts_at), Date.parse(q.ends_at)];
export const overlaps = (a: [number, number], b: [number, number]) => a[0] < b[1] && b[0] < a[1];
export const isNow = (r: [number, number], now = Date.now()) => r[0] <= now && now < r[1];

export const nightsLabel = (n: number) => (n === 0 ? 'בלי לינה' : n === 1 ? 'לילה אחד' : `${n} לילות`);

/** כמה מלילות הביקור נופלים בחודש (YYYY-MM) */
export function nightsInMonth(v: Pick<Visit, 'starts_on' | 'nights'>, month: string): number {
  let n = 0;
  for (let i = 0; i < v.nights; i++) {
    const d = new Date(at(v.starts_on, '12:00', i));
    if (`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` === month) n++;
  }
  return n;
}

/** "עד השעה": אם היא לא אחרי ההתחלה, הכוונה למחר */
export function untilTime(start: Date, time: string): Date {
  const [h, m] = time.split(':').map(Number);
  const d = new Date(start);
  d.setHours(h, m, 0, 0);
  if (d <= start) d.setDate(d.getDate() + 1);
  return d;
}

const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
/** 22:00, ואם זה לא היום אז גם התאריך */
export function clock(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const t = d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', hour12: false });
  return same(d, now) ? t : `${d.getDate()}.${d.getMonth() + 1} ${t}`;
}
