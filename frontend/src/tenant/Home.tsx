import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../lib/api';
import { useAuth } from '../auth/AuthProvider';
import { useApartment } from '../apartment/ApartmentProvider';
import { computeBalances } from '../lib/settlement';
import { ils, ISSUE_STATUS, todayISO } from '../lib/format';
import type { Expense, Issue, Task } from '../lib/types';
import { isPremium } from '../lib/premium';
import FormerDebts from './FormerDebts';

export default function TenantHome() {
  const { profile } = useAuth();
  const { apartment, members } = useApartment();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [issues, setIssues] = useState<Issue[]>([]);

  useEffect(() => {
    const aid = apartment!.id;
    (async () => {
      const { data: period } = await db.from('billing_periods').select('id')
        .eq('apartment_id', aid).is('ended_at', null).maybeSingle();
      const [e, t, i] = await Promise.all([
        period ? db.from('expenses').select('*').eq('period_id', period.id) : Promise.resolve({ data: [] }),
        db.from('tasks').select('*').eq('apartment_id', aid).eq('status', 'pending').lte('due_date', todayISO()),
        db.from('maintenance_issues').select('*').eq('apartment_id', aid).neq('status', 'closed').order('created_at', { ascending: false }),
      ]);
      setExpenses((e.data ?? []) as Expense[]);
      setTasks((t.data ?? []) as Task[]);
      setIssues((i.data ?? []) as Issue[]);
    })();
  }, [apartment]);

  const me = computeBalances(members.map((m) => m.id), expenses).find((b) => b.userId === profile!.id);
  const myTasks = tasks.filter((t) => t.assigned_to === profile!.id || !t.assigned_to);

  return (
    <>
      <h1 className="h1">היי {profile!.full_name.split(' ')[0]} 👋</h1>

      <Link to="/expenses" className="card block">
        <div className="text-sm text-slate-500">המאזן שלך בתקופה הנוכחית</div>
        <div className={`text-3xl font-bold ${(me?.balance ?? 0) >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
          {ils(Math.abs(me?.balance ?? 0))}
        </div>
        <div className="text-sm text-slate-500">
          {(me?.balance ?? 0) > 0 ? 'מגיע לך מהשותפים' : (me?.balance ?? 0) < 0 ? 'עליך להעביר לשותפים' : 'מאוזן'}
          {' · '}קיזוז אוטומטי בסוף החודש
        </div>
      </Link>

      <FormerDebts />

      <Link to="/tasks" className="card block">
        <div className="flex justify-between mb-2">
          <span className="font-semibold">המשימות שלי להיום</span>
          <span className="text-sm text-slate-400">{myTasks.length}</span>
        </div>
        {myTasks.length === 0 ? <p className="text-sm text-slate-400">אין משימות פתוחות 🎉</p> : (
          <ul className="space-y-1 text-sm">{myTasks.slice(0, 4).map((t) => <li key={t.id}>• {t.title}</li>)}</ul>
        )}
      </Link>

      <Link to="/issues" className="card block">
        <div className="flex justify-between mb-2">
          <span className="font-semibold">תקלות פתוחות</span>
          <span className="text-brand-600 text-sm">+ דיווח</span>
        </div>
        {issues.length === 0 ? <p className="text-sm text-slate-400">אין תקלות פתוחות</p> : (
          <ul className="space-y-1 text-sm">
            {issues.slice(0, 3).map((i) => (
              <li key={i.id} className="flex justify-between">
                <span>{i.title}</span>
                <span className={`chip ${ISSUE_STATUS[i.status].cls}`}>{ISSUE_STATUS[i.status].label}</span>
              </li>
            ))}
          </ul>
        )}
      </Link>

      <div className="grid grid-cols-2 gap-3">
        <Link to="/chat" className="card text-center">💬<div className="text-sm mt-1">צ׳אט דירתי</div></Link>
        <Link to="/bills" className="card text-center">🧾<div className="text-sm mt-1">חשבונות וחוזה</div></Link>
        <Link to="/calendar" className="card text-center">📅<div className="text-sm mt-1">יומן הדירה</div></Link>
        <Link to="/guests" className="card text-center">🛋️<div className="text-sm mt-1">אורחים</div></Link>
        <Link to="/quiet" className="card text-center">🤫<div className="text-sm mt-1">מצב שקט</div></Link>
        <Link to="/premium" className="card text-center">⭐<div className="text-sm mt-1">{isPremium(apartment) ? 'פרימיום פעיל' : 'שדרוג לפרימיום'}</div></Link>
      </div>
    </>
  );
}
