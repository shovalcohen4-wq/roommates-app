import { useState, type FormEvent } from 'react';
import { API } from '../lib/api';
import { date, ils, monthLabel } from '../lib/format';

interface Metrics {
  apartments: number;
  weekly_active: { week: string; apartments: number }[];
  monthly_expenses: { month: string; count: number; amount: number }[];
}

/** מדדי הצלחה למפעילי האפליקציה. נפתח עם הקוד שהוגדר בשרת (METRICS_TOKEN), ולא עם חשבון משתמש */
export default function Stats() {
  const [code, setCode] = useState('');
  const [data, setData] = useState<Metrics | null>(null);
  const [error, setError] = useState('');

  async function load(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const r = await fetch(`${API}/api/metrics`, { headers: { Authorization: `Bearer ${code.trim()}` } });
      const body = await r.json();
      if (r.ok) setData(body); else setError(body.error ?? 'אירעה שגיאה');
    } catch { setError('אין חיבור לשרת, או שהקוד לא תקין'); }
  }

  return (
    <main className="min-h-screen max-w-2xl mx-auto p-4 space-y-4">
      <h1 className="h1">מדדי הצלחה</h1>
      {!data ? (
        <form onSubmit={load} className="card space-y-3">
          <label className="block"><span className="label">קוד גישה</span>
            <input className="input" type="password" dir="ltr" required autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} /></label>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <button className="btn-primary w-full">הצגה</button>
        </form>
      ) : (
        <>
          <p className="card">סך הכול דירות: <b>{data.apartments}</b></p>
          <Table title="דירות פעילות בשבוע" note="נרשמה בהן הוצאה, משימה שבוצעה או תקלה" head={['שבוע שמתחיל ב', 'דירות']}
            rows={data.weekly_active.map((w) => [date(`${w.week}T00:00`), w.apartments])} />
          <Table title="הוצאות שנרשמו בחודש" head={['חודש', 'מספר', 'סכום']}
            rows={data.monthly_expenses.map((m) => [monthLabel(`${m.month}T00:00`), m.count, ils(m.amount)])} />
        </>
      )}
    </main>
  );
}

const Table = ({ title, note, head, rows }: { title: string; note?: string; head: string[]; rows: (string | number)[][] }) => (
  <div className="card">
    <h2 className="h2">{title}</h2>
    {note && <p className="text-sm text-slate-500">{note}</p>}
    <table className="w-full text-sm mt-2">
      <thead><tr className="text-slate-500">{head.map((h) => <th key={h} className="text-right py-1">{h}</th>)}</tr></thead>
      <tbody>{rows.map((r) => <tr key={r[0]} className="border-t border-slate-100">{r.map((c, i) => <td key={i} className="py-1">{c}</td>)}</tr>)}</tbody>
    </table>
  </div>
);
