import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../lib/api';
import { useAuth } from '../auth/AuthProvider';
import { useApartment } from '../apartment/ApartmentProvider';
import { ils, ISSUE_STATUS, monthKey } from '../lib/format';
import type { Issue } from '../lib/types';

export default function LandlordHome() {
  const { profile } = useAuth();
  const { apartment, apartments, members, select } = useApartment();
  const [issues, setIssues] = useState<Issue[]>([]);
  const [paidCount, setPaidCount] = useState(0);
  const [pendingConfirm, setPendingConfirm] = useState(0);

  useEffect(() => {
    const aid = apartment!.id;
    db.from('maintenance_issues').select('*').eq('apartment_id', aid).neq('status', 'closed')
      .order('created_at', { ascending: false }).then(({ data }) => setIssues((data ?? []) as Issue[]));
    db.from('rent_payments').select('confirmed_by_landlord').eq('apartment_id', aid).eq('month', monthKey())
      .then(({ data }) => {
        setPaidCount((data ?? []).filter((r) => r.confirmed_by_landlord).length);
        setPendingConfirm((data ?? []).filter((r) => !r.confirmed_by_landlord).length);
      });
  }, [apartment]);

  return (
    <>
      <h1 className="h1">שלום {profile!.full_name.split(' ')[0]} 👋</h1>

      {apartments.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {apartments.map((a) => (
            <button key={a.id} onClick={() => select(a.id)}
              className={`chip whitespace-nowrap py-1.5 px-3 ${a.id === apartment!.id ? 'bg-brand-500 text-white' : 'bg-white border border-slate-200'}`}>
              {a.address}
            </button>
          ))}
        </div>
      )}

      <Link to="/rent" className="card block">
        <div className="text-sm text-slate-500">גביית שכירות החודש</div>
        <div className="text-2xl font-bold">{paidCount}/{members.length} שוכרים שילמו</div>
        <div className="text-sm text-slate-500">
          שכר דירה: {ils(apartment!.rent_amount)}
          {pendingConfirm > 0 && <span className="text-amber-600"> · {pendingConfirm} ממתינים לאישורך</span>}
        </div>
      </Link>

      <Link to="/issues" className="card block">
        <div className="flex justify-between mb-2">
          <span className="font-semibold">תקלות פתוחות</span>
          <span className="text-sm text-slate-400">{issues.length}</span>
        </div>
        {issues.length === 0 ? <p className="text-sm text-slate-400">אין תקלות פתוחות 👌</p> : (
          <ul className="space-y-1 text-sm">
            {issues.slice(0, 4).map((i) => (
              <li key={i.id} className="flex justify-between">
                <span>{i.title}</span>
                <span className={`chip ${ISSUE_STATUS[i.status].cls}`}>{ISSUE_STATUS[i.status].label}</span>
              </li>
            ))}
          </ul>
        )}
      </Link>

      <div className="grid grid-cols-2 gap-3">
        <Link to="/bills" className="card text-center">🧾<div className="text-sm mt-1">חשבונות ודרישות תשלום</div></Link>
        <Link to="/more" className="card text-center">📄<div className="text-sm mt-1">חוזה ופרטי דירה</div></Link>
      </div>

      <p className="text-xs text-slate-400 text-center">
        🔒 מאזן ההוצאות הפנימי והצ׳אט של השותפים אינם נגישים למשכיר.
      </p>
    </>
  );
}
