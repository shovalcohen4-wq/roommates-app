import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { db, openFile } from '../lib/api';
import { subscribe } from '../lib/live';
import { useAuth } from '../auth/AuthProvider';
import { useApartment } from '../apartment/ApartmentProvider';
import { computeBalances, computeTransfers } from '../lib/settlement';
import { date, dateTime, errMsg, ils } from '../lib/format';
import type { Expense, Period, Settlement } from '../lib/types';
import Modal from '../components/Modal';
import ExpenseForm from '../components/ExpenseForm';
import PayModal from '../components/PayModal';
import { isPremium, paySettlement } from '../lib/premium';
import FormerDebts from './FormerDebts';

const KIND = { monthly: 'חודשי', reset: 'איפוס', leave: 'עזיבת שותף/ה', join: 'כניסת שותף/ה' };

export default function Expenses() {
  const { profile } = useAuth();
  const { apartment, members, nameOf } = useApartment();
  const [periods, setPeriods] = useState<Period[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [adding, setAdding] = useState(false);
  const [showSnapshot, setShowSnapshot] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [openHistory, setOpenHistory] = useState<string | null>(null);
  const [paying, setPaying] = useState<Settlement | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const aid = apartment!.id;
    const [p, e, s] = await Promise.all([
      db.from('billing_periods').select('*').eq('apartment_id', aid).order('started_at', { ascending: false }),
      db.from('expenses').select('*').eq('apartment_id', aid).order('created_at', { ascending: false }),
      db.from('settlements').select('*').eq('apartment_id', aid),
    ]);
    setPeriods((p.data ?? []) as Period[]);
    setExpenses((e.data ?? []) as Expense[]);
    setSettlements((s.data ?? []) as Settlement[]);
  }, [apartment]);

  useEffect(() => {
    load();
    const off = ['expenses', 'settlements'].map((t) => subscribe(t, apartment!.id, load));
    return () => off.forEach((f) => f());
  }, [load, apartment]);

  const open = periods.find((p) => !p.ended_at);
  const closed = periods.filter((p) => p.ended_at);
  const current = expenses.filter((e) => e.period_id === open?.id);
  const owed = settlements.filter((s) => s.from_user === profile!.id && !s.paid_at && closed.some((p) => p.id === s.period_id));
  const total = current.reduce((a, e) => a + Number(e.amount), 0);

  // מצב ביניים (Snapshot) — חישוב בצד הלקוח, ללא שינוי במסד
  const balances = useMemo(() => computeBalances(members.map((m) => m.id), current), [members, current]);
  const transfers = useMemo(() => computeTransfers(balances), [balances]);
  const mine = balances.find((b) => b.userId === profile!.id);

  async function reset() {
    setError('');
    const { error } = await db.rpc('close_period', { p_apartment: apartment!.id, p_kind: 'reset' });
    if (error) setError(errMsg(error));
    setConfirmReset(false);
    load();
  }

  async function remove(id: string) {
    if (!confirm('למחוק את ההוצאה?')) return;
    const { error } = await db.from('expenses').delete().eq('id', id);
    if (error) setError(errMsg(error));
    load();
  }

  async function markPaid(s: Settlement) {
    await db.from('settlements').update({ paid_at: s.paid_at ? null : new Date().toISOString() }).eq('id', s.id);
    load();
  }

  return (
    <>
      <div className="card bg-gradient-to-l from-brand-500 to-brand-700 text-white border-0">
        <div className="text-sm opacity-80">תקופה נוכחית · מאז {open ? date(open.started_at) : '—'}</div>
        <div className="text-3xl font-bold my-1">{ils(total)}</div>
        <div className="text-sm opacity-90">
          {mine && (mine.balance >= 0 ? `מגיע לך ${ils(mine.balance)}` : `עליך להעביר ${ils(-mine.balance)}`)}
        </div>
        <div className="flex gap-2 mt-3">
          <button className="btn bg-white/20 hover:bg-white/30 text-white" onClick={() => setShowSnapshot(true)}>📊 מצב ביניים</button>
          <button className="btn bg-white/20 hover:bg-white/30 text-white" onClick={() => setConfirmReset(true)}>🔄 איפוס וקיזוז</button>
        </div>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {owed.length > 0 && (
        <div className="card space-y-2">
          <div className="font-semibold">חובות לתשלום</div>
          {owed.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>ל{nameOf(s.to_user)}: <b>{ils(s.amount)}</b></span>
              <span className="flex flex-wrap gap-1">
                {isPremium(apartment) ? <button className="btn-primary" onClick={() => setPaying(s)}>💳 תשלום</button>
                  : <Link to="/premium" className="btn-ghost">⭐ תשלום באפליקציה</Link>}
                <button className="btn-ghost" onClick={() => markPaid(s)}>שולם</button>
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between">
        <h2 className="h2">הוצאות התקופה</h2>
        <button className="btn-primary" onClick={() => setAdding(true)}>+ הוצאה</button>
      </div>

      <div className="card divide-y divide-slate-100 p-0">
        {current.length === 0 && <p className="p-4 text-slate-400 text-center">עדיין אין הוצאות בתקופה הזו</p>}
        {current.map((e) => (
          <div key={e.id} className="p-3 flex items-center gap-3">
            <div className="flex-1 min-w-0">
              <div className="font-medium truncate">{e.description || e.category}</div>
              <div className="text-xs text-slate-400">{nameOf(e.created_by)} · {e.category} · {dateTime(e.created_at)}</div>
            </div>
            {e.receipt_path && <button className="text-lg" title="קבלה" onClick={() => openFile(e.receipt_path!)}>🧾</button>}
            <div className="font-semibold">{ils(e.amount)}</div>
            {e.created_by === profile!.id && <button className="text-slate-300 hover:text-red-500" onClick={() => remove(e.id)}>✕</button>}
          </div>
        ))}
      </div>

      {closed.length > 0 && (
        <>
          <h2 className="h2">היסטוריית קיזוזים</h2>
          <div className="space-y-2">
            {closed.map((p) => {
              const ps = settlements.filter((s) => s.period_id === p.id);
              const pe = expenses.filter((e) => e.period_id === p.id);
              const isOpen = openHistory === p.id;
              return (
                <div key={p.id} className="card">
                  <button className="w-full flex justify-between items-center" onClick={() => setOpenHistory(isOpen ? null : p.id)}>
                    <span>
                      {date(p.started_at)} – {date(p.ended_at!)}{' '}
                      <span className="chip bg-slate-100 text-slate-600">{KIND[p.kind ?? 'reset']}</span>
                    </span>
                    <span className="font-semibold">{ils(pe.reduce((a, e) => a + Number(e.amount), 0))}</span>
                  </button>
                  {isOpen && (
                    <div className="mt-3 space-y-2">
                      {ps.length === 0 && <p className="text-sm text-slate-400">לא נדרשו העברות</p>}
                      {ps.map((s) => (
                        <div key={s.id} className="flex items-center justify-between text-sm">
                          <span>{nameOf(s.from_user)} ← {nameOf(s.to_user)}: <b>{ils(s.amount)}</b></span>
                          {s.paid_via === 'demo' && s.to_user === profile!.id ? (
                            <button className="chip bg-emerald-100 text-emerald-700" title="לא עבר כסף. לחיצה מחזירה את החוב לפתוח" onClick={() => markPaid(s)}>שולם בהדגמה · ביטול</button>
                          ) : s.paid_via ? (
                            <span className="chip bg-emerald-100 text-emerald-700">{s.paid_via === 'demo' ? 'שולם בהדגמה ✓' : 'שולם באפליקציה ✓'}</span>
                          ) : [s.from_user, s.to_user].includes(profile!.id) ? (
                            <button className={s.paid_at ? 'chip bg-emerald-100 text-emerald-700' : 'chip bg-amber-100 text-amber-700'} onClick={() => markPaid(s)}>
                              {s.paid_at ? 'שולם ✓' : 'סמן כשולם'}
                            </button>
                          ) : (
                            <span className={s.paid_at ? 'chip bg-emerald-100 text-emerald-700' : 'chip bg-slate-100 text-slate-500'}>{s.paid_at ? 'שולם' : 'ממתין'}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      <FormerDebts />

      {paying && (
        <PayModal title="תשלום חוב" amount={paying.amount} what={`ל${nameOf(paying.to_user)}`} pay={() => paySettlement(paying.id)}
          onClose={() => setPaying(null)} onDone={() => { setPaying(null); load(); }} />
      )}

      {adding && (
        <Modal title="הוספת הוצאה" onClose={() => setAdding(false)}>
          <ExpenseForm onDone={() => { setAdding(false); load(); }} />
        </Modal>
      )}

      {showSnapshot && (
        <Modal title="מצב ביניים" onClose={() => setShowSnapshot(false)}>
          <p className="text-sm text-slate-500 mb-3">צפייה במאזן הנוכחי — החשבון לא מתאפס.</p>
          <table className="w-full text-sm mb-4">
            <thead><tr className="text-slate-400"><th className="text-right">שותף</th><th>שילם</th><th>חלק</th><th>מאזן</th></tr></thead>
            <tbody>
              {balances.map((b) => (
                <tr key={b.userId} className="border-t border-slate-100">
                  <td className="py-1">{nameOf(b.userId)}</td>
                  <td className="text-center">{ils(b.paid)}</td>
                  <td className="text-center">{ils(b.share)}</td>
                  <td className={`text-center font-semibold ${b.balance >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>{ils(b.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3 className="font-semibold mb-2">מי מעביר למי</h3>
          {transfers.length === 0 ? <p className="text-sm text-slate-400">הכול מאוזן 🎉</p> : (
            <ul className="space-y-1 text-sm">
              {transfers.map((t, i) => <li key={i}>{nameOf(t.from)} ← {nameOf(t.to)}: <b>{ils(t.amount)}</b></li>)}
            </ul>
          )}
        </Modal>
      )}

      {confirmReset && (
        <Modal title="איפוס מלא" onClose={() => setConfirmReset(false)}>
          <p className="mb-4 text-slate-600">
            המאזן הנוכחי ייסגר, יופק סיכום תשלומים לכל השותפים ותיפתח תקופת קיזוז חדשה מעכשיו. לא ניתן לבטל פעולה זו.
          </p>
          <div className="flex gap-2">
            <button className="btn-primary flex-1" onClick={reset}>סגירת המאזן</button>
            <button className="btn-ghost" onClick={() => setConfirmReset(false)}>ביטול</button>
          </div>
        </Modal>
      )}
    </>
  );
}
