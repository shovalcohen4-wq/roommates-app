import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { API, db } from '../lib/api';
import { subscribe } from '../lib/live';
import { useApartment } from '../apartment/ApartmentProvider';
import { calendarItems, monthGrid, type CalEvent, type DayItem } from '../lib/calendar';
import { date, errMsg, monthKey, monthLabel, todayISO } from '../lib/format';
import { isPremium } from '../lib/premium';
import Modal from '../components/Modal';

const DAYS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

export default function Calendar() {
  const { apartment, nameOf } = useApartment();
  const premium = isPremium(apartment);
  const [items, setItems] = useState<DayItem[]>([]);
  const [offset, setOffset] = useState(0);
  const [day, setDay] = useState(todayISO());
  const [adding, setAdding] = useState(false);
  const [linking, setLinking] = useState(false);
  const [error, setError] = useState('');
  const month = monthKey(offset);
  const cells = useMemo(() => monthGrid(month), [month]);

  const load = useCallback(async () => {
    const aid = apartment!.id, end = cells.filter(Boolean).pop()!;
    const [e, t, b] = await Promise.all([
      db.from('calendar_events').select('*').eq('apartment_id', aid).gte('event_date', month).lte('event_date', end),
      db.from('tasks').select('*').eq('apartment_id', aid).eq('status', 'pending').gte('due_date', month).lte('due_date', end),
      db.from('landlord_bills').select('*').eq('apartment_id', aid).eq('paid', false).gte('due_date', month).lte('due_date', end),
    ]);
    if (e.error) return setError(errMsg(e.error));
    setItems(calendarItems(e.data as CalEvent[], t.data ?? [], b.data ?? [], nameOf));
  }, [apartment, month, cells, nameOf]);

  useEffect(() => {
    load();
    const off = ['calendar_events', 'tasks'].map((t) => subscribe(t, apartment!.id, load));
    return () => off.forEach((f) => f());
  }, [load, apartment]);

  async function remove(id: string) {
    if (!confirm('למחוק את האירוע מהיומן של כולם?')) return;
    const { error } = await db.from('calendar_events').delete().eq('id', id);
    setError(error ? errMsg(error) : '');
    load();
  }

  function go(d: number) {
    setOffset(offset + d);
    setDay(offset + d === 0 ? todayISO() : monthKey(offset + d));
  }

  // בלי פרימיום אפשר עדיין לראות אירועים שנוספו כשהיה פעיל
  const shown = items.filter((i) => i.day === day);
  return (
    <>
      <div className="flex items-center justify-between">
        <h1 className="h1">יומן הדירה</h1>
        {premium && <button className="btn-primary" onClick={() => setAdding(true)}>+ אירוע</button>}
      </div>
      {!premium && <Link to="/premium" className="card block">⭐ הוספת אירועים וחיבור ליומן בטלפון זמינים בפרימיום</Link>}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      <div className="card">
        <div className="flex items-center justify-between mb-2">
          <button className="btn-ghost" aria-label="החודש הקודם" onClick={() => go(-1)}>›</button>
          <b aria-live="polite">{monthLabel(`${month}T00:00`)}</b>
          <button className="btn-ghost" aria-label="החודש הבא" onClick={() => go(1)}>‹</button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-sm">
          {DAYS.map((d) => <span key={d} className="text-xs text-slate-500">{d}</span>)}
          {cells.map((c, i) => {
            if (!c) return <span key={i} />;
            const n = items.filter((x) => x.day === c).length;
            return (
              <button key={c} onClick={() => setDay(c)} aria-pressed={c === day} aria-label={`${date(`${c}T00:00`)}${n ? `, ${n} פריטים` : ''}`}
                className={`h-11 rounded-lg ${c === day ? 'bg-brand-500 text-white' : c === todayISO() ? 'bg-brand-50 font-bold' : ''}`}>
                {Number(c.slice(8))}
                <span aria-hidden="true" className="block text-xs leading-none h-2">{n > 0 && '•'.repeat(Math.min(n, 3))}</span>
              </button>
            );
          })}
        </div>
      </div>

      <h2 className="h2">{date(`${day}T00:00`)}</h2>
      <div className="card p-0 divide-y divide-slate-100">
        {shown.length === 0 && <p className="p-4 text-center text-slate-500">אין כלום ביום הזה</p>}
        {shown.map((i) => (
          <div key={i.key} className="p-3 flex items-center gap-3">
            <span aria-hidden="true">{i.icon}</span>
            <span className="flex-1 min-w-0">{i.title}</span>
            {i.time && <span className="text-sm text-slate-500" dir="ltr">{i.time}</span>}
            {i.eventId && <button className="text-slate-400 hover:text-red-500" aria-label={`מחיקת ${i.title}`} onClick={() => remove(i.eventId!)}>✕</button>}
          </div>
        ))}
      </div>

      {premium && <button className="btn-ghost w-full" onClick={() => setLinking(true)}>📅 חיבור ליומן בטלפון (Google / Apple)</button>}

      {adding && (
        <Modal title="אירוע חדש" onClose={() => setAdding(false)}>
          <EventForm day={day} onDone={(d) => { setAdding(false); if (d.slice(0, 7) === month.slice(0, 7)) setDay(d); load(); }} />
        </Modal>
      )}
      {linking && <Modal title="חיבור ליומן בטלפון" onClose={() => setLinking(false)}><CalendarLink /></Modal>}
    </>
  );
}

