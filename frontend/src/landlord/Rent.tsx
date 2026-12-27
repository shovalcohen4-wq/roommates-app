import { useCallback, useEffect, useState } from 'react';
import { db } from '../lib/api';
import { useApartment } from '../apartment/ApartmentProvider';
import { errMsg, ils, monthKey, monthLabel } from '../lib/format';

interface Rent { id: string; tenant_id: string; month: string; amount: number; confirmed_by_landlord: boolean; paid_at: string; }

const MONTHS = 6;

/** מעקב גביית שכירות — טבלת שוכרים × חודשים */
export default function RentPage() {
  const { apartment, members } = useApartment();
  const [rents, setRents] = useState<Rent[]>([]);
  const [error, setError] = useState('');
  const months = Array.from({ length: MONTHS }, (_, i) => monthKey(-i));
  const share = members.length ? Math.round((apartment!.rent_amount / members.length) * 100) / 100 : 0;

  const load = useCallback(async () => {
    const { data } = await db.from('rent_payments').select('*')
      .eq('apartment_id', apartment!.id).gte('month', monthKey(-(MONTHS - 1)));
    setRents((data ?? []) as Rent[]);
  }, [apartment]);

  useEffect(() => { load(); }, [load]);

  async function cycle(tenant: string, month: string) {
    setError('');
    const r = rents.find((x) => x.tenant_id === tenant && x.month === month);
    let res;
    if (!r) res = await db.from('rent_payments').insert({ apartment_id: apartment!.id, tenant_id: tenant, month, amount: share, confirmed_by_landlord: true });
    else if (!r.confirmed_by_landlord) res = await db.from('rent_payments').update({ confirmed_by_landlord: true }).eq('id', r.id);
    else res = await db.from('rent_payments').delete().eq('id', r.id);
    if (res.error) setError(errMsg(res.error));
    load();
  }

  const thisMonth = rents.filter((r) => r.month === monthKey() && r.confirmed_by_landlord);
  const collected = thisMonth.reduce((a, r) => a + Number(r.amount), 0);

  return (
    <>
      <div className="card">
        <div className="text-sm text-slate-500">נגבה החודש</div>
        <div className="text-3xl font-bold">{ils(collected)} <span className="text-base text-slate-400">/ {ils(apartment!.rent_amount)}</span></div>
        <div className="h-2 bg-slate-100 rounded-full mt-2 overflow-hidden">
          <div className="h-full bg-emerald-500" style={{ width: `${Math.min(100, apartment!.rent_amount ? (collected / apartment!.rent_amount) * 100 : 0)}%` }} />
        </div>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <p className="text-xs text-slate-400">לחיצה על תא: אישור תשלום ← ביטול. ⏳ = השוכר סימן ששילם וממתין לאישורך.</p>
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-slate-400">
              <th className="text-right p-2">שוכר/ת</th>
              {months.map((m) => <th key={m} className="p-2 font-normal whitespace-nowrap">{monthLabel(m).split(' ')[0]}</th>)}
            </tr>
          </thead>
          <tbody>
            {members.map((t) => (
              <tr key={t.id} className="border-t border-slate-100">
                <td className="p-2 whitespace-nowrap">{t.full_name}</td>
                {months.map((m) => {
                  const r = rents.find((x) => x.tenant_id === t.id && x.month === m);
                  return (
                    <td key={m} className="p-1 text-center">
                      <button onClick={() => cycle(t.id, m)}
                        className={`w-9 h-9 rounded-lg ${!r ? 'bg-slate-100 text-slate-300' : r.confirmed_by_landlord ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100'}`}>
                        {!r ? '–' : r.confirmed_by_landlord ? '✓' : '⏳'}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {members.length === 0 && <p className="p-4 text-center text-slate-400">עדיין לא הצטרפו שוכרים. שתפו את קוד ההזמנה: <b>{apartment!.invite_code}</b></p>}
      </div>
    </>
  );
}
