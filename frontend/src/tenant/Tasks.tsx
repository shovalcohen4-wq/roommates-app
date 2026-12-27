import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../lib/api';
import { subscribe } from '../lib/live';
import { useAuth } from '../auth/AuthProvider';
import { useApartment } from '../apartment/ApartmentProvider';
import { date, errMsg, todayISO } from '../lib/format';
import type { Task } from '../lib/types';
import Modal from '../components/Modal';
import ApartmentMeter from './ApartmentMeter';

const RECUR = { none: 'חד-פעמי', daily: 'כל יום', weekly: 'כל שבוע' };

export default function Tasks() {
  const { profile } = useAuth();
  const { apartment, nameOf, reload } = useApartment();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState<'all' | 'mine'>('all');
  const [error, setError] = useState('');
  const auto = apartment!.task_mode === 'auto';

  const load = useCallback(async () => {
    const { data } = await db.from('tasks').select('*').eq('apartment_id', apartment!.id)
      .order('status').order('due_date');
    setTasks((data ?? []) as Task[]);
  }, [apartment]);

  useEffect(() => {
    load();
    return subscribe('tasks', apartment!.id, load);
  }, [load, apartment]);

  async function toggle(t: Task) {
    // משימה פתוחה לבחירה נרשמת על מי שביצע אותה, כדי שתיספר לו במד הדירה
    const patch = t.status === 'done' ? { status: 'pending' } : { status: 'done', assigned_to: t.assigned_to ?? profile!.id };
    const { error } = await db.from('tasks').update(patch).eq('id', t.id);
    if (error) setError(errMsg(error));
    load();
  }

  async function claim(t: Task) {
    await db.from('tasks').update({ assigned_to: profile!.id }).eq('id', t.id);
    load();
  }

  async function remove(t: Task) {
    if (!confirm('למחוק את המשימה?')) return;
    await db.from('tasks').delete().eq('id', t.id);
    load();
  }

  async function setMode(mode: 'auto' | 'free') {
    const { error } = await db.from('apartments').update({ task_mode: mode }).eq('id', apartment!.id);
    if (error) setError(errMsg(error));
    reload();
  }

  const today = todayISO();
  const visible = tasks.filter((t) => filter === 'all' || t.assigned_to === profile!.id);
  const pending = visible.filter((t) => t.status === 'pending');
  const done = visible.filter((t) => t.status === 'done').slice(0, 15);
  const doneToday = tasks.filter((t) => t.due_date === today && t.status === 'done').length;
  const dueToday = tasks.filter((t) => t.due_date <= today && (t.status === 'pending' || t.due_date === today)).length;

  return (
    <>
      <div className="card">
        <div className="flex justify-between items-center">
          <div>
            <div className="text-sm text-slate-500">סטטוס יומי</div>
            <div className="text-2xl font-bold">{doneToday}/{dueToday || 0} בוצעו היום</div>
          </div>
          <div className="flex bg-slate-100 rounded-xl p-1 text-sm">
            <button className={`px-3 py-1 rounded-lg ${auto ? 'bg-white shadow-sm' : ''}`} onClick={() => setMode('auto')}>סבב אוטומטי</button>
            <button className={`px-3 py-1 rounded-lg ${!auto ? 'bg-white shadow-sm' : ''}`} onClick={() => setMode('free')}>בחירה חופשית</button>
          </div>
        </div>
        <p className="text-xs text-slate-400 mt-2">
          {auto ? 'משימות חדשות משובצות אוטומטית לפי תור בין השותפים (Round-Robin).' : 'כל שותף בוחר משימות פתוחות בעצמו.'}
          {' '}תזכורת נשלחת בבוקר, ושוב בערב אם המשימה לא סומנה.
        </p>
      </div>

      <ApartmentMeter tasks={tasks} />

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex items-center justify-between">
        <div className="flex gap-2 text-sm">
          <button className={filter === 'all' ? 'chip bg-brand-500 text-white' : 'chip bg-slate-100'} onClick={() => setFilter('all')}>הכול</button>
          <button className={filter === 'mine' ? 'chip bg-brand-500 text-white' : 'chip bg-slate-100'} onClick={() => setFilter('mine')}>שלי</button>
        </div>
        <button className="btn-primary" onClick={() => setAdding(true)}>+ משימה</button>
      </div>

      <div className="card p-0 divide-y divide-slate-100">
        {pending.length === 0 && <p className="p-4 text-center text-slate-400">אין משימות פתוחות 🎉</p>}
        {pending.map((t) => (
          <div key={t.id} className="p-3 flex items-center gap-3">
            <button onClick={() => toggle(t)} className="h-6 w-6 rounded-full border-2 border-slate-300 hover:border-brand-500 shrink-0" aria-label="סמן כבוצע" />
            <div className="flex-1 min-w-0">
              <div className="font-medium">{t.title}</div>
              <div className={`text-xs ${t.due_date < today ? 'text-red-500' : 'text-slate-400'}`}>
                {t.assigned_to ? nameOf(t.assigned_to) : 'לא משובץ'} · {t.due_date === today ? 'היום' : date(t.due_date)}
                {t.recurrence !== 'none' && ` · ${RECUR[t.recurrence]}`}
              </div>
            </div>
            {!t.assigned_to && <button className="chip bg-brand-50 text-brand-700" onClick={() => claim(t)}>אני לוקח/ת</button>}
            <button className="text-slate-300 hover:text-red-500" onClick={() => remove(t)}>✕</button>
          </div>
        ))}
      </div>

      {done.length > 0 && (
        <>
          <h2 className="h2">בוצעו לאחרונה</h2>
          <div className="card p-0 divide-y divide-slate-100">
            {done.map((t) => (
              <div key={t.id} className="p-3 flex items-center gap-3 text-slate-400">
                <button onClick={() => toggle(t)} className="h-6 w-6 rounded-full bg-emerald-500 text-white text-xs shrink-0">✓</button>
                <div className="flex-1 line-through">{t.title}</div>
                <div className="text-xs">{nameOf(t.assigned_to)}</div>
              </div>
            ))}
          </div>
        </>
      )}

      <Link to="/mediator" className="card block text-center">⚖️ ויכוח על מי עושה יותר? למגשר</Link>

      {adding && (
        <Modal title="משימה חדשה" onClose={() => setAdding(false)}>
          <TaskForm auto={auto} onDone={() => { setAdding(false); load(); }} />
        </Modal>
      )}
    </>
  );
}

function TaskForm({ auto, onDone }: { auto: boolean; onDone: () => void }) {
  const { apartment, members } = useApartment();
  const [title, setTitle] = useState('');
  const [due, setDue] = useState(todayISO());
  const [recurrence, setRecurrence] = useState<Task['recurrence']>('weekly');
  const [assignee, setAssignee] = useState('');
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    const { error } = await db.from('tasks').insert({
      apartment_id: apartment!.id, title, due_date: due, recurrence, assigned_to: assignee || null,
    });
    if (error) setError(errMsg(error));
    else onDone();
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div>
        <label className="label">משימה</label>
        <input className="input" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="הוצאת זבל, שטיפת רצפה…" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label">תאריך</label>
          <input className="input" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        </div>
        <div>
          <label className="label">חזרה</label>
          <select className="input" value={recurrence} onChange={(e) => setRecurrence(e.target.value as Task['recurrence'])}>
            {Object.entries(RECUR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
      </div>
      <div>
        <label className="label">אחראי/ת</label>
        <select className="input" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
          <option value="">{auto ? 'אוטומטי לפי סבב' : 'פתוח לבחירה'}</option>
          {members.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}
        </select>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button className="btn-primary w-full">הוספה</button>
    </form>
  );
}
