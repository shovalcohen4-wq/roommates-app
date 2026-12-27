import { useEffect, useRef, useState } from 'react';
import { db } from '../lib/api';
import { useApartment } from '../apartment/ApartmentProvider';
import { computeMeter, METER_LEVELS, METER_PTS, type DoneTask, type Meter, type MeterMember } from '../lib/meter';
import type { Task } from '../lib/types';
import MeterScene from './MeterScene';

/** tasks משמש רק כאות לטעינה מחדש אחרי שמשימה השתנתה */
export default function ApartmentMeter({ tasks }: { tasks: Task[] }) {
  const { apartment, members } = useApartment();
  const [m, setM] = useState<Meter | null>(null);
  const [pop, setPop] = useState(0);
  const last = useRef<{ apt: string; level: number } | null>(null);
  const apt = apartment!.id;

  useEffect(() => {
    let live = true;
    (async () => {
      const [ms, ts] = await Promise.all([
        db.from('apartment_members').select('user_id, joined_at').eq('apartment_id', apt),
        db.from('tasks').select('assigned_to, done_at').eq('apartment_id', apt).eq('status', 'done').order('done_at'),
      ]);
      if (!live || ms.error || ts.error) return;
      const next = computeMeter(ms.data as MeterMember[], (ts.data as DoneTask[]).filter((t) => t.done_at));
      const prev = last.current;
      setPop(prev?.apt === apt && next.level > prev.level ? next.level : 0);
      last.current = { apt, level: next.level };
      setM(next);
    })();
    return () => { live = false; };
  }, [apt, tasks]);

  if (!m) return null;
  const names = (ids: string[]) => ids.map((id) => members.find((x) => x.id === id)?.full_name ?? 'שותף/ה').join(', ');
  const status = m.max ? 'הגעתם לרמה המקסימלית. דירת החלומות שלכם! 🏆'
    : m.pts >= m.need ? `הנקודות נאספו! מחכים למשימה מ: ${names(m.missing)}`
    : `עוד ${m.need - m.pts} נק׳ לשדרוג${m.missing.length ? ` · מחכים גם למשימה מ: ${names(m.missing)}` : ' · כל השותפים כבר תרמו בשלב הזה ✓'}`;

  return (
    <div className="card space-y-2">
      <div className="flex justify-between items-center">
        <h2 className="h2">מד הדירה</h2>
        <span className="chip bg-emerald-100 text-emerald-700">רמה {m.level}/{METER_LEVELS.length}</span>
      </div>
      <p className="text-sm text-slate-500">
        <b>{METER_LEVELS[m.level - 1].name}</b> · כל משימה שבוצעה = {METER_PTS} נק׳. הדירה משתדרגת רק כשכל השותפים תורמים.
      </p>
      <MeterScene level={m.level} pop={pop} />
      {pop > 0 && <p role="status" className="text-sm font-semibold text-emerald-700">🎉 הדירה עלתה לרמה {pop}! נוסף: {METER_LEVELS[pop - 1].label}</p>}
      <div className="flex justify-between text-sm">
        <b>{m.max ? 'כל השדרוגים נפתחו' : `השדרוג הבא: ${METER_LEVELS[m.level].label}`}</b>
        {!m.max && <span className="text-slate-500">{Math.min(m.pts, m.need)}/{m.need} נק׳</span>}
      </div>
      <div className="h-3 rounded-full bg-slate-100 overflow-hidden" role="progressbar" aria-label="התקדמות לשדרוג הבא"
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(m.pct)}>
        <div className="h-full rounded-full bg-emerald-500 transition-all duration-700" style={{ width: `${m.pct}%` }} />
      </div>
      <div className="flex flex-wrap gap-1">
        {members.map((u) => {
          const ok = m.max || m.contributed.includes(u.id);
          return <span key={u.id} className={`chip ${ok ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{ok ? '✓' : '⏳'} {u.full_name}</span>;
        })}
      </div>
      <p className="text-sm">{status}</p>
    </div>
  );
}
