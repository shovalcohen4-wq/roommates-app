import { useState, type FormEvent } from 'react';
import { db } from '../lib/api';
import { useAuth } from '../auth/AuthProvider';
import { useApartment } from '../apartment/ApartmentProvider';
import { errMsg, todayISO } from '../lib/format';
import { clock, isNow, quietRange, untilTime } from '../lib/house';
import { useQuiet } from './useHouse';

const REASONS = ['לומד/ת למבחן', 'ישן/ה', 'שיחת עבודה', 'לא מרגיש/ה טוב'];

export default function Quiet() {
  const { profile } = useAuth();
  const { apartment, nameOf } = useApartment();
  const { quiet, now, reload } = useQuiet(apartment!.id);
  const [reason, setReason] = useState('');
  const [until, setUntil] = useState('22:00');
  const [later, setLater] = useState(false);
  const [day, setDay] = useState(todayISO());
  const [from, setFrom] = useState('18:00');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const start = later ? new Date(`${day}T${from}`) : new Date();
  const end = until && !Number.isNaN(start.getTime()) ? untilTime(start, until) : null;
  const nextDay = end !== null && end.toDateString() !== start.toDateString();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await db.from('quiet_times').insert({
      apartment_id: apartment!.id, reason: reason.trim(), ends_at: untilTime(start, until).toISOString(), ...(later && { starts_at: start.toISOString() }),
    });
    setBusy(false);
    setError(error ? errMsg(error) : '');
    if (!error) { setReason(''); setLater(false); }
    reload();
  }

  async function stop(id: string) {
    const { error } = await db.from('quiet_times').delete().eq('id', id);
    setError(error ? errMsg(error) : '');
    reload();
  }

  return (
    <>
      <h1 className="h1">🤫 מצב שקט</h1>

      <div className="card p-0 divide-y divide-slate-100">
        {quiet.length === 0 && <p className="p-4 text-center text-slate-500">אף אחד לא ביקש שקט כרגע</p>}
        {quiet.map((q) => {
          const active = isNow(quietRange(q), now);
          return (
            <div key={q.id} className="p-3 flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <div className="font-medium">{nameOf(q.user_id)}: {q.reason}</div>
                <div className="text-sm text-slate-500">{active ? `עכשיו, עד ${clock(q.ends_at)}` : `${clock(q.starts_at)} עד ${clock(q.ends_at)}`}</div>
              </div>
              {active && <span className="chip bg-amber-100 text-amber-800">פעיל</span>}
              {q.user_id === profile!.id && <button className="btn-ghost" onClick={() => stop(q.id)}>{active ? 'סיום' : 'ביטול'}</button>}
            </div>
          );
        })}
      </div>

      <form onSubmit={submit} className="card space-y-3">
        <div className="font-semibold">לבקש שקט</div>
        <label className="block"><span className="label">סיבה</span>
          <input className="input" required maxLength={120} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="למשל: לומד/ת למבחן במתמטיקה" /></label>
        <div className="flex flex-wrap gap-2 text-sm">
          {REASONS.map((x) => <button key={x} type="button" className="chip bg-slate-100" onClick={() => setReason(x)}>{x}</button>)}
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={later} onChange={(e) => setLater(e.target.checked)} /> להתחיל מאוחר יותר</label>
        {later && (
          <div className="grid grid-cols-2 gap-2">
            <label><span className="label">תאריך</span><input className="input" type="date" required min={todayISO()} value={day} onChange={(e) => setDay(e.target.value)} /></label>
            <label><span className="label">משעה</span><input className="input" type="time" required value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          </div>
        )}
        <label className="block"><span className="label">עד השעה</span>
          <input className="input" type="time" required value={until} onChange={(e) => setUntil(e.target.value)} />
          {nextDay && <span className="block text-sm text-amber-800 mt-1">השעה כבר עברה, אז מצב השקט יסתיים למחרת: {clock(end.toISOString())}</span>}</label>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <button className="btn-primary w-full" disabled={busy}>{later ? 'קביעת מצב שקט' : 'הפעלת מצב שקט'}</button>
        <p className="text-xs text-slate-500">השותפים יקבלו התראה עם הסיבה ושעת הסיום, ויראו תזכורת בראש כל מסך: לא להרעיש ולא להזמין אורחים. המשכיר לא רואה.</p>
      </form>
    </>
  );
}
