import { useCallback, useEffect, useState } from 'react';
import { db } from '../lib/api';
import { errMsg, ils } from '../lib/format';
import { paySettlement } from '../lib/premium';
import PayModal from '../components/PayModal';

interface Debt { id: string; address: string; amount: number; from_me: boolean; other_name: string; premium: boolean }

/** העברות שנשארו פתוחות מדירה שכבר עזבנו */
export default function FormerDebts() {
  const [debts, setDebts] = useState<Debt[]>([]);
  const [paying, setPaying] = useState<Debt | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => { db.rpc<Debt[]>('former_debts', {}).then(({ data }) => setDebts(data ?? [])); }, []);
  useEffect(load, [load]);

  async function markPaid(d: Debt) {
    const { error } = await db.from('settlements').update({ paid_at: new Date().toISOString() }).eq('id', d.id);
    setError(error ? errMsg(error) : '');
    load();
  }

  if (!debts.length) return null;
  return (
    <div className="card space-y-2">
      <div className="font-semibold">העברות פתוחות מדירה קודמת</div>
      {debts.map((d) => (
        <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>
            {d.from_me ? `להעביר ל${d.other_name}` : `לקבל מ${d.other_name}`}: <b>{ils(d.amount)}</b>
            <span className="block text-xs text-slate-500">{d.address}</span>
          </span>
          <span className="flex flex-wrap gap-1">
            {d.from_me && d.premium && <button className="chip bg-brand-500 text-white" onClick={() => setPaying(d)}>תשלום</button>}
            <button className="chip bg-amber-100 text-amber-700" onClick={() => markPaid(d)}>{d.from_me ? 'סמן כשולם' : 'קיבלתי'}</button>
          </span>
        </div>
      ))}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {paying && (
        <PayModal title="תשלום חוב" amount={paying.amount} what={`ל${paying.other_name}`} pay={() => paySettlement(paying.id)}
          onClose={() => setPaying(null)} onDone={() => { setPaying(null); load(); }} />
      )}
    </div>
  );
}
