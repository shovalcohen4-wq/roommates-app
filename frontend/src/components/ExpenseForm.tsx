import { useState, type FormEvent } from 'react';
import { db, uploadFile } from '../lib/api';
import { useAuth } from '../auth/AuthProvider';
import { useApartment } from '../apartment/ApartmentProvider';
import { CATEGORIES, type ExpenseProposal } from '../lib/expenseIntent';
import { errMsg } from '../lib/format';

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
  const [error, setError] = useState('');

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
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button className="btn-primary flex-1" disabled={busy}>{confirmMode ? 'אישור ורישום' : 'הוספה'}</button>
        <button type="button" className="btn-ghost" onClick={onDone}>ביטול</button>
      </div>
    </form>
  );
}
