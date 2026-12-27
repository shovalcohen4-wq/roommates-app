import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { db } from '../lib/api';
import { subscribe } from '../lib/live';
import { useAuth } from '../auth/AuthProvider';
import { useApartment } from '../apartment/ApartmentProvider';
import { date, errMsg, monthKey, todayISO } from '../lib/format';
import { clock, isNow, nightsInMonth, nightsLabel, overlaps, quietRange, visitRange, type Visit } from '../lib/house';
import Modal from '../components/Modal';
import { useQuiet } from './useHouse';

export default function Guests() {
  const { profile } = useAuth();
  const { apartment, members, nameOf } = useApartment();
  const { quiet, now } = useQuiet(apartment!.id);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    // גם ביקורים ארוכים (עד 30 לילות) שהתחילו קודם ונמשכים לחודש הזה
    const { data, error } = await db.from('guest_visits').select('*').eq('apartment_id', apartment!.id).gte('starts_on', monthKey(-2)).order('starts_on');
    if (error) setError(errMsg(error)); else setVisits(data as Visit[]);
  }, [apartment]);

  useEffect(() => {
    load();
    return subscribe('guest_visits', apartment!.id, load);
  }, [load, apartment]);

  async function remove(v: Visit) {
    if (!confirm(`למחוק את הביקור של ${v.guest_name}?`)) return;
    const { error } = await db.from('guest_visits').delete().eq('id', v.id);
    setError(error ? errMsg(error) : '');
    load();
  }

  const current = visits.filter((v) => visitRange(v)[1] > now);
  const month = monthKey().slice(0, 7);
  const nights = members.map((m) => ({ id: m.id, name: m.full_name, n: visits.filter((v) => v.host_id === m.id).reduce((s, v) => s + nightsInMonth(v, month), 0) }));

  return (
    <>
      <div className="flex items-center justify-between">
        <h1 className="h1">🛋️ אורחים</h1>
        <button className="btn-primary" onClick={() => setAdding(true)}>+ אורח/ת</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      <div className="card p-0 divide-y divide-slate-100">
        {current.length === 0 && <p className="p-4 text-center text-slate-500">לא רשומים אורחים</p>}
        {current.map((v) => {
          const clash = quiet.find((q) => q.user_id !== v.host_id && overlaps(visitRange(v), quietRange(q)));
          return (
            <div key={v.id} className="p-3 flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <div className="font-medium break-words">{v.guest_name} <span className="font-normal text-slate-500">{v.host_id === profile!.id ? 'אצלך' : `אצל ${nameOf(v.host_id)}`}</span></div>
                <div className="text-sm text-slate-500">
                  {v.starts_on === todayISO() ? 'היום' : date(`${v.starts_on}T00:00`)}{v.arrives_at && ` בשעה ${v.arrives_at.slice(0, 5)}`} · {nightsLabel(v.nights)}
                </div>
                {clash && <div className="text-xs text-amber-800">🤫 חופף למצב השקט {clash.user_id === profile!.id ? 'שלך' : `של ${nameOf(clash.user_id)}`}</div>}
              </div>
              {isNow(visitRange(v), now) && <span className="chip bg-emerald-100 text-emerald-700">{v.arrives_at || v.starts_on !== todayISO() ? 'כאן עכשיו' : 'היום'}</span>}
              {v.host_id === profile!.id && <button className="text-slate-400 hover:text-red-500" aria-label={`מחיקת ${v.guest_name}`} onClick={() => remove(v)}>✕</button>}
            </div>
          );
        })}
      </div>

      {nights.some((x) => x.n > 0) && (
        <div className="card space-y-1">
          <div className="font-semibold">לילות אורחים החודש</div>
          {nights.map((x) => <div key={x.id} className="flex justify-between text-sm"><span>{x.name}</span><span>{x.n}</span></div>)}
        </div>
      )}

      {adding && <Modal title="אורח/ת בדירה" onClose={() => setAdding(false)}><GuestForm onDone={() => { setAdding(false); load(); }} /></Modal>}
    </>
  );
}

function GuestForm({ onDone }: { onDone: () => void }) {
  const { profile } = useAuth();
  const { apartment, nameOf } = useApartment();
  const { quiet } = useQuiet(apartment!.id);
  const [name, setName] = useState('');
  const [day, setDay] = useState(todayISO());
  const [time, setTime] = useState('');
  const [nights, setNights] = useState('0');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const visit = { starts_on: day, arrives_at: time || null, nights: Number(nights) };
  const clash = day ? quiet.filter((q) => q.user_id !== profile!.id && overlaps(visitRange(visit), quietRange(q))) : [];

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await db.from('guest_visits').insert({ apartment_id: apartment!.id, guest_name: name.trim(), ...visit });
    setBusy(false);
    if (error) setError(errMsg(error)); else onDone();
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block"><span className="label">מי מגיע/ה?</span>
        <input className="input" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="שם האורח/ת" /></label>
      <div className="grid grid-cols-2 gap-2">
        <label><span className="label">תאריך</span><input className="input" type="date" required min={todayISO()} value={day} onChange={(e) => setDay(e.target.value)} /></label>
        <label><span className="label">שעה (לא חובה)</span><input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
      </div>
      <label className="block"><span className="label">כמה לילות? (0 = בלי לינה)</span>
        <input className="input" type="number" required min={0} max={30} step={1} value={nights} onChange={(e) => setNights(e.target.value)} /></label>
      {clash.map((q) => (
        <p key={q.id} role="alert" className="text-sm bg-amber-100 text-amber-800 rounded-xl p-3">
          🤫 {nameOf(q.user_id)} במצב שקט {Date.parse(q.starts_at) > Date.now() ? `${clock(q.starts_at)} עד ` : 'עד '}{clock(q.ends_at)}: {q.reason}. כדאי לדחות, או לתאם קודם.
        </p>
      ))}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <button className={`${clash.length ? 'btn-danger' : 'btn-primary'} w-full`} disabled={busy}>{clash.length ? 'תיאמנו, לרשום בכל זאת' : 'רישום ועדכון השותפים'}</button>
    </form>
  );
}
