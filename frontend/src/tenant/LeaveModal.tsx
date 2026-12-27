import { useEffect, useState } from 'react';
import { db } from '../lib/api';
import { useAuth } from '../auth/AuthProvider';
import { useApartment } from '../apartment/ApartmentProvider';
import { computeBalances, computeTransfers, type Transfer } from '../lib/settlement';
import { errMsg, ils } from '../lib/format';
import type { Expense } from '../lib/types';
import Modal from '../components/Modal';

/** עזיבת הדירה: מראה מראש את ההתחשבנות ואת החלוקה החדשה. החישוב הקובע נעשה ב-leave_apartment() */
export default function LeaveModal({ onClose }: { onClose: () => void }) {
  const { profile } = useAuth();
  const { apartment, members, nameOf } = useApartment();
  const [mine, setMine] = useState<Transfer[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const stay = members.filter((m) => m.id !== profile!.id);
  const rent = apartment!.rent_amount;

  useEffect(() => {
    (async () => {
      const { data: period } = await db.from('billing_periods').select('id').eq('apartment_id', apartment!.id).is('ended_at', null).maybeSingle();
      const { data } = period ? await db.from<Expense[]>('expenses').select('*').eq('period_id', period.id) : { data: [] };
      setMine(computeTransfers(computeBalances(members.map((m) => m.id), data ?? [])).filter((t) => [t.from, t.to].includes(profile!.id)));
    })();
  }, [apartment, members, profile]);

  async function leave() {
    setBusy(true);
    const { error } = await db.rpc('leave_apartment', { p_apartment: apartment!.id });
    if (error) { setError(errMsg(error)); setBusy(false); } else location.href = '/';
  }

  return (
    <Modal title="עזיבת הדירה" onClose={onClose}>
      <div className="space-y-3 text-sm">
        <div>
          <b>סוגרים חשבון עד היום</b>
          {!mine ? <p className="text-slate-500">מחשב…</p> : mine.length === 0 ? <p className="text-slate-500">אין לך חובות פתוחים בתקופה הזו 🎉</p> : (
            <ul>{mine.map((t, i) => (
              <li key={i}>{t.from === profile!.id ? `להעביר ל${nameOf(t.to)}` : `לקבל מ${nameOf(t.from)}`}: <b>{ils(t.amount)}</b></li>
            ))}</ul>
          )}
        </div>
        {stay.length > 0 && (
          <div>
            <b>מעכשיו הכול מתחלק בין מי שנשאר</b>
            <p>{stay.map((m) => m.full_name).join(', ')}</p>
            {rent > 0 && <p>שכירות לשותף/ה: {ils(rent / members.length)} ← <b>{ils(rent / stay.length)}</b></p>}
            <p className="text-slate-500">המשימות הפתוחות שלך יעברו לשותפים, וקוד ההזמנה יתחלף.</p>
          </div>
        )}
        <p className="text-slate-500">לא תהיה לך גישה להוצאות ולצ׳אט. העברות שלא שולמו יישארו גלויות לך ולצד השני.</p>
        {error && <p role="alert" className="text-red-600">{error}</p>}
        <div className="flex gap-2">
          <button className="btn-danger flex-1" disabled={busy || !mine} onClick={leave}>סגירת חשבון ועזיבה</button>
          <button className="btn-ghost" onClick={onClose}>ביטול</button>
        </div>
      </div>
    </Modal>
  );
}
