import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { db, uploadFile, openFile } from '../lib/api';
import { useAuth } from '../auth/AuthProvider';
import { useApartment } from '../apartment/ApartmentProvider';
import { date, errMsg, ils, monthKey, monthLabel } from '../lib/format';
import Modal from '../components/Modal';

interface Bill { id: string; title: string; amount: number; file_path: string | null; due_date: string | null; paid: boolean; }
interface Rent { id: string; tenant_id: string; month: string; amount: number; confirmed_by_landlord: boolean; }

/** חשבונות שוטפים שהעלה המשכיר + תשלומי שכירות. משותף למשכיר ולשוכרים. */
export default function Bills() {
  const { profile } = useAuth();
  const { apartment, members } = useApartment();
  const isLandlord = profile!.role === 'landlord';
  const [bills, setBills] = useState<Bill[]>([]);
  const [rents, setRents] = useState<Rent[]>([]);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [b, r] = await Promise.all([
      db.from('landlord_bills').select('*').eq('apartment_id', apartment!.id).order('created_at', { ascending: false }),
      db.from('rent_payments').select('*').eq('apartment_id', apartment!.id).order('month', { ascending: false }),
    ]);
    setBills((b.data ?? []) as Bill[]);
    setRents((r.data ?? []) as Rent[]);
  }, [apartment]);

  useEffect(() => { load(); }, [load]);

  const thisMonth = monthKey();
  const share = members.length ? Math.round((apartment!.rent_amount / members.length) * 100) / 100 : apartment!.rent_amount;
  const myRent = rents.find((r) => r.tenant_id === profile!.id && r.month === thisMonth);

  async function markRentPaid() {
    const { error } = await db.from('rent_payments').insert({
      apartment_id: apartment!.id, tenant_id: profile!.id, month: thisMonth, amount: share,
    });
    if (error) setError(errMsg(error));
    load();
  }

  async function toggleBill(b: Bill) {
    await db.from('landlord_bills').update({ paid: !b.paid }).eq('id', b.id);
    load();
  }

  return (
    <>
      {!isLandlord && (
        <div className="card">
          <div className="text-sm text-slate-500">שכר דירה · {monthLabel(thisMonth)}</div>
          <div className="flex items-center justify-between mt-1">
            <div className="text-2xl font-bold">{ils(share)} <span className="text-sm font-normal text-slate-400">החלק שלך</span></div>
            {myRent ? (
              <span className={`chip ${myRent.confirmed_by_landlord ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                {myRent.confirmed_by_landlord ? 'אושר ע״י המשכיר ✓' : 'ממתין לאישור המשכיר'}
              </span>
            ) : (
              <button className="btn-primary" onClick={markRentPaid}>שילמתי</button>
            )}
          </div>
        </div>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex items-center justify-between">
        <h1 className="h2">חשבונות ודרישות תשלום</h1>
        {isLandlord && <button className="btn-primary" onClick={() => setAdding(true)}>+ חשבון</button>}
      </div>
      <div className="card p-0 divide-y divide-slate-100">
        {bills.length === 0 && <p className="p-4 text-center text-slate-400">אין חשבונות</p>}
        {bills.map((b) => (
          <div key={b.id} className="p-3 flex items-center gap-3">
            <div className="flex-1">
              <div className="font-medium">{b.title}</div>
              <div className="text-xs text-slate-400">{b.due_date ? `לתשלום עד ${date(b.due_date)}` : ''}</div>
            </div>
            {b.file_path && <button onClick={() => openFile(b.file_path!)}>📎</button>}
            <div className="font-semibold">{ils(b.amount)}</div>
            {isLandlord ? (
              <button className={`chip ${b.paid ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`} onClick={() => toggleBill(b)}>
                {b.paid ? 'שולם' : 'פתוח'}
              </button>
            ) : (
              <span className={`chip ${b.paid ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>{b.paid ? 'שולם' : 'פתוח'}</span>
            )}
          </div>
        ))}
      </div>

      {adding && (
        <Modal title="העלאת חשבון / דרישת תשלום" onClose={() => setAdding(false)}>
          <BillForm onDone={() => { setAdding(false); load(); }} />
        </Modal>
      )}
    </>
  );
}

function BillForm({ onDone }: { onDone: () => void }) {
  const { apartment } = useApartment();
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [due, setDue] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const file_path = file ? await uploadFile(apartment!.id, 'bills', file) : null;
      const { error } = await db.from('landlord_bills').insert({
        apartment_id: apartment!.id, title, amount: Number(amount), due_date: due || null, file_path,
      });
      if (error) throw error;
      onDone();
    } catch (e) { setError(errMsg(e)); }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div><label className="label">כותרת</label><input className="input" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="ארנונה ינואר-פברואר" /></div>
      <div className="grid grid-cols-2 gap-2">
        <div><label className="label">סכום (₪)</label><input className="input" type="number" step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
        <div><label className="label">תאריך יעד</label><input className="input" type="date" value={due} onChange={(e) => setDue(e.target.value)} /></div>
      </div>
      <input type="file" accept="application/pdf,image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm" />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button className="btn-primary w-full" disabled={busy}>העלאה</button>
    </form>
  );
}
