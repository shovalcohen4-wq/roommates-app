import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { db, uploadFile } from '../lib/api';
import { useAuth } from '../auth/AuthProvider';
import { useApartment } from '../apartment/ApartmentProvider';
import { CATEGORIES, type ExpenseProposal } from '../lib/expenseIntent';
import { errMsg } from '../lib/format';
import { isPremium } from '../lib/premium';
import { scanReceipt } from '../lib/receipt';

/** טופס הוצאה — משמש גם כחלון האישור (Human-in-the-loop) להצעת סוכן ה-AI */
export default function ExpenseForm({ initial, onDone, confirmMode = false }: {
  initial?: ExpenseProposal;
  onDone: () => void;
  confirmMode?: boolean;
}) {
  const { profile } = useAuth();
  const { apartment } = useApartment();
  const [amount, setAmount] = useState(initial ? String(initial.amount) : '');
  const [category, setCategory] = useState(initial?.category ?? 'קניות');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState<'idle' | 'busy' | 'done'>('idle');
  const [error, setError] = useState('');

  async function readReceipt(f: File) {
    setFile(f);
    setScan('busy');
    setError('');
    try {
      const p = await scanReceipt(apartment!.id, f);
      setAmount(String(p.amount));
      setCategory(p.category);
      setDescription(p.description);
      setScan('done');
    } catch (e) {
      setError(errMsg(e));
      setScan('idle');
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const receipt_path = file ? await uploadFile(apartment!.id, 'expenses', file) : null;
      const { error } = await db.from('expenses').insert({
        apartment_id: apartment!.id,
        created_by: profile!.id,
        amount: Number(amount),
        category,
        description,
        receipt_path,
      });
      if (error) throw error;
      onDone();
    } catch (e) {
      setError(errMsg(e));
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      {confirmMode && (
        <p className="text-sm bg-brand-50 text-brand-700 rounded-xl p-3">
          🤖 זיהיתי הוצאה בהודעה שלך. בדוק/י את הפרטים — ההוצאה תירשם במאזן רק לאחר אישורך.
        </p>
      )}
      {!confirmMode && (isPremium(apartment) ? (
        <div>
          <label className={`btn-ghost w-full cursor-pointer ${scan === 'busy' ? 'opacity-50 pointer-events-none' : ''}`}>
            {scan === 'busy' ? 'קורא את הקבלה…' : '📷 סריקת קבלה'}
            <input type="file" className="sr-only" accept="image/*,application/pdf" disabled={scan === 'busy'}
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) readReceipt(f); }} />
          </label>
          <p className="text-xs text-slate-500 mt-1" role="status">
            {scan === 'done' ? 'הפרטים מולאו מהקבלה. כדאי לבדוק אותם לפני ההוספה.' : 'הקבלה נשלחת לשירות AI (Claude) כדי לקרוא ממנה את הפרטים.'}
          </p>
        </div>
      ) : <Link to="/premium" className="block text-sm text-brand-600">⭐ סריקת קבלה אוטומטית בפרימיום</Link>)}
      <div>
        <label className="label">סכום (₪)</label>
        <input className="input" type="number" step="0.01" min="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} />
      </div>
      <div>
        <label className="label">קטגוריה</label>
        <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
          {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      <div>
        <label className="label">תיאור</label>
        <input className="input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="למשל: קניות בסופר" />
      </div>
      <div>
        <label className="label">קבלה / חשבונית (לא חובה)</label>
        <input type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm" />
        {file && <span className="block text-xs text-slate-500">מצורף: {file.name}</span>}
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button className="btn-primary flex-1" disabled={busy || scan === 'busy'}>{confirmMode ? 'אישור ורישום' : 'הוספה'}</button>
        <button type="button" className="btn-ghost" onClick={onDone}>ביטול</button>
      </div>
    </form>
  );
}
