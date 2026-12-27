import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { db, uploadFile, openFile } from '../lib/api';
import { subscribe } from '../lib/live';
import { useAuth } from '../auth/AuthProvider';
import { useApartment } from '../apartment/ApartmentProvider';
import { dateTime, errMsg, ils, ISSUE_STATUS } from '../lib/format';
import type { Issue } from '../lib/types';
import Modal from '../components/Modal';

const STATUSES: Issue['status'][] = ['open', 'in_progress', 'technician_sent', 'closed'];

export default function Issues() {
  const { profile } = useAuth();
  const { apartment, nameOf } = useApartment();
  const isLandlord = profile!.role === 'landlord';
  const [issues, setIssues] = useState<Issue[]>([]);
  const [reporting, setReporting] = useState(false);
  const [receiptFor, setReceiptFor] = useState<Issue | null>(null);
  const [showClosed, setShowClosed] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data } = await db.from('maintenance_issues').select('*')
      .eq('apartment_id', apartment!.id).order('created_at', { ascending: false });
    setIssues((data ?? []) as Issue[]);
  }, [apartment]);

  // שקיפות בזמן אמת: שינוי סטטוס ע"י המשכיר מופיע מיד אצל השוכרים
  useEffect(() => {
    load();
    return subscribe('maintenance_issues', apartment!.id, load);
  }, [load, apartment]);

  async function setStatus(i: Issue, status: Issue['status']) {
    const { error } = await db.from('maintenance_issues').update({ status }).eq('id', i.id);
    if (error) setError(errMsg(error));
    load();
  }

  const list = issues.filter((i) => showClosed || i.status !== 'closed');

  return (
    <>
      <div className="flex items-center justify-between">
        <h1 className="h1">תקלות</h1>
        {!isLandlord && <button className="btn-primary" onClick={() => setReporting(true)}>+ דיווח תקלה</button>}
      </div>
      <label className="text-sm text-slate-500 flex items-center gap-2">
        <input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} /> הצגת תקלות שטופלו
      </label>
      {error && <p className="text-sm text-red-600">{error}</p>}

      {list.length === 0 && <div className="card text-center text-slate-400">אין תקלות להצגה</div>}
      {list.map((i) => (
        <div key={i.id} className="card space-y-2">
          <div className="flex justify-between items-start gap-2">
            <div>
              <div className="font-semibold">{i.title}</div>
              <div className="text-xs text-slate-400">{nameOf(i.reported_by)} · {dateTime(i.created_at)}</div>
            </div>
            <span className={`chip ${ISSUE_STATUS[i.status].cls}`}>{ISSUE_STATUS[i.status].label}</span>
          </div>
          {i.description && <p className="text-sm text-slate-600">{i.description}</p>}
          <div className="flex flex-wrap gap-2 text-sm">
            {i.photo_path && <button className="chip bg-slate-100" onClick={() => openFile(i.photo_path!)}>📷 תמונה</button>}
            {i.receipt_path && (
              <button className="chip bg-slate-100" onClick={() => openFile(i.receipt_path!)}>
                🧾 קבלת תיקון{i.receipt_amount ? ` · ${ils(i.receipt_amount)}` : ''}
              </button>
            )}
          </div>
          {isLandlord && (
            <div className="flex flex-wrap gap-1 pt-1 border-t border-slate-100">
              {STATUSES.map((s) => (
                <button key={s} onClick={() => setStatus(i, s)}
                  className={`chip ${i.status === s ? ISSUE_STATUS[s].cls + ' ring-2 ring-offset-1 ring-current' : 'bg-slate-50 text-slate-500'}`}>
                  {ISSUE_STATUS[s].label}
                </button>
              ))}
              <button className="chip bg-brand-50 text-brand-700 mr-auto" onClick={() => setReceiptFor(i)}>+ קבלה</button>
            </div>
          )}
        </div>
      ))}

      {reporting && (
        <Modal title="דיווח תקלה" onClose={() => setReporting(false)}>
          <ReportForm onDone={() => { setReporting(false); load(); }} />
        </Modal>
      )}
      {receiptFor && (
        <Modal title="צירוף קבלה על תיקון" onClose={() => setReceiptFor(null)}>
          <ReceiptForm issue={receiptFor} onDone={() => { setReceiptFor(null); load(); }} />
        </Modal>
      )}
    </>
  );
}

function ReportForm({ onDone }: { onDone: () => void }) {
  const { profile } = useAuth();
  const { apartment } = useApartment();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const photo_path = file ? await uploadFile(apartment!.id, 'issues', file) : null;
      const { error } = await db.from('maintenance_issues').insert({
        apartment_id: apartment!.id, reported_by: profile!.id, title, description, photo_path,
      });
      if (error) throw error;
      onDone();
    } catch (e) { setError(errMsg(e)); }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div>
        <label className="label">מה התקלה?</label>
        <input className="input" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="דוד השמש לא מחמם" />
      </div>
      <div>
        <label className="label">פירוט</label>
        <textarea className="input" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <div>
        <label className="label">תמונה / קבלה (לא חובה)</label>
        <input type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm" />
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button className="btn-primary w-full" disabled={busy}>שליחה למשכיר</button>
    </form>
  );
}

function ReceiptForm({ issue, onDone }: { issue: Issue; onDone: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    try {
      const receipt_path = await uploadFile(issue.apartment_id, 'issues', file);
      const { error } = await db.from('maintenance_issues')
        .update({ receipt_path, receipt_amount: amount ? Number(amount) : null }).eq('id', issue.id);
      if (error) throw error;
      onDone();
    } catch (e) { setError(errMsg(e)); }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <input type="file" required accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm" />
      <div>
        <label className="label">סכום (₪)</label>
        <input className="input" type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button className="btn-primary w-full" disabled={busy}>שמירה</button>
    </form>
  );
}