function EventForm({ day, onDone }: { day: string; onDone: (day: string) => void }) {
  const { apartment } = useApartment();
  const [title, setTitle] = useState('');
  const [when, setWhen] = useState(day);
  const [time, setTime] = useState('');
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    const { error } = await db.from('calendar_events').insert({ apartment_id: apartment!.id, title: title.trim(), event_date: when, event_time: time || null });
    if (error) setError(errMsg(error)); else onDone(when);
  }
  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block"><span className="label">מה קורה?</span>
        <input className="input" required maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="ערב סרט, ביקור טכנאי…" /></label>
      <div className="grid grid-cols-2 gap-2">
        <label><span className="label">תאריך</span><input className="input" type="date" required value={when} onChange={(e) => setWhen(e.target.value)} /></label>
        <label><span className="label">שעה (לא חובה)</span><input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <button className="btn-primary w-full">הוספה ליומן של כולם</button>
    </form>
  );
}

function CalendarLink() {
  const { apartment } = useApartment();
  const [url, setUrl] = useState('');
  const [msg, setMsg] = useState('');

  async function create() {
    const { data, error } = await db.rpc<string>('create_calendar_link', { p_apartment: apartment!.id });
    if (error) setMsg(errMsg(error)); else setUrl(`${API}/api/calendar/${data}.ics`);
  }
  const webcal = url.replace(/^https?:/, 'webcal:');
  return (
    <div className="space-y-3 text-sm">
      <p>הקישור מוסיף ליומן שלך את אירועי הדירה, המשימות והחשבונות. השינויים מגיעים ליומן לבד, בקצב שהיומן מתעדכן (ב-Google זה יכול לקחת כמה שעות).</p>
      <p className="bg-amber-100 text-amber-800 rounded-xl p-3">הקישור אישי. כל מי שמחזיק בו רואה את היומן, אז לא משתפים אותו. קישור חדש מבטל את הקודם.</p>
      {!url ? <button className="btn-primary w-full" onClick={create}>יצירת קישור אישי</button> : (
        <>
          <a className="btn-primary w-full" target="_blank" rel="noopener noreferrer" href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`}>הוספה ל-Google Calendar</a>
          <a className="btn-ghost w-full" href={webcal}>הוספה ל-Apple Calendar</a>
          <button className="btn-ghost w-full" onClick={() => navigator.clipboard?.writeText(url).then(() => setMsg('הקישור הועתק'))}>העתקת הקישור</button>
        </>
      )}
      {msg && <p role="status">{msg}</p>}
    </div>
  );
}
