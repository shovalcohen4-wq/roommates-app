import { useState } from 'react';
import Modal from './Modal';
import { errMsg, ils } from '../lib/format';
import { usePayConfig } from '../lib/premium';
import type { Result } from '../lib/api';

/** אישור תשלום. לא נאסף כאן אמצעי תשלום: עד שיחובר ספק סליקה יש רק מצב הדגמה */
export default function PayModal({ title, amount, what, pay, onDone, onClose }: {
  title: string; amount: number; what: string; pay: () => Promise<Result<unknown>>; onDone: () => void; onClose: () => void;
}) {
  const config = usePayConfig();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    setBusy(true);
    setError('');
    const r = await pay();
    setBusy(false);
    if (r.error) setError(errMsg(r.error)); else onDone();
  }

  return (
    <Modal title={title} onClose={onClose}>
      <div className="space-y-3">
        <div className="text-center">
          <div className="text-3xl font-bold">{ils(amount)}</div>
          <div className="text-sm text-slate-500">{what}</div>
        </div>
        {config?.mode === 'demo' && (
          <p className="text-sm bg-amber-100 text-amber-800 rounded-xl p-3">
            <b>מצב הדגמה.</b> לא יחויב אמצעי תשלום ולא יעבור כסף אמיתי. התשלום רק יסומן באפליקציה.
          </p>
        )}
        {config && !config.mode && <p className="text-sm bg-slate-100 rounded-xl p-3">התשלומים באפליקציה עדיין לא פעילים.</p>}
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <div className="flex gap-2">
          <button className="btn-primary flex-1" disabled={busy || !config?.mode} onClick={submit}>
            {busy ? 'רגע…' : config?.mode === 'demo' ? 'תשלום בהדגמה' : 'תשלום'}
          </button>
          <button className="btn-ghost" onClick={onClose}>ביטול</button>
        </div>
      </div>
    </Modal>
  );
}
