import { useState } from 'react';
import { useApartment } from '../apartment/ApartmentProvider';
import PayModal from '../components/PayModal';
import { ils } from '../lib/format';
import { buyPremium, daysLeft, isPremium, usePayConfig } from '../lib/premium';

const FREE = ['הוצאות, קיזוז חודשי ומצב ביניים', 'משימות, תורנויות ומד הדירה', 'צ׳אט, תקלות וחשבונות מול המשכיר', 'כניסה ועזיבה של שותפים', 'חיפוש דירה וסיור וירטואלי'];
const PREMIUM = [
  ['📷', 'סריקת קבלות', 'מצלמים, והסכום, הקטגוריה והתיאור מתמלאים לבד'],
  ['💳', 'תשלום חובות באפליקציה', 'סוגרים חוב לשותף בלי לעבור לאפליקציה אחרת'],
  ['⏰', 'תזכורות אוטומטיות', 'על חובות, שכירות, חשבונות ואירועים'],
  ['📅', 'יומן משותף', 'אירועי הדירה, המשימות והחשבונות, גם ב-Google וב-Apple Calendar'],
];

export default function Premium() {
  const { apartment, reload } = useApartment();
  const config = usePayConfig();
  const [buying, setBuying] = useState(false);
  const active = isPremium(apartment);
  const left = daysLeft(apartment!);
  const canBuy = !active || left <= 7;

  return (
    <>
      <h1 className="h1">חינם או פרימיום</h1>
      {active && <p role="status" className="card bg-emerald-100 text-emerald-700 font-semibold">⭐ הדירה בפרימיום · נשארו {left} ימים</p>}

      <div className="card space-y-2 border-2 border-brand-500">
        <div className="flex justify-between items-center">
          <h2 className="h2">⭐ פרימיום</h2>
          {config && <span><b>{ils(config.price)}</b> <span className="text-sm text-slate-500">לדירה ל-30 יום</span></span>}
        </div>
        <p className="text-sm text-slate-500">שותף אחד משלם וכל הדירה נהנית. אין חידוש אוטומטי.</p>
        <ul className="space-y-2">
          {PREMIUM.map(([icon, name, text]) => (
            <li key={name} className="flex gap-2"><span aria-hidden="true">{icon}</span><span><b>{name}</b><span className="block text-sm text-slate-500">{text}</span></span></li>
          ))}
        </ul>
        {canBuy && <button className="btn-primary w-full" onClick={() => setBuying(true)}>{active ? 'חידוש ל-30 יום' : 'שדרוג הדירה לפרימיום'}</button>}
      </div>

      <div className="card space-y-2">
        <div className="flex justify-between items-center">
          <h2 className="h2">בסיסי</h2><b>חינם</b>
        </div>
        <ul className="text-sm space-y-1">{FREE.map((f) => <li key={f}>✓ {f}</li>)}</ul>
        <p className="text-sm text-slate-500">כל מה שבחינם נשאר בחינם, וכלול גם בפרימיום.</p>
      </div>

      {buying && config && (
        <PayModal title="שדרוג לפרימיום" amount={config.price} what="לדירה ל-30 יום" pay={() => buyPremium(apartment!.id)}
          onClose={() => setBuying(false)} onDone={() => { setBuying(false); reload(); }} />
      )}
    </>
  );
}
