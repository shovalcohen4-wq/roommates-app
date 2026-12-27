export interface CalEvent { id: string; title: string; event_date: string; event_time: string | null }

export interface DayItem {
  key: string;
  day: string; // YYYY-MM-DD
  icon: string;
  title: string;
  time?: string;
  eventId?: string;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** ימי החודש בשבועות שמתחילים ביום ראשון; null = משבצת ריקה */
export function monthGrid(month: string): (string | null)[] {
  const [y, m] = month.split('-').map(Number);
  const lead = new Date(y, m - 1, 1).getDay();
  const days = new Date(y, m, 0).getDate();
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => `${y}-${pad(m)}-${pad(i + 1)}`)];
  while (cells.length % 7) cells.push(null);
  return cells;
}

export function calendarItems(
  events: CalEvent[],
  tasks: { id: string; title: string; due_date: string; assigned_to: string | null }[],
  bills: { id: string; title: string; due_date: string | null }[],
  nameOf: (id: string) => string,
): DayItem[] {
  const items: DayItem[] = [
    ...events.map((e) => ({ key: `e${e.id}`, day: e.event_date, icon: '📌', title: e.title, time: e.event_time?.slice(0, 5), eventId: e.id })),
    ...bills.filter((b) => b.due_date).map((b) => ({ key: `b${b.id}`, day: b.due_date!, icon: '🧾', title: `לתשלום: ${b.title}` })),
    ...tasks.map((t) => ({ key: `t${t.id}`, day: t.due_date, icon: '✅', title: t.assigned_to ? `${t.title} · ${nameOf(t.assigned_to)}` : t.title })),
  ];
  return items.sort((a, b) => a.day.localeCompare(b.day) || (a.time ?? '').localeCompare(b.time ?? ''));
}
