import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { db, mediateApi, type Ruling, type Topic } from '../lib/api';
import { useAuth } from '../auth/AuthProvider';
import { useApartment } from '../apartment/ApartmentProvider';
import { errMsg, ils, todayISO } from '../lib/format';

const EXAMPLES = ['מי ניקה יותר?', 'מי מוציא את הזבל?', 'מי שילם יותר?'];
const TOPICS: Record<Topic, string> = { cleaning: 'ניקיון', dishes: 'כלים', trash: 'זבל', laundry: 'כביסה', tasks: 'כל המשימות', expenses: 'כסף' };
const DAYS = { 7: 'שבוע', 30: 'חודש', 90: '3 חודשים' };

/** מגשר בין שותפים: המספרים והמסקנה מגיעים מהשרת, ושום דבר לא משתנה בלוח בלי אישור */
export default function Mediator() {
  const { profile } = useAuth();
  const { apartment, nameOf } = useApartment();
  const [text, setText] = useState('');
  const [days, setDays] = useState(30);
  const [r, setR] = useState<Ruling | null>(null);
  const [asked, setAsked] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  async function ask(q: string, d = days, topic?: Topic) {
    setBusy(true);
    setError('');
    setMsg('');
    const { data, error } = await mediateApi(apartment!.id, q, d, topic);
    setBusy(false);
    if (error) return setError(errMsg(error));
    setAsked(q);
    setR(data);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (text.trim()) ask(text.trim());
  }

  const post = (content: string) =>
    db.from('messages').insert({ apartment_id: apartment!.id, channel: 'internal', sender_id: profile!.id, content });

  async function share() {
    setBusy(true);
    const { error } = await post(`⚖️ שאלתי את המגשר: "${asked}"\n${r!.verdict}\nהצעה: ${r!.tip}`);
    setBusy(false);
    if (error) setError(errMsg(error)); else setMsg('נשלח לצ׳אט השותפים');
  }

  async function apply() {
    setBusy(true);
    setError('');
    const done: string[] = [];
    let failed = '';
    for (const a of r!.actions) {
      // משימה שכבר בוצעה או נמחקה בינתיים לא משתנה
      const { data, error } = a.task_id
        ? await db.from('tasks').update({ assigned_to: a.to }).eq('id', a.task_id).eq('status', 'pending').select()
        : await db.from('tasks').insert({ apartment_id: apartment!.id, title: a.title, due_date: todayISO(), recurrence: 'none', assigned_to: a.to }).select();
      if (error) failed = errMsg(error);
      else if (data.length) done.push(`${a.title} ← ${nameOf(a.to)}`);
    }
    // כולם רואים מה השתנה ומי שינה
    const sent = done.length > 0 && !(await post(`⚖️ עדכנתי את לוח המשימות לפי הצעת המגשר:\n${done.join('\n')}`)).error;
    setBusy(false);
    setR({ ...r!, actions: [] });
    if (failed) setError(failed);
    setMsg(done.length ? `לוח המשימות עודכן${sent ? ', ונשלחה הודעה לצ׳אט השותפים' : '. ההודעה לצ׳אט לא נשלחה, אז כדאי לספר לשאר השותפים'}` : 'שום דבר לא השתנה: המשימות כבר בוצעו או נמחקו');
  }

  const chip = (on: boolean) => `chip ${on ? 'bg-brand-500 text-white' : 'bg-slate-100'}`;
  return (
    <>
      <h1 className="h1">⚖️ המגשר</h1>
      <form onSubmit={submit} className="card space-y-3">
        <label className="block"><span className="label">על מה הוויכוח?</span>
          <textarea className="input" rows={2} maxLength={500} required value={text} onChange={(e) => setText(e.target.value)} placeholder="למשל: מי ניקה יותר החודש?" /></label>
        <div className="flex flex-wrap gap-2 text-sm">
          {EXAMPLES.map((x) => <button key={x} type="button" disabled={busy} className="chip bg-slate-100" onClick={() => { setText(x); ask(x); }}>{x}</button>)}
        </div>
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'רגע…' : 'מה אומרים הנתונים?'}</button>
      </form>

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      {r && (
        <div className="card space-y-4" aria-live="polite">
          <p className="font-semibold">{r.verdict}</p>

          {r.rows.length > 1 && r.rows.some((x) => x.value > 0) && (
            <div className="space-y-3">
              {r.rows.map((x) => (
                <div key={x.id}>
                  <div className="flex justify-between text-sm">
                    <span className="font-medium">{x.name}</span>
                    <span>{r.topic === 'expenses' ? ils(x.value) : x.value} · {x.pct}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden mt-1"><div className="h-full bg-brand-500" style={{ width: `${x.pct}%` }} /></div>
                  {(x.items.length > 0 || x.overdue > 0) && (
                    <div className="text-xs text-slate-500 mt-1">
                      {x.items.map((i) => `${i.title} ×${i.n}`).join(' · ')}
                      {x.overdue > 0 && <span className="text-red-600">{x.items.length > 0 && ' · '}באיחור: {x.overdue}</span>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="rounded-xl bg-brand-50 p-3">
            <div className="text-sm font-semibold mb-1">🤝 הצעה לפשרה</div>
            <p className="whitespace-pre-wrap">{r.tip}</p>
            {r.ai && <p className="text-xs text-slate-500 mt-1">נוסח בידי AI לפי הנתונים שלמעלה</p>}
          </div>

          {r.actions.length > 0 && (
            <div className="space-y-2">
              <ul className="text-sm space-y-1">
                {r.actions.map((a, i) => <li key={i}>{a.task_id ? '🔁 להעביר' : '➕ להוסיף'}: {a.title} ← {nameOf(a.to)}</li>)}
              </ul>
              <button className="btn-primary w-full" disabled={busy} onClick={apply}>עדכון לוח המשימות</button>
              <p className="text-xs text-slate-500">כדאי להסכים על זה יחד קודם. אחרי העדכון תישלח הודעה לצ׳אט השותפים.</p>
            </div>
          )}
          {msg && <p role="status" className="text-sm text-brand-700 bg-brand-50 rounded-xl p-2">{msg}</p>}
          {(r.topic || r.ai) && <button className="btn-ghost w-full" disabled={busy} onClick={share}>💬 שיתוף בצ׳אט השותפים</button>}

          <div className="space-y-2 text-sm border-t border-slate-100 pt-3">
            <div className="text-slate-500">לבדוק לפי:</div>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(TOPICS) as Topic[]).map((t) => <button key={t} disabled={busy} aria-pressed={r.topic === t} className={chip(r.topic === t)} onClick={() => ask(asked, days, t)}>{TOPICS[t]}</button>)}
            </div>
            {r.topic && r.topic !== 'expenses' && (
              <div className="flex flex-wrap gap-2">
                {Object.entries(DAYS).map(([d, l]) => <button key={d} disabled={busy} aria-pressed={r.days === +d} className={chip(r.days === +d)} onClick={() => { setDays(+d); ask(asked, +d, r.topic!); }}>{l}</button>)}
              </div>
            )}
          </div>
        </div>
      )}

      <p className="text-xs text-slate-500">
        המגשר סופר רק מה שסומן ב<Link to="/tasks" className="text-brand-600">לוח המשימות</Link> ונרשם ב<Link to="/expenses" className="text-brand-600">הוצאות</Link>. משימה נזקפת למי שהיא רשומה על שמו. מה שלא סומן לא נספר, והוא לא יודע כמה זמן או מאמץ זה לקח.
      </p>
    </>
  );
}
